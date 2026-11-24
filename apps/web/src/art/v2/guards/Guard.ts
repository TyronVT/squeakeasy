'use client';
import { Container, type DestroyOptions } from 'pixi.js';
import gsap from 'gsap';
import type { ArtKit, PartSprite } from '@/art/ArtKit';
import { Emote } from '@/art/Emote';
import {
  GUARD_ELEMENT,
  type CreateGuard,
  type GuardKind,
  type GuardState,
  type GuardView,
  type HazardElement,
  type PlayOptions,
  type Timeline,
} from '@/art/v2/contracts';
import { GUARD_GEO, guardKey } from './parts';

/**
 * Every pose value the guard rig reads. Motions tween one `GuardPose` object and a single
 * `apply()` writes the transforms, so idle loops and motions never fight over a property.
 */
export interface GuardPose {
  /** Ear rotation: + droops outward, - perks up. */
  ear: number;
  /** Grip offset from rest: forward (+x) and down (+y), body space. */
  reach: number;
  lift: number;
  /** Weapon rotation around the grip: + tips the head forward. */
  tilt: number;
  /** Body lean around the feet: + forward. */
  lean: number;
  /** Body offset toward the facing direction (lunge). */
  lunge: number;
  /** Body drop: + sits down, - hops up. */
  sit: number;
  /** Whole-rig offset along the facing direction (knockback is negative). */
  knock: number;
  /** Helmet tilt (askew when beaten). */
  helm: number;
  /** Head tilt. */
  nod: number;
  /** Front foot kicked up when sitting (0..1). */
  kick: number;
  /** Idle patrol shuffle weight (1 = shuffling in place). */
  patrol: number;
}

/** The pose each state holds. Motions end exactly here and `setState` snaps here. */
export const GUARD_POSE: Readonly<Record<GuardState, Readonly<GuardPose>>> = {
  idle: { ear: 0, reach: 0, lift: 0, tilt: 0.08, lean: 0, lunge: 0, sit: 0, knock: 0, helm: 0, nod: 0, kick: 0, patrol: 1 },
  alert: { ear: -0.34, reach: 1, lift: -7, tilt: 0.2, lean: -0.03, lunge: 0, sit: 0, knock: 0, helm: 0, nod: -0.05, kick: 0, patrol: 0 },
  strike: { ear: -0.2, reach: 5, lift: 3, tilt: 1.1, lean: 0.12, lunge: 7, sit: 0, knock: 0, helm: 0.06, nod: 0.06, kick: 0, patrol: 0 },
  beaten: { ear: 0.45, reach: 2, lift: 9, tilt: 1.72, lean: -0.2, lunge: 0, sit: 6, knock: -8, helm: -0.42, nod: -0.12, kick: 1, patrol: 0 },
};

/** Everything that is not a transform: which face, brow, crest and glow each state shows. */
export interface GuardLook {
  face: 'neutral' | 'dizzy';
  brow: boolean;
  /** The "!" bubble. */
  exclaim: boolean;
  /** Element glow on the weapon head. */
  glow: boolean;
  /** true = the element still burns / shines in the helmet; false = fizzled out. */
  crestLit: boolean;
}

export const GUARD_LOOK: Readonly<Record<GuardState, Readonly<GuardLook>>> = {
  idle: { face: 'neutral', brow: true, exclaim: false, glow: false, crestLit: true },
  alert: { face: 'neutral', brow: true, exclaim: true, glow: false, crestLit: true },
  strike: { face: 'neutral', brow: true, exclaim: false, glow: true, crestLit: true },
  beaten: { face: 'dizzy', brow: false, exclaim: false, glow: false, crestLit: false },
};

/** Ambient loops: breathe (px), patrol shuffle (body sway px, foot lift px), blink. */
const IDLE = {
  breathe: 1.4,
  breathePeriod: 2.1,
  patrolPeriod: 2.8,
  sway: 1.8,
  step: 2.2,
  blinkEvery: [2.2, 5] as const,
  blinkDur: 0.09,
} as const;

/** Ear rest angle (outward), like the raider's. */
const EAR_REST = 0.3;
/** Front foot slide forward when kicked up (px). */
const KICK_X = 3;
const KICK_ROT = 0.45;
/** Fizzle wisps: horizontal spread around the crest, rise (px). */
const WISP_SPREAD = [-7, 2, 8] as const;
const WISP_RISE = 16;

function poseTo(s: GuardState): GuardPose {
  return { ...GUARD_POSE[s] };
}

/**
 * Guard mouse (PIVOT §2.2, §4 pack B): a defender of one element. Origin at the feet, ~UNIT tall
 * at scale 1 (plus its crest), facing +x.
 *
 * ```
 * GuardMouse              origin = ground point between the feet
 * ├ rig                   scale.x = facing; x = knockback
 * │ ├ body                lunge / sit / lean around the feet
 * │ │ ├ tail, bodySprite, vest
 * │ │ ├ head              pivot at the neck (breathe, nod)
 * │ │ │ ├ earL, earR
 * │ │ │ ├ headSprite, face (mouse.face.*), brow
 * │ │ │ └ helm            pivot at the brim: helmSprite, crest, crestOut
 * │ │ └ arm               at the grip: weapon (+ glow), paw
 * │ └ footL, footR        planted: they stay put while the body lunges or sits
 * └ fx                    unmirrored: "!" bubble, strike flash, fizzle wisps
 * ```
 */
export class GuardMouse extends Container implements GuardView {
  readonly kind: GuardKind;
  readonly element: HazardElement;
  readonly rig: Container;
  readonly body: Container;
  readonly head: Container;
  readonly earL: Container;
  readonly earR: Container;
  readonly face: PartSprite;
  readonly brow: PartSprite;
  readonly helm: Container;
  readonly crest: PartSprite;
  readonly crestOut: PartSprite;
  readonly arm: Container;
  readonly weapon: Container;
  readonly glow: PartSprite;
  readonly footL: PartSprite;
  readonly footR: PartSprite;
  readonly fx: Container;
  readonly exclaim: Emote;
  readonly flash: PartSprite;
  readonly wisps: readonly PartSprite[];
  /** The live pose (read-only outside; motions tween it). */
  readonly pose: GuardPose = poseTo('idle');

  private _state: GuardState = 'idle';
  private _facing: 1 | -1 = 1;
  private _reducedMotion = false;
  private _face: GuardLook['face'] | 'blink' = 'neutral';
  private readonly idleNow = { breathe: 0, phase: 0 };
  private breatheTw: gsap.core.Tween | null = null;
  private patrolTw: gsap.core.Tween | null = null;
  private blinkCall: gsap.core.Tween | null = null;
  private readonly motions = new Set<Timeline>();

  constructor(kit: ArtKit, kind: GuardKind) {
    super({ label: `guard-${GUARD_ELEMENT[kind]}` });
    this.kind = kind;
    const el = GUARD_ELEMENT[kind];
    this.element = el;
    const G = GUARD_GEO;

    this.rig = this.addChild(new Container({ label: 'rig' }));
    this.body = this.rig.addChild(new Container({ label: 'body' }));

    const tail = kit.sprite('guard.tail');
    tail.position.set(G.tailBase.x, G.tailBase.y);
    this.body.addChild(tail, kit.sprite('guard.body'), kit.sprite(guardKey.vest(el)));

    this.head = this.body.addChild(new Container({ label: 'head' }));
    this.head.y = G.neckY;
    const makeEar = (side: -1 | 1): Container => {
      const c = new Container({ label: side < 0 ? 'earL' : 'earR' });
      c.position.set(side * G.earBase.x, G.earBase.y);
      const s = kit.sprite('guard.ear');
      s.scale.x = side;
      s.rotation = side * EAR_REST;
      c.addChild(s);
      return c;
    };
    this.earL = makeEar(-1);
    this.earR = makeEar(1);
    this.face = kit.sprite('mouse.face.neutral');
    this.brow = kit.sprite('guard.brow');
    this.head.addChild(this.earL, this.earR, kit.sprite('guard.head'), this.face, this.brow);

    this.helm = this.head.addChild(new Container({ label: 'helm' }));
    this.helm.position.set(G.helmPivot.x, G.helmPivot.y);
    this.helm.pivot.set(G.helmPivot.x, G.helmPivot.y);
    this.crest = kit.sprite(guardKey.crest(el));
    this.crestOut = kit.sprite(guardKey.crestOut(el));
    this.helm.addChild(kit.sprite(guardKey.helm(el)), this.crestOut, this.crest);

    this.arm = this.body.addChild(new Container({ label: 'arm' }));
    this.weapon = this.arm.addChild(new Container({ label: 'weapon' }));
    this.glow = kit.sprite(guardKey.glow(el));
    const wh = G.weaponHead[el];
    this.glow.position.set(wh.x, wh.y);
    this.weapon.addChild(kit.sprite(guardKey.weapon(el)), this.glow);
    this.arm.addChild(kit.sprite('guard.paw'));

    this.footL = kit.sprite('guard.foot');
    this.footR = kit.sprite('guard.foot');
    this.footL.x = -G.footX;
    this.footR.x = G.footX;
    this.rig.addChild(this.footL, this.footR);

    this.fx = this.addChild(new Container({ label: 'fx' }));
    this.exclaim = this.fx.addChild(new Emote(kit, 'exclaim'));
    this.flash = this.fx.addChild(kit.sprite(guardKey.flash(el)));
    this.wisps = WISP_SPREAD.map(() => this.fx.addChild(kit.sprite(guardKey.wisp(el))));

    this.facing = 1;
    this.setState('idle');
    this.startIdle();
  }

  get state(): GuardState {
    return this._state;
  }

  /** 1 = facing +x. Mirrors the rig only; the fx layer stays readable. */
  get facing(): 1 | -1 {
    return this._facing;
  }

  set facing(v: 1 | -1) {
    this._facing = v;
    this.rig.scale.x = v;
    this.exclaim.position.set(-v * GUARD_GEO.bubble.x, GUARD_GEO.bubble.y);
    this.apply();
  }

  /** Default for motions called without `opts.reducedMotion`. Also pauses breathe and patrol (blink keeps going). */
  get reducedMotion(): boolean {
    return this._reducedMotion;
  }

  set reducedMotion(v: boolean) {
    if (v === this._reducedMotion) return;
    this._reducedMotion = v;
    this.syncIdle();
  }

  /** Instant state change: kills running motion and snaps to the state's pose and look. */
  setState(state: GuardState): void {
    this.stop();
    this._state = state;
    Object.assign(this.pose, GUARD_POSE[state]);
    this.apply();
    this.applyLook(GUARD_LOOK[state]);
  }

  /** idle -> alert: "!" pops, a startled hop, ears up, weapon raised (~0.35 s). */
  alert(opts: PlayOptions = {}): Timeline {
    const reduced = this.isReduced(opts);
    const tl = gsap.timeline();
    this._state = 'alert';
    tl.call(() => {
      this.applyLook({ face: 'neutral', brow: true, glow: false, crestLit: true });
      this.placeExclaim();
    }, undefined, 0)
      .set(this.exclaim, { visible: true, alpha: 1 }, 0)
      .add(this.exclaim.pop({ reducedMotion: reduced }), 0);
    if (reduced) {
      tl.call(() => this.snapPose('alert'), undefined, 0).to({}, { duration: 0.35 }, 0);
      return this.track(tl);
    }
    tl.to(this.pose, { ...GUARD_POSE.alert, sit: -3, duration: 0.12, ease: 'power2.out', ...this.poseVars() }, 0).to(
      this.pose,
      { sit: GUARD_POSE.alert.sit, duration: 0.22, ease: 'back.out(3)', ...this.poseVars() },
      0.12,
    );
    return this.track(tl);
  }

  /**
   * Strike at the crew in direction `dir`: turn to face it, wind up, lunge and swing, then an
   * element flash at the weapon head. Holds the strike pose (~0.65 s). Reduced motion: the
   * pose snaps and the flash cross-fades in place.
   */
  strike(dir: 1 | -1, opts: PlayOptions = {}): Timeline {
    const reduced = this.isReduced(opts);
    const tl = gsap.timeline();
    this._state = 'strike';
    tl.call(() => void (this.facing = dir), undefined, 0);
    tl.to(this.exclaim, { alpha: 0, duration: 0.1, ease: 'power1.in' }, 0).set(this.exclaim, { visible: false }, 0.1);
    tl.call(() => this.applyLook({ face: 'neutral', brow: true, glow: false, crestLit: true }), undefined, 0);
    const impact = reduced ? 0.05 : 0.31;
    if (reduced) {
      tl.call(() => this.snapPose('strike'), undefined, 0);
    } else {
      tl.to(this.pose, { ...GUARD_POSE.alert, tilt: -0.55, lift: -9, lean: -0.08, lunge: -2, reach: -1, duration: 0.18, ease: 'power2.out', ...this.poseVars() }, 0.02)
        .to(this.pose, { ...GUARD_POSE.strike, duration: 0.11, ease: 'power3.in', ...this.poseVars() }, 0.2);
    }
    tl.call(() => this.placeFlash(), undefined, impact).set(this.flash, { visible: true, alpha: reduced ? 0 : 1 }, impact);
    if (reduced) {
      tl.set(this.flash.scale, { x: 1, y: 1 }, impact).to(this.flash, { alpha: 1, duration: 0.12, ease: 'none' }, impact);
    } else {
      tl.fromTo(this.flash.scale, { x: 0.4, y: 0.4 }, { x: 1.15, y: 1.15, duration: 0.1, ease: 'back.out(2)' }, impact).to(
        this.flash.scale,
        { x: 1, y: 1, duration: 0.08, ease: 'power1.out' },
        impact + 0.1,
      );
    }
    tl.to(this.glow, { alpha: 1, duration: 0.12, ease: 'power1.out' }, impact)
      .to(this.flash, { alpha: 0, duration: 0.2, ease: 'power1.in' }, impact + 0.2)
      .set(this.flash, { visible: false }, impact + 0.4)
      .to({}, { duration: 0 }, reduced ? 0.55 : 0.71);
    return this.track(tl);
  }

  /**
   * Countered: knocked back and sat down, weapon dropped, dizzy face, helmet askew, and the
   * element fizzles out of the helmet (~1 s). Reduced motion: the pose snaps, the crest
   * cross-fades to its spent look and three wisps fade in place.
   */
  beaten(opts: PlayOptions = {}): Timeline {
    const reduced = this.isReduced(opts);
    const tl = gsap.timeline();
    this._state = 'beaten';
    tl.to(this.exclaim, { alpha: 0, duration: 0.1, ease: 'power1.in' }, 0)
      .set(this.exclaim, { visible: false }, 0.1)
      .to(this.glow, { alpha: 0, duration: 0.12, ease: 'power1.in' }, 0)
      .call(() => {
        this.setFace('dizzy');
        this.brow.visible = false;
      }, undefined, 0);
    let fizzle: number;
    if (reduced) {
      tl.call(() => this.snapPose('beaten'), undefined, 0);
      fizzle = 0.1;
      tl.to(this.crest, { alpha: 0, duration: 0.3, ease: 'none' }, fizzle).to(this.crestOut, { alpha: 1, duration: 0.3, ease: 'none' }, fizzle);
    } else {
      const hit = { ...GUARD_POSE.alert, knock: -9, lean: -0.32, lift: -4, tilt: 0.7, ear: 0.2, helm: -0.2, nod: -0.1, sit: -2 };
      tl.to(this.pose, { ...hit, duration: 0.12, ease: 'power2.out', ...this.poseVars() }, 0).to(
        this.pose,
        { ...GUARD_POSE.beaten, duration: 0.32, ease: 'bounce.out', ...this.poseVars() },
        0.12,
      );
      fizzle = 0.44;
      tl.to(this.crest.scale, { y: 0.45, duration: 0.35, ease: 'power1.in' }, fizzle)
        .to(this.crest, { alpha: 0, duration: 0.35, ease: 'power1.in' }, fizzle)
        .to(this.crestOut, { alpha: 1, duration: 0.3, ease: 'power1.out' }, fizzle + 0.05)
        .set(this.crest.scale, { y: 1 }, fizzle + 0.36);
    }
    tl.call(() => this.placeWisps(), undefined, fizzle);
    this.wisps.forEach((w, i) => {
      const at = fizzle + 0.01 + i * 0.09;
      tl.set(w, { visible: true, alpha: 0 }, at).to(w, { alpha: 1, duration: 0.12, ease: 'power1.out' }, at);
      if (!reduced) tl.to(w, { y: `-=${WISP_RISE}`, duration: 0.5, ease: 'sine.out' }, at);
      tl.to(w, { alpha: 0, duration: 0.25, ease: 'power1.in' }, at + 0.3).set(w, { visible: false }, at + 0.55);
    });
    return this.track(tl);
  }

  /** Back to idle. */
  reset(): void {
    this.setState('idle');
  }

  /** Kill running motions (not the idle loops) and hide the one-shot fx. Leaves the pose where it is. */
  stop(): void {
    for (const tl of this.motions) tl.kill();
    this.motions.clear();
    gsap.killTweensOf(this.motionTargets());
    this.flash.visible = false;
    for (const w of this.wisps) w.visible = false;
  }

  override destroy(options?: DestroyOptions): void {
    if (this.destroyed) return;
    this.stop();
    this.breatheTw?.kill();
    this.patrolTw?.kill();
    this.blinkCall?.kill();
    this.breatheTw = this.patrolTw = this.blinkCall = null;
    super.destroy(options);
  }

  // ---------------------------------------------------------------- internals

  private isReduced(opts: PlayOptions): boolean {
    return opts.reducedMotion ?? this._reducedMotion;
  }

  /** Tween vars for the pose object: re-apply on update, take over any other pose tween. */
  private poseVars(): gsap.TweenVars {
    return { onUpdate: () => this.apply(), overwrite: 'auto' };
  }

  /** Jump to a state's pose. Only pose tweens running right now are taken over; queued ones (a composed replay) stay. */
  private snapPose(state: GuardState): void {
    for (const tw of gsap.getTweensOf(this.pose)) if (tw.isActive()) tw.kill();
    Object.assign(this.pose, GUARD_POSE[state]);
    this.apply();
  }

  /** Write every transform from the pose plus the idle loops. */
  private apply(): void {
    if (this.destroyed) return;
    const p = this.pose, i = this.idleNow, G = GUARD_GEO;
    const sway = Math.sin(i.phase) * p.patrol;
    this.rig.x = p.knock * this._facing;
    this.body.position.set(p.lunge + sway * IDLE.sway, p.sit);
    this.body.rotation = p.lean;
    this.head.y = G.neckY + i.breathe;
    this.head.rotation = p.nod;
    this.earR.rotation = p.ear;
    this.earL.rotation = -p.ear;
    this.helm.rotation = p.helm;
    this.arm.position.set(G.grip.x + p.reach, G.grip.y + p.lift + i.breathe * 0.5);
    this.weapon.rotation = p.tilt;
    this.footL.y = -Math.max(0, sway) * IDLE.step;
    this.footR.y = -Math.max(0, -sway) * IDLE.step;
    this.footR.x = G.footX + p.kick * KICK_X;
    this.footR.rotation = -p.kick * KICK_ROT;
  }

  /** Snap the given parts of the look (face, brow, "!", glow, crest); omitted fields stay as they are. */
  private applyLook(look: Partial<GuardLook>): void {
    if (look.face !== undefined) this.setFace(look.face);
    if (look.brow !== undefined) this.brow.visible = look.brow;
    if (look.exclaim !== undefined) {
      this.placeExclaim();
      this.exclaim.visible = look.exclaim;
      this.exclaim.alpha = 1;
      this.exclaim.scale.set(1);
    }
    if (look.glow !== undefined) this.glow.alpha = look.glow ? 1 : 0;
    if (look.crestLit !== undefined) {
      this.crest.alpha = look.crestLit ? 1 : 0;
      this.crest.scale.set(1);
      this.crestOut.alpha = look.crestLit ? 0 : 1;
    }
  }

  private setFace(name: GuardLook['face'] | 'blink'): void {
    this._face = name;
    this.face.part = `mouse.face.${name}`;
  }

  private placeExclaim(): void {
    this.exclaim.position.set(-this._facing * GUARD_GEO.bubble.x, GUARD_GEO.bubble.y);
  }

  /** The flash sits on the weapon head, wherever the swing left it. */
  private placeFlash(): void {
    const wh = GUARD_GEO.weaponHead[this.element];
    const p = this.toLocal(wh, this.weapon);
    this.flash.position.set(p.x, p.y);
  }

  private placeWisps(): void {
    const c = this.toLocal(GUARD_GEO.crest, this.head);
    this.wisps.forEach((w, i) => w.position.set(c.x + WISP_SPREAD[i]! * this._facing, c.y - Math.abs(WISP_SPREAD[i]!) * 0.3));
  }

  private startIdle(): void {
    if (this.breatheTw || this.destroyed) return;
    const apply = () => this.apply();
    this.breatheTw = gsap.fromTo(
      this.idleNow,
      { breathe: -IDLE.breathe },
      { breathe: IDLE.breathe, duration: IDLE.breathePeriod / 2, ease: 'sine.inOut', yoyo: true, repeat: -1, onUpdate: apply },
    );
    this.patrolTw = gsap.fromTo(
      this.idleNow,
      { phase: 0 },
      { phase: Math.PI * 2, duration: IDLE.patrolPeriod, ease: 'none', repeat: -1, onUpdate: apply },
    );
    // Random phase per guard, so a row of guards doesn't march in lockstep.
    this.breatheTw.progress(Math.random());
    this.patrolTw.progress(Math.random());
    this.scheduleBlink();
    this.syncIdle();
  }

  private syncIdle(): void {
    for (const tw of [this.breatheTw, this.patrolTw]) {
      if (!tw) continue;
      if (this._reducedMotion) tw.pause();
      else tw.resume();
    }
    if (this._reducedMotion) {
      this.idleNow.breathe = 0;
      this.idleNow.phase = 0;
    }
    this.apply();
  }

  private scheduleBlink(): void {
    const [lo, hi] = IDLE.blinkEvery;
    this.blinkCall = gsap.delayedCall(lo + Math.random() * (hi - lo), () => {
      if (this.destroyed) return;
      if (this._face !== 'neutral') return this.scheduleBlink();
      this.setFace('blink');
      this.blinkCall = gsap.delayedCall(IDLE.blinkDur, () => {
        if (this.destroyed) return;
        if (this._face === 'blink') this.setFace('neutral');
        this.scheduleBlink();
      });
    });
  }

  private track(tl: Timeline): Timeline {
    if (this.motions.size > 16) {
      for (const m of this.motions) if (m.parent === null || (m.progress() === 1 && !m.isActive())) this.motions.delete(m);
    }
    this.motions.add(tl);
    return tl;
  }

  /** Every object a motion tweens (the idle loops tween `idleNow`, which is not here). */
  private motionTargets(): object[] {
    return [
      this.pose,
      this.exclaim,
      this.exclaim.scale,
      this.flash,
      this.flash.scale,
      this.glow,
      this.crest,
      this.crest.scale,
      this.crestOut,
      ...this.wisps,
    ];
  }
}

export const createGuard: CreateGuard = (kit, kind) => new GuardMouse(kit, kind);
