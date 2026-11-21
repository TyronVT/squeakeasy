'use client';
import { ColorMatrixFilter, Container, type DestroyOptions } from 'pixi.js';
import gsap from 'gsap';
import type { ArtKit, PartSprite } from './ArtKit';
import { Emote, type EmoteKind } from './Emote';
import { LAMP_LENS, MOUSE_FACE_NAMES } from './parts/mouse';
import { C } from './tokens';

export const MOUSE_ROLES = ['leader', 'scout', 'tank', 'hauler', 'bandit'] as const;
export type MouseRole = (typeof MOUSE_ROLES)[number];

export const MOUSE_FACES = MOUSE_FACE_NAMES;
export type MouseFace = (typeof MOUSE_FACES)[number];

/** Darker fur for the bandit camp crew (multiplied over the fur sprites only, not eyes or gear). */
export const BANDIT_FUR_TINT = C.trapMetal;

/** Rig attachment points at UNIT 64 (origin = ground point between the feet, y up is negative). */
const NECK_Y = -25;
const EAR_BASE = { x: 10, y: -26 } as const;
const TAIL_BASE = { x: -11, y: -9 } as const;
const SACK_REST = { x: -9, y: -13 } as const;
const FOOT_X = 6.5;
const LAMP_TILT = 0.3;

/** Walk tuning (SPEC §9.1 hopTo). */
export const HOP = {
  period: 0.3,
  height: 5,
  tilt: (5 * Math.PI) / 180,
  footLift: 3,
  squash: { x: 1.12, y: 0.88 },
  squashIn: 0.04,
  squashOut: 0.08,
} as const;

/** Ambient loops (SPEC §9.1 idle): amplitudes in px / radians, periods (full cycle) in seconds. */
const IDLE = {
  breathe: 2,
  breathePeriod: [1.6, 2.2],
  sway: (6 * Math.PI) / 180,
  swayPeriod: [1.4, 1.9],
  blinkEvery: [2, 5],
  blinkDur: 0.09,
} as const;

/** Where emotes sit in `fx` space (unmirrored; head top is at y ≈ -57, headpieces a bit higher). */
const FX_SPOT = {
  /** Behind the head (x is multiplied by -facing), clear of the leader's lamp. */
  bubble: { x: 12, y: -64 },
  orbit: { x: 0, y: -70, rx: 20, ry: 5.5 },
  /** Brow, on the facing side (x is multiplied by facing). */
  brow: { x: 9, y: -50 },
} as const;

/**
 * Hurt flash (SPEC §9.5, §11): an overexposing colour matrix (rgb * keep + lift, 0..1) so
 * fills blow out to white while outlines stay a readable grey; 2 frames, ≥ 334 ms apart.
 */
const FLASH = { keep: 1.4, lift: 0.3, dur: 0.033, minGap: 0.334 } as const;
const KNOCKBACK = 10;
/** fallInPit spins around the middle of the mouse (feet at 0, head top ≈ -57), not the feet. */
const PIT_PIVOT_Y = -26;
const CELEBRATE = { lead: 0.08, period: 0.34, hopHeight: 11, earPerk: 0.28, tailLift: 0.6 } as const;
const SAD = { ear: (15 * Math.PI) / 180, dip: 2, tilt: 0.1 } as const;

export interface HopOptions {
  /** Seconds before the position tween starts (follow-the-leader lag). */
  moveDelay?: number;
  /** Seconds before the first hop arc starts (follower hop stagger). */
  hopDelay?: number;
  /** Turn to face the direction of travel at the start (default true). */
  face?: boolean;
}

const HEADPIECE: Record<MouseRole, string | null> = {
  leader: 'mouse.helmet',
  scout: 'mouse.goggles',
  tank: 'mouse.pot',
  hauler: null,
  bandit: 'mouse.bandana',
};

/**
 * Raider mouse rig (SPEC §7.4, §9.1). Every animatable piece is a named sub-container
 * pivoted where it bends, so M2 motions only touch transforms:
 *
 * ```
 * Mouse                 origin = ground point between the feet
 * └ rig                 scale.x = facing (1 = facing +x)
 *   └ body              squash & stretch around the feet
 *     ├ tail            pivot at the tail base
 *     ├ sack            hauler only, pivot where it rests on the back
 *     ├ bodySprite (+ strap for the hauler)
 *     ├ footL, footR    pivot at their ground contact
 *     └ head            pivot at the neck
 *       ├ earL, earR    pivot at the ear base (use setEarDroop for symmetric droop)
 *       ├ headSprite
 *       ├ face          PartSprite, swap with setFace(); lookOffset() slides it
 *       ├ headpiece
 *       └ lampCone      leader only
 * ```
 */
export class Mouse extends Container {
  readonly role: MouseRole;
  readonly rig: Container;
  readonly body: Container;
  readonly bodySprite: PartSprite;
  readonly head: Container;
  readonly headSprite: PartSprite;
  readonly face: PartSprite;
  readonly earL: Container;
  readonly earR: Container;
  readonly tail: PartSprite;
  readonly footL: PartSprite;
  readonly footR: PartSprite;
  readonly headpiece: Container;
  readonly sack: Container | null;
  readonly lampCone: PartSprite | null;
  /** Fur sprites (body, head, ears, feet, tail): the ones the bandit tint or a hurt flash touches. */
  readonly furSprites: readonly PartSprite[];
  /**
   * Unmirrored overlay for emotes, stars and puffs (child of the Mouse, not of `rig`,
   * so a `?` never reads backwards when the mouse faces left).
   */
  readonly fx: Container;
  private readonly kit: ArtKit;
  private _facing: 1 | -1 = 1;
  private _faceName: MouseFace = 'neutral';
  private _sackFill = 0;
  private _reducedMotion = false;

  // Idle loops write head.y and tail.rotation as rest + idle offset + motion offset,
  // so a motion (sadDroop's head dip, celebrate's raised tail) never fights the loop.
  private readonly idlePose = { breathe: 0, sway: 0 };
  private readonly motionPose = { dip: 0, tailLift: 0 };
  private breatheTw: gsap.core.Tween | null = null;
  private swayTw: gsap.core.Tween | null = null;
  private blinkCall: gsap.core.Tween | null = null;
  private frozen = false;
  /** Motion timelines built by this mouse (pruned as they finish), for restore()/destroy(). */
  private readonly motions = new Set<gsap.core.Timeline>();
  /** Emotes in `fx` -> the motion timeline that shows them. */
  private readonly fxOwners = new Map<Container, gsap.core.Timeline>();
  private flashFilter: ColorMatrixFilter | null = null;
  private flashOn = false;
  private fadeFilter: ColorMatrixFilter | null = null;
  private fadeAlpha = 1;
  /** Net knockback currently applied to this.x by hurt(), undone by restore(). */
  private knock = 0;

  constructor(kit: ArtKit, role: MouseRole) {
    super({ label: `mouse-${role}` });
    this.role = role;
    this.kit = kit;

    this.rig = this.addChild(new Container({ label: 'rig' }));
    this.body = this.rig.addChild(new Container({ label: 'body' }));

    this.tail = kit.sprite('mouse.tail');
    this.tail.position.set(TAIL_BASE.x, TAIL_BASE.y);
    this.body.addChild(this.tail);

    if (role === 'hauler') {
      this.sack = new Container({ label: 'sack' });
      this.sack.position.set(SACK_REST.x, SACK_REST.y);
      this.sack.addChild(kit.sprite('mouse.sack'));
      this.body.addChild(this.sack);
    } else {
      this.sack = null;
    }

    this.bodySprite = this.body.addChild(kit.sprite('mouse.body'));
    if (role === 'hauler') this.body.addChild(kit.sprite('mouse.strap'));

    this.footL = kit.sprite('mouse.foot');
    this.footL.position.set(-FOOT_X, 0);
    this.footR = kit.sprite('mouse.foot');
    this.footR.position.set(FOOT_X, 0);
    this.body.addChild(this.footL, this.footR);

    this.head = this.body.addChild(new Container({ label: 'head' }));
    this.head.position.set(0, NECK_Y);

    // Ears: the container is the droop pivot; the inner sprite holds the mirror and rest angle.
    const earRest = role === 'tank' ? 1.05 : 0.3; // tank ears squish out under the pot
    const earSprites: PartSprite[] = [];
    const makeEar = (side: -1 | 1): Container => {
      const c = new Container({ label: side < 0 ? 'earL' : 'earR' });
      c.position.set(side * EAR_BASE.x, EAR_BASE.y);
      const s = kit.sprite('mouse.ear');
      s.scale.x = side;
      s.rotation = side * earRest;
      c.addChild(s);
      earSprites.push(s);
      return c;
    };
    this.earL = makeEar(-1);
    this.earR = makeEar(1);
    this.head.addChild(this.earL, this.earR);

    this.headSprite = this.head.addChild(kit.sprite('mouse.head'));
    this.face = this.head.addChild(kit.sprite(faceKey('neutral')));

    this.headpiece = this.head.addChild(new Container({ label: 'headpiece' }));
    const hp = HEADPIECE[role];
    if (hp) this.headpiece.addChild(kit.sprite(hp));

    if (role === 'leader') {
      this.lampCone = kit.sprite('mouse.lampCone');
      this.lampCone.position.set(LAMP_LENS.x, LAMP_LENS.y);
      this.lampCone.rotation = LAMP_TILT;
      this.lampCone.label = 'lampCone';
      this.head.addChild(this.lampCone);
    } else {
      this.lampCone = null;
    }

    this.fx = this.addChild(new Container({ label: 'fx' }));

    this.furSprites = [this.bodySprite, this.headSprite, this.tail, this.footL, this.footR, ...earSprites];
    if (role === 'bandit') this.setFurTint(BANDIT_FUR_TINT);
    if (this.sack) this.setSackFill(0.5);
    this.idle();
  }

  /**
   * Read when a motion is built: reduced-motion variants (SPEC §9.6). Setting it also
   * pauses (or resumes) the breathe and tail-sway loops; the blink keeps running.
   */
  get reducedMotion(): boolean {
    return this._reducedMotion;
  }

  set reducedMotion(v: boolean) {
    if (v === this._reducedMotion) return;
    this._reducedMotion = v;
    this.syncIdle();
  }

  /** 1 = facing +x (right), -1 = facing left. Mirrors the whole rig. */
  get facing(): 1 | -1 {
    return this._facing;
  }

  set facing(v: 1 | -1) {
    this._facing = v;
    this.rig.scale.x = v;
  }

  get faceName(): MouseFace {
    return this._faceName;
  }

  setFace(name: MouseFace): this {
    this._faceName = name;
    this.face.part = faceKey(name);
    return this;
  }

  /** Slide the face sideways (px at UNIT 64), positive = toward the facing direction. */
  lookOffset(px: number): this {
    this.face.x = px;
    return this;
  }

  get lookX(): number {
    return this.face.x;
  }

  /** Both ears rotate downward/outward by `rad` (0 = rest). */
  setEarDroop(rad: number): this {
    this.earR.rotation = rad;
    this.earL.rotation = -rad;
    return this;
  }

  get sackFill(): number {
    return this._sackFill;
  }

  /** Hauler only: 0 = nearly empty, 1 = bulging. No-op for other roles. */
  setSackFill(fill: number): this {
    this._sackFill = Math.max(0, Math.min(1, fill));
    this.sack?.scale.set(0.6 + 0.6 * this._sackFill);
    return this;
  }

  /** Multiply a tint over the fur sprites only (eyes, nose and gear stay untouched). */
  setFurTint(color: number): this {
    for (const s of this.furSprites) s.tint = color;
    return this;
  }

  // ---------------------------------------------------------------------------
  // Motions (SPEC §9.1). Each returns a gsap.core.Timeline so the replay compiler
  // can compose them. Transform ownership, to keep motions from fighting:
  //   hopTo / celebrate: this.x/y, rig.y, rig.rotation, body.scale, feet.y
  //   idle:              head.y (around NECK_Y), tail.rotation, blink face swap
  //   lookAround:        face.x
  //   anticipate:        body.scale
  //   hurt:              this.x (knockback, applied as a delta), face, white flash (rig filter)
  //   fallInPit:         rig (pivot moved to the body centre), rig.scale, rig fade
  //   sadDroop:          ears, head.rotation, face
  // head.y and tail.rotation are composed (rest + idle offset + motion offset, see applyPose),
  // so sadDroop's head dip and celebrate's raised tail add to the idle loops instead of
  // fighting them. Emotes live in `fx`, are built hidden with the motion and destroyed by it.
  // ---------------------------------------------------------------------------

  /**
   * Walk to (x, y) in the parent's space as a run of small hops (SPEC §9.1):
   * 5 px arcs every 300 ms, ±5° alternating tilt, alternating feet, squash on landing.
   * Start position is read when the tween starts, so walks chain inside one timeline.
   * Reduced motion: a linear slide with no arcs.
   */
  hopTo(x: number, y: number, dur: number, opts: HopOptions = {}): gsap.core.Timeline {
    const { moveDelay = 0, hopDelay = 0, face = true } = opts;
    const tl = gsap.timeline();
    if (face) {
      tl.call(
        () => {
          const dx = x - this.x;
          if (Math.abs(dx) > 0.5) this.facing = dx > 0 ? 1 : -1;
        },
        undefined,
        moveDelay,
      );
    }
    tl.to(this, { x, y, duration: dur, ease: 'none' }, moveDelay);
    if (this.reducedMotion) return this.track(tl);
    this.addHops(tl, hopDelay, Math.max(1, Math.round(dur / HOP.period)), dur);
    return this.track(tl);
  }

  /** Append `count` hop arcs spread over `span` seconds, starting at `at`. */
  protected addHops(tl: gsap.core.Timeline, at: number, count: number, span: number, height: number = HOP.height): void {
    const period = span / count;
    const half = period / 2;
    for (let i = 0; i < count; i++) {
      const t = at + i * period;
      const side = i % 2 === 0 ? -1 : 1;
      tl.to(this.rig, { y: -height, duration: half, ease: 'sine.out' }, t)
        .to(this.rig, { y: 0, duration: half, ease: 'sine.in' }, t + half)
        .to(this.rig, { rotation: side * HOP.tilt, duration: half, ease: 'sine.inOut' }, t)
        .to(side < 0 ? this.footL : this.footR, { y: -HOP.footLift, duration: half, ease: 'sine.out', yoyo: true, repeat: 1 }, t)
        .to(this.body.scale, { ...HOP.squash, duration: HOP.squashIn, ease: 'power1.in' }, t + period - HOP.squashIn)
        .to(this.body.scale, { x: 1, y: 1, duration: HOP.squashOut, ease: 'back.out(3)' }, t + period);
    }
    tl.to(this.rig, { rotation: 0, duration: half, ease: 'sine.out' }, at + span);
  }

  /**
   * Starts the ambient loops (breathe, blink, tail sway) on the global timeline. Called once
   * from the constructor; calling it again is a no-op. Returns an empty (finite) timeline:
   * the loops are ambient and never belong in a replay. Pause them with setFrozen().
   */
  idle(): gsap.core.Timeline {
    if (!this.breatheTw && !this.destroyed) {
      const apply = () => this.applyPose();
      const half = (r: readonly [number, number]) => (r[0] + Math.random() * (r[1] - r[0])) / 2;
      this.breatheTw = gsap.fromTo(
        this.idlePose,
        { breathe: -IDLE.breathe },
        { breathe: IDLE.breathe, duration: half(IDLE.breathePeriod), ease: 'sine.inOut', yoyo: true, repeat: -1, onUpdate: apply },
      );
      this.swayTw = gsap.fromTo(
        this.idlePose,
        { sway: -IDLE.sway },
        { sway: IDLE.sway, duration: half(IDLE.swayPeriod), ease: 'sine.inOut', yoyo: true, repeat: -1, onUpdate: apply },
      );
      // Random phase per mouse.
      this.breatheTw.progress(Math.random());
      this.swayTw.progress(Math.random());
      this.scheduleBlink();
      this.syncIdle();
    }
    return gsap.timeline();
  }

  /** Pause (true) or resume (false) the idle loops, e.g. during hit-stop (SPEC §9.5). */
  setFrozen(on: boolean): this {
    this.frozen = on;
    this.syncIdle();
    return this;
  }

  get isFrozen(): boolean {
    return this.frozen;
  }

  /** Head turns left, right, centre over 700 ms with a `?` bubble. */
  lookAround(): gsap.core.Timeline {
    const tl = gsap.timeline();
    const reduced = this.reducedMotion;
    if (reduced) {
      // No sliding: snap between the three positions.
      tl.set(this.face, { x: -4 }, 0).set(this.face, { x: 4 }, 0.25).set(this.face, { x: 0 }, 0.5);
    } else {
      tl.to(this.face, { x: -4, duration: 0.14, ease: 'power2.out' }, 0)
        .to(this.face, { x: 4, duration: 0.22, ease: 'power2.inOut' }, 0.24)
        .to(this.face, { x: 0, duration: 0.14, ease: 'power2.inOut' }, 0.56);
    }
    const q = this.spawnFx(tl, 'question', -this._facing * FX_SPOT.bubble.x, FX_SPOT.bubble.y);
    tl.set(q, { visible: true }, 0)
      .add(q.pop({ reducedMotion: reduced }), 0)
      .to(q, { alpha: 0, duration: 0.15, ease: 'power1.in' }, 0.7);
    if (!reduced) tl.to(q, { y: FX_SPOT.bubble.y - 4, duration: 0.15, ease: 'power1.in' }, 0.7);
    this.dropFxAt(tl, q, 0.85);
    return this.track(tl);
  }

  /** Crouch (scaleY 0.85) for 150 ms, then release with back.out (~400 ms in all). */
  anticipate(): gsap.core.Timeline {
    const tl = gsap.timeline();
    if (this.reducedMotion) return this.track(tl.to({}, { duration: 0.4 }));
    tl.to(this.body.scale, { x: 1.08, y: 0.85, duration: 0.15, ease: 'power2.out' }, 0).to(
      this.body.scale,
      { x: 1, y: 1, duration: 0.25, ease: 'back.out(3)' },
      0.15,
    );
    return this.track(tl);
  }

  /**
   * Panic face, a white flash on this mouse only (2 frames, at most one per 334 ms across all
   * mice, SPEC §11), then 10 px knockback away from `dir` (+1 = hit came from +x) with a
   * back.out return over 250 ms (~310 ms in all). Reduced motion: no knockback.
   */
  hurt(dir: 1 | -1): gsap.core.Timeline {
    const tl = gsap.timeline();
    tl.call(() => void this.setFace('panic'), undefined, 0)
      .call(() => this.flash(true), undefined, 0)
      .call(() => this.flash(false), undefined, FLASH.dur);
    if (this.reducedMotion) return this.track(tl.to({}, { duration: 0.31 }, 0));
    const k = { v: 0 };
    let last = 0;
    const apply = () => {
      const d = k.v - last;
      last = k.v;
      this.x += d;
      this.knock += d;
    };
    tl.to(k, { v: -dir * KNOCKBACK, duration: 0.06, ease: 'power2.out', onUpdate: apply }, 0).to(
      k,
      { v: 0, duration: 0.25, ease: 'back.out(2.5)', onUpdate: apply },
      0.06,
    );
    return this.track(tl);
  }

  /** Spiral eyes with 3 stars orbiting above the head for 900 ms. */
  dizzy(): gsap.core.Timeline {
    const tl = gsap.timeline();
    const reduced = this.reducedMotion;
    const { x: cx, y: cy, rx, ry } = FX_SPOT.orbit;
    tl.call(() => void this.setFace('dizzy'), undefined, 0);
    const orbit = { a: -Math.PI / 2 };
    const stars: Emote[] = [];
    for (let i = 0; i < 3; i++) {
      stars.push(this.spawnFx(tl, 'star', cx, cy));
    }
    const place = () => {
      stars.forEach((s, i) => {
        if (s.destroyed) return;
        const a = orbit.a + (i * Math.PI * 2) / 3;
        const front = (Math.sin(a) + 1) / 2; // 1 = nearest the viewer
        s.position.set(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry);
        s.glyph.scale.set(0.55 + 0.25 * front);
        s.glyph.alpha = 0.65 + 0.35 * front;
      });
    };
    tl.call(place, undefined, 0);
    stars.forEach((s, i) => {
      tl.set(s, { visible: true }, i * 0.04).add(s.pop({ reducedMotion: reduced }), i * 0.04);
      tl.to(s, { alpha: 0, duration: 0.15, ease: 'power1.in' }, 0.75);
    });
    if (!reduced) {
      tl.to(orbit, { a: -Math.PI / 2 + Math.PI * 2.5, duration: 0.9, ease: 'none', onUpdate: place }, 0);
      stars.forEach((s) => tl.fromTo(s, { rotation: 0 }, { rotation: Math.PI, duration: 0.9, ease: 'none' }, 0));
    }
    for (const s of stars) this.dropFxAt(tl, s, 0.9);
    return this.track(tl);
  }

  /**
   * Spin 360° while shrinking to 0 over 450 ms around the body centre, then a poof (~0.95 s).
   * The rig's pivot (and position, to compensate) move to the centre; restore() undoes it.
   * Reduced motion: the rig fades out in place, then the poof.
   */
  fallInPit(): gsap.core.Timeline {
    const tl = gsap.timeline();
    const reduced = this.reducedMotion;
    if (reduced) {
      this.fadeTo(tl, 0, { duration: 0.45, ease: 'power1.in' }, 0);
    } else {
      tl.set(this.rig.pivot, { x: 0, y: PIT_PIVOT_Y }, 0)
        .set(this.rig, { y: PIT_PIVOT_Y }, 0)
        .to(this.rig, { rotation: this._facing * Math.PI * 2, duration: 0.45, ease: 'power1.in' }, 0)
        .to(this.rig.scale, { x: 0, y: 0, duration: 0.45, ease: 'back.in(1.6)' }, 0);
    }
    const p = this.spawnFx(tl, 'poof', 0, PIT_PIVOT_Y + 6);
    tl.set(p, { visible: true }, 0.42).add(p.pop({ reducedMotion: reduced }), 0.42);
    if (!reduced) tl.to(p.scale, { x: 1.35, y: 1.35, duration: 0.4, ease: 'power2.out' }, 0.57);
    tl.to(p, { alpha: 0, duration: 0.3, ease: 'power1.in' }, 0.65);
    this.dropFxAt(tl, p, 0.95);
    return this.track(tl);
  }

  /**
   * Happy face, `hops` hops in place (340 ms each) with ears perked and tail raised, which
   * settle back at the end. Reduced motion: face plus one soft fade pulse, same length.
   */
  celebrate(hops = 3): gsap.core.Timeline {
    const tl = gsap.timeline();
    const n = Math.max(1, Math.round(hops));
    const span = n * CELEBRATE.period;
    const end = CELEBRATE.lead + span;
    tl.call(() => void this.setFace('happy'), undefined, 0);
    if (this.reducedMotion) {
      this.fadeTo(tl, 0.7, { duration: span / 2, ease: 'sine.inOut', yoyo: true, repeat: 1 }, CELEBRATE.lead);
      return this.track(tl.to({}, { duration: 0.25 }, end));
    }
    const apply = () => this.applyPose();
    tl.to(this.earR, { rotation: -CELEBRATE.earPerk, duration: 0.2, ease: 'back.out(3)' }, 0)
      .to(this.earL, { rotation: CELEBRATE.earPerk, duration: 0.2, ease: 'back.out(3)' }, 0)
      .to(this.motionPose, { tailLift: CELEBRATE.tailLift, duration: 0.25, ease: 'back.out(2)', onUpdate: apply }, 0);
    this.addHops(tl, CELEBRATE.lead, n, span, CELEBRATE.hopHeight);
    tl.to([this.earR, this.earL], { rotation: 0, duration: 0.25, ease: 'sine.inOut' }, end).to(
      this.motionPose,
      { tailLift: 0, duration: 0.25, ease: 'sine.inOut', onUpdate: apply },
      end,
    );
    return this.track(tl);
  }

  /** Sad face, ears droop 15°, head dips and tilts forward (~450 ms). Reduced: no overshoot. */
  sadDroop(): gsap.core.Timeline {
    const tl = gsap.timeline();
    const reduced = this.reducedMotion;
    const apply = () => this.applyPose();
    const earEase = reduced ? 'sine.out' : 'back.out(2.2)';
    tl.call(() => void this.setFace('sad'), undefined, 0)
      .to(this.earR, { rotation: SAD.ear, duration: 0.4, ease: earEase }, 0.05)
      .to(this.earL, { rotation: -SAD.ear, duration: 0.4, ease: earEase }, 0.05)
      .to(this.motionPose, { dip: SAD.dip, duration: 0.35, ease: 'sine.out', onUpdate: apply }, 0)
      .to(this.head, { rotation: SAD.tilt, duration: 0.35, ease: 'sine.out' }, 0);
    return this.track(tl);
  }

  /** Sweat drop that appears at the brow and slides down while fading (~750 ms). */
  sweat(): gsap.core.Timeline {
    const tl = gsap.timeline();
    const reduced = this.reducedMotion;
    const { x, y } = FX_SPOT.brow;
    const d = this.spawnFx(tl, 'sweat', this._facing * x, y);
    d.glyph.scale.set(0.55);
    tl.set(d, { visible: true }, 0).add(d.pop({ reducedMotion: reduced }), 0);
    if (!reduced) tl.to(d, { y: y + 9, duration: 0.55, ease: 'power1.in' }, 0.2);
    tl.to(d, { alpha: 0, duration: 0.35, ease: 'power1.in' }, 0.4);
    this.dropFxAt(tl, d, 0.75);
    return this.track(tl);
  }

  /**
   * Kill this mouse's running motions (not the idle loops, and not motions queued in a
   * timeline that hasn't reached them yet) and return to the neutral rest pose. Keeps
   * position (minus any knockback in flight), facing, sack fill and the bandit fur tint.
   */
  restore(): this {
    for (const tl of this.motions) {
      if (tl.isActive() || tl.parent === null) {
        tl.kill();
        this.motions.delete(tl);
      }
    }
    gsap.killTweensOf(this.motionTargets(), undefined, true);

    this.x -= this.knock;
    this.knock = 0;
    this.rig.position.set(0, 0);
    this.rig.pivot.set(0, 0);
    this.rig.rotation = 0;
    this.rig.scale.set(this._facing, 1);
    this.rig.alpha = 1;
    this.flashOn = false;
    this.fadeAlpha = 1;
    this.syncRigFilters();
    this.body.scale.set(1, 1);
    this.footL.y = 0;
    this.footR.y = 0;
    this.setFace('neutral');
    this.lookOffset(0);
    this.setEarDroop(0);
    this.head.rotation = 0;
    this.motionPose.dip = 0;
    this.motionPose.tailLift = 0;
    this.applyPose();
    this.alpha = 1;
    this.setFurTint(this.role === 'bandit' ? BANDIT_FUR_TINT : 0xffffff);

    for (const child of [...this.fx.children]) {
      const owner = this.fxOwners.get(child);
      // Keep emotes of motions queued for later (built but not started yet).
      const queued = owner && owner.parent !== null && owner.progress() === 0 && !owner.isActive();
      if (!queued) this.dropFx(child);
    }
    return this;
  }

  override destroy(options?: DestroyOptions): void {
    if (this.destroyed) return;
    this.breatheTw?.kill();
    this.swayTw?.kill();
    this.blinkCall?.kill();
    this.breatheTw = this.swayTw = this.blinkCall = null;
    for (const tl of this.motions) tl.kill();
    this.motions.clear();
    gsap.killTweensOf(this.motionTargets());
    for (const child of [...this.fx.children]) this.dropFx(child);
    this.rig.filters = null;
    this.flashFilter?.destroy();
    this.fadeFilter?.destroy();
    this.flashFilter = this.fadeFilter = null;
    super.destroy(options);
  }

  // ---------------------------------------------------------------- internals

  private applyPose(): void {
    this.head.y = NECK_Y + this.idlePose.breathe + this.motionPose.dip;
    this.tail.rotation = this.idlePose.sway + this.motionPose.tailLift;
  }

  private syncIdle(): void {
    const run = !this.frozen && !this._reducedMotion;
    for (const tw of [this.breatheTw, this.swayTw]) {
      if (!tw) continue;
      if (run) tw.resume();
      else tw.pause();
    }
    if (this._reducedMotion) {
      this.idlePose.breathe = 0;
      this.idlePose.sway = 0;
      this.applyPose();
    }
    if (this.frozen) this.blinkCall?.pause();
    else this.blinkCall?.resume();
  }

  private scheduleBlink(): void {
    const [lo, hi] = IDLE.blinkEvery;
    this.blinkCall = gsap.delayedCall(lo + Math.random() * (hi - lo), () => {
      if (this._faceName !== 'neutral') return this.scheduleBlink();
      this.setFace('blink');
      this.blinkCall = gsap.delayedCall(IDLE.blinkDur, () => {
        if (this._faceName === 'blink') this.setFace('neutral');
        this.scheduleBlink();
      });
    });
    if (this.frozen) this.blinkCall.pause();
  }

  /** White flash on the rig only (fur tint stays: the filter works on the rendered rig). */
  private flash(on: boolean): void {
    if (this.destroyed) return;
    if (on) {
      const now = gsap.ticker.time;
      if (now - Mouse.lastFlashAt < FLASH.minGap) return;
      Mouse.lastFlashAt = now;
      if (!this.flashFilter) {
        const f = new ColorMatrixFilter();
        const { keep: k, lift: o } = FLASH;
        f.matrix = [k, 0, 0, 0, o, 0, k, 0, 0, o, 0, 0, k, 0, o, 0, 0, 0, 1, 0];
        this.flashFilter = f;
      }
    }
    this.flashOn = on;
    this.syncRigFilters();
  }

  /**
   * Fade the rig as one flattened image (a ColorMatrixFilter alpha row), so overlapping parts
   * don't show through each other the way `rig.alpha` would. 1 removes the filter.
   */
  private setRigFade(a: number): void {
    if (this.destroyed) return;
    if (a < 1 && !this.fadeFilter) this.fadeFilter = new ColorMatrixFilter();
    if (this.fadeFilter) this.fadeFilter.matrix = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, a, 0];
    this.fadeAlpha = a;
    this.syncRigFilters();
  }

  private fadeTo(tl: gsap.core.Timeline, to: number, vars: gsap.TweenVars, at: number): void {
    const f = { a: 1 };
    tl.fromTo(f, { a: () => this.fadeAlpha }, { a: to, ...vars, onUpdate: () => this.setRigFade(f.a) }, at);
  }

  private syncRigFilters(): void {
    const list: ColorMatrixFilter[] = [];
    if (this.fadeFilter && this.fadeAlpha < 1) list.push(this.fadeFilter);
    if (this.flashFilter && this.flashOn) list.push(this.flashFilter);
    this.rig.filters = list.length > 0 ? list : null;
  }

  private static lastFlashAt = -Infinity;

  private track(tl: gsap.core.Timeline): gsap.core.Timeline {
    if (this.motions.size > 16) {
      for (const m of this.motions) if (m.parent === null || (m.progress() === 1 && !m.isActive())) this.motions.delete(m);
    }
    this.motions.add(tl);
    return tl;
  }

  /** Every object a motion tweens directly (idle tweens target `idlePose`, which is not here). */
  private motionTargets(): object[] {
    return [
      this,
      this.rig,
      this.rig.pivot,
      this.rig.scale,
      this.body.scale,
      this.footL,
      this.footR,
      this.face,
      this.earL,
      this.earR,
      this.head,
      this.motionPose,
    ];
  }

  /** A hidden emote in `fx`, shown and dropped by `tl`. */
  private spawnFx(tl: gsap.core.Timeline, kind: EmoteKind, x: number, y: number): Emote {
    const e = new Emote(this.kit, kind);
    e.position.set(x, y);
    e.visible = false;
    this.fx.addChild(e);
    this.fxOwners.set(e, tl);
    return e;
  }

  private dropFxAt(tl: gsap.core.Timeline, e: Container, at: number): void {
    tl.set(e, { visible: false }, at).call(() => this.dropFx(e), undefined, at);
  }

  /** Destroy an fx child and kill its tweens, so seeking back over its timeline is harmless. */
  private dropFx(e: Container): void {
    this.fxOwners.delete(e);
    if (e.destroyed) return;
    gsap.killTweensOf([e, e.scale]);
    e.destroy({ children: true });
  }
}

function faceKey(name: MouseFace): string {
  return `mouse.face.${name}`;
}
