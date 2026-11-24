'use client';
import { Container, type DestroyOptions } from 'pixi.js';
import gsap from 'gsap';
import type { ArtKit, PartSprite } from '@/art/ArtKit';
import { HOP, type MouseFace } from '@/art/Mouse';
import type { ScoutRunOptions, ScoutView, Timeline } from '@/art/v2/contracts';
import { SCOUT_GEO, scoutKey } from './parts';
import { SCOUT_RUN, planScoutRun, type ScoutPlan } from './scoutPlan';

/** The scout is smaller than a crew mouse (scale 1 = UNIT 64). */
export const SCOUT_SCALE = 0.72;

/** Pose values the scout rig reads; motions tween one `ScoutPose` and `apply()` writes it. */
export interface ScoutPose {
  /** Body lean around the feet (+ = nose forward). */
  lean: number;
  /** Head nod (+ = nose down). */
  nod: number;
  /** Head drop (+ = down, px). */
  dip: number;
  /** Face slide toward the facing direction (px). */
  look: number;
  /** Ear droop (+ swept / drooped, - perked). */
  ear: number;
}

export const SCOUT_POSE = {
  rest: { lean: 0.06, nod: 0, dip: 0, look: 1.5, ear: 0 },
  run: { lean: 0.22, nod: 0.1, dip: 0.5, look: 3.5, ear: 0.3 },
  sniff: { lean: 0.28, nod: 0.24, dip: 2, look: 4.5, ear: 0.12 },
  startle: { lean: -0.18, nod: -0.14, dip: -1.5, look: -1, ear: -0.32 },
} as const satisfies Record<string, ScoutPose>;

const SCARF_REST = 0.15;
const SCARF_RUN = -0.3;
const SCARF_FLAP = 0.14;
/** Nose twitches during the sniff. */
const TWITCH = { count: 3, at: 0.14, every: 0.11, nod: 0.07, dur: 0.045 } as const;

/**
 * The scout (PIVOT §2.9, §4 pack C): a small, quick mouse in a green scarf that runs one lane
 * through three forks, sniffs at each, and shows the asker's own answer. Origin at the feet,
 * facing +x. Built from the raider's `mouse.*` parts plus `scout.scarf*`.
 *
 * ```
 * ScoutMouse         origin = ground point between the feet; x travels along the lane
 * └ rig              scale = SCOUT_SCALE (x mirrored by facing); hop arc and tilt
 *   └ body           lean around the feet, landing squash
 *     ├ tail, scarfTail, bodySprite, footL, footR, scarf
 *     └ head         nod / dip at the neck
 *       ├ earL, earR, headSprite
 *       └ face       mouse.face.*
 * ```
 */
export class ScoutMouse extends Container implements ScoutView {
  readonly rig: Container;
  readonly body: Container;
  readonly head: Container;
  readonly face: PartSprite;
  readonly earL: Container;
  readonly earR: Container;
  readonly footL: PartSprite;
  readonly footR: PartSprite;
  readonly scarfTail: PartSprite;
  readonly pose: ScoutPose = { ...SCOUT_POSE.rest };
  /** Default for runs called without `opts.reducedMotion`. */
  reducedMotion = false;

  private _facing: 1 | -1 = 1;
  private _face: MouseFace = 'neutral';
  private runTl: Timeline | null = null;
  private home: { x: number; y: number } | null = null;
  private readonly applyFn = () => this.apply();

  constructor(kit: ArtKit) {
    super({ label: 'scout' });
    const G = SCOUT_GEO;
    this.rig = this.addChild(new Container({ label: 'rig' }));
    this.body = this.rig.addChild(new Container({ label: 'body' }));

    const tail = kit.sprite('mouse.tail');
    tail.position.set(G.tailBase.x, G.tailBase.y);
    this.scarfTail = kit.sprite(scoutKey.scarfTail);
    this.scarfTail.position.set(G.scarfKnot.x, G.scarfKnot.y + 1);
    this.scarfTail.rotation = SCARF_REST;
    this.footL = kit.sprite('mouse.foot');
    this.footL.x = -G.footX;
    this.footR = kit.sprite('mouse.foot');
    this.footR.x = G.footX;
    const scarf = kit.sprite(scoutKey.scarf);
    scarf.y = G.neckY;
    this.body.addChild(tail, this.scarfTail, kit.sprite('mouse.body'), this.footL, this.footR, scarf);

    this.head = this.body.addChild(new Container({ label: 'head' }));
    this.head.position.set(G.headX, G.neckY);
    const makeEar = (side: -1 | 1): Container => {
      const c = new Container({ label: side < 0 ? 'earL' : 'earR' });
      c.position.set(side * G.earBase.x, G.earBase.y);
      const s = kit.sprite('mouse.ear');
      s.scale.x = side;
      s.rotation = side * 0.3;
      c.addChild(s);
      return c;
    };
    this.earL = makeEar(-1);
    this.earR = makeEar(1);
    this.face = kit.sprite('mouse.face.neutral');
    this.head.addChild(this.earL, this.earR, kit.sprite('mouse.head'), this.face);

    this.facing = 1;
    this.apply();
  }

  /** 1 = facing +x. */
  get facing(): 1 | -1 {
    return this._facing;
  }

  set facing(v: 1 | -1) {
    this._facing = v;
    this.rig.scale.set(v * SCOUT_SCALE, SCOUT_SCALE);
  }

  get faceName(): MouseFace {
    return this._face;
  }

  setFace(name: MouseFace): this {
    this._face = name;
    this.face.part = `mouse.face.${name}`;
    return this;
  }

  /** The running timeline, if any. */
  get timeline(): Timeline | null {
    return this.runTl;
  }

  /**
   * Run the lane at `opts.y` from left of `forkXs[0]` through the three forks (see `planScoutRun`
   * for the schedule): sniff at each, call `onFork(i, mark)` (label `fork<i>`), recoil and hop
   * round a blocked fork or trot through a clear one, then scurry off and fade. Ends hidden;
   * `reset()` brings the scout back to the start. Reduced motion: slides with no hops, the recoil
   * becomes a cross-fade flinch, same timings.
   */
  run(opts: ScoutRunOptions): Timeline {
    this.stop();
    const reduced = opts.reducedMotion ?? this.reducedMotion;
    const plan = planScoutRun(opts.forkXs, opts.result);
    this.home = { x: plan.startX, y: opts.y };
    const tl = gsap.timeline();
    tl.set(this, { x: plan.startX, y: opts.y, alpha: 1 }, 0).call(() => {
      this.setFace('neutral');
      this.snapPose(SCOUT_POSE.rest);
    }, undefined, 0);
    for (const s of plan.steps) this.addStep(tl, s, plan, reduced, opts);
    this.runTl = tl;
    return tl;
  }

  /** Back to the start of the last run (or where it stands), visible, rest pose. */
  reset(): void {
    this.stop();
    if (this.home) this.position.set(this.home.x, this.home.y);
    this.alpha = 1;
    this.setFace('neutral');
    this.snapPose(SCOUT_POSE.rest);
  }

  /** Kill the run; the rig settles to rest where it stands. */
  stop(): void {
    this.runTl?.kill();
    this.runTl = null;
    gsap.killTweensOf([this, this.rig, this.body.scale, this.footL, this.footR, this.scarfTail, this.pose]);
    this.rig.position.set(0, 0);
    this.rig.rotation = 0;
    this.body.scale.set(1, 1);
    this.footL.y = 0;
    this.footR.y = 0;
    this.scarfTail.rotation = SCARF_REST;
  }

  override destroy(options?: DestroyOptions): void {
    if (this.destroyed) return;
    this.stop();
    super.destroy(options);
  }

  // ---------------------------------------------------------------- internals

  private addStep(tl: Timeline, s: ScoutPlan['steps'][number], plan: ScoutPlan, reduced: boolean, opts: ScoutRunOptions): void {
    const R = SCOUT_RUN;
    switch (s.kind) {
      case 'run':
      case 'trot':
        this.poseAt(tl, SCOUT_POSE.run, s.t, reduced);
        tl.to(this, { x: s.to, duration: s.dur, ease: 'none' }, s.t);
        if (!reduced) this.addHops(tl, s.t, s.dur, R.hop.period, R.hop.height);
        if (s.kind === 'trot') this.faceAt(tl, 'neutral', s.t + s.dur * 0.6);
        return;
      case 'sniff':
        this.poseAt(tl, SCOUT_POSE.sniff, s.t, reduced);
        if (!reduced) {
          tl.to(this.scarfTail, { rotation: SCARF_REST, duration: 0.2, ease: 'sine.out' }, s.t);
          for (let k = 0; k < TWITCH.count; k++) {
            tl.to(
              this.pose,
              { nod: SCOUT_POSE.sniff.nod + TWITCH.nod, duration: TWITCH.dur, ease: 'sine.inOut', yoyo: true, repeat: 1, onUpdate: this.applyFn },
              s.t + TWITCH.at + k * TWITCH.every,
            );
          }
        }
        return;
      case 'reveal': {
        const { fork, mark } = s;
        tl.addLabel(`fork${fork}`, s.t);
        tl.call(() => opts.onFork?.(fork, mark), undefined, s.t);
        this.faceAt(tl, mark === 'blocked' ? 'panic' : 'happy', s.t);
        return;
      }
      case 'recoil':
        if (reduced) {
          // No travel: a flinch cross-fade instead of the hop back.
          this.poseAt(tl, SCOUT_POSE.startle, s.t, true);
          tl.to(this, { alpha: 0.55, duration: s.dur, ease: 'sine.out' }, s.t);
          return;
        }
        this.poseAt(tl, SCOUT_POSE.startle, s.t, false, 0.08);
        tl.to(this, { x: s.to, duration: s.dur, ease: 'power2.out' }, s.t);
        this.addArc(tl, s.t, s.dur, R.recoilHeight, -0.12);
        return;
      case 'detour':
        this.faceAt(tl, 'worried', s.t);
        this.poseAt(tl, SCOUT_POSE.run, s.t, reduced);
        if (reduced) {
          tl.to(this, { x: s.to, duration: s.dur, ease: 'none' }, s.t).to(this, { alpha: 1, duration: s.dur, ease: 'sine.in' }, s.t);
        } else {
          tl.to(this, { x: s.to, duration: s.dur, ease: 'sine.inOut' }, s.t);
          this.addArc(tl, s.t, s.dur, R.detourHeight, 0.14);
        }
        this.faceAt(tl, 'neutral', s.t + s.dur);
        return;
      case 'scurry':
        this.poseAt(tl, { ...SCOUT_POSE.run, lean: SCOUT_POSE.run.lean + 0.06 }, s.t, reduced);
        tl.to(this, { x: s.to, duration: s.dur, ease: 'power1.in' }, s.t);
        // The last hops end with the run (no landing past it), so both modes share the plan's length.
        if (!reduced) this.addHops(tl, s.t, s.dur, R.scurryHop.period, R.scurryHop.height, false);
        tl.to(this, { alpha: 0, duration: Math.min(R.fadeOut, s.dur), ease: 'power1.in' }, plan.duration - Math.min(R.fadeOut, s.dur));
        return;
    }
  }

  private poseAt(tl: Timeline, p: Readonly<ScoutPose>, at: number, reduced: boolean, dur = 0.1): void {
    if (reduced) tl.call(() => this.snapPose(p), undefined, at);
    else tl.to(this.pose, { ...p, duration: dur, ease: 'sine.out', onUpdate: this.applyFn }, at);
  }

  private faceAt(tl: Timeline, face: MouseFace, at: number): void {
    tl.call(() => void this.setFace(face), undefined, at);
  }

  /**
   * Quick small hops over `span` (like `Mouse.addHops`, with the scout's own period and height).
   * `land` = false ends on the last arc's way down with no landing squash or settle after `span`.
   */
  private addHops(tl: Timeline, at: number, span: number, period: number, height: number, land = true): void {
    const count = Math.max(1, Math.round(span / period));
    const p = span / count;
    const half = p / 2;
    const squashIn = Math.min(HOP.squashIn, half / 2);
    for (let i = 0; i < count; i++) {
      const t = at + i * p;
      const side = i % 2 === 0 ? -1 : 1;
      const last = i === count - 1;
      tl.to(this.rig, { y: -height, duration: half, ease: 'sine.out' }, t)
        .to(this.rig, { y: 0, duration: half, ease: 'sine.in' }, t + half)
        .to(this.rig, { rotation: side * HOP.tilt, duration: half, ease: 'sine.inOut' }, t)
        .to(side < 0 ? this.footL : this.footR, { y: -HOP.footLift, duration: half, ease: 'sine.out', yoyo: true, repeat: 1 }, t)
        .to(this.scarfTail, { rotation: SCARF_RUN + side * SCARF_FLAP, duration: half, ease: 'sine.inOut' }, t);
      if (last && !land) {
        tl.to(this.rig, { rotation: 0, duration: half, ease: 'sine.in' }, t + half);
        continue;
      }
      tl.to(this.body.scale, { ...HOP.squash, duration: squashIn, ease: 'power1.in' }, t + p - squashIn).to(
        this.body.scale,
        { x: 1, y: 1, duration: Math.min(HOP.squashOut, half), ease: 'back.out(3)' },
        t + p,
      );
    }
    if (land) tl.to(this.rig, { rotation: 0, duration: half, ease: 'sine.out' }, at + span);
  }

  /** One hop arc of `height` over `dur`, tilting by `tilt` (recoil leans back, detour forward). */
  private addArc(tl: Timeline, at: number, dur: number, height: number, tilt: number): void {
    const half = dur / 2;
    tl.to(this.rig, { y: -height, duration: half, ease: 'power2.out' }, at)
      .to(this.rig, { y: 0, duration: half, ease: 'power2.in' }, at + half)
      .to(this.rig, { rotation: tilt, duration: half, ease: 'sine.out' }, at)
      .to(this.rig, { rotation: 0, duration: half, ease: 'sine.in' }, at + half)
      .to([this.footL, this.footR], { y: -HOP.footLift, duration: half, ease: 'sine.out', yoyo: true, repeat: 1 }, at)
      .to(this.body.scale, { ...HOP.squash, duration: HOP.squashIn, ease: 'power1.in' }, at + dur - HOP.squashIn)
      .to(this.body.scale, { x: 1, y: 1, duration: HOP.squashOut, ease: 'back.out(3)' }, at + dur);
  }

  private snapPose(p: Readonly<ScoutPose>): void {
    Object.assign(this.pose, p);
    this.apply();
  }

  private apply(): void {
    if (this.destroyed) return;
    const p = this.pose;
    this.body.rotation = p.lean;
    this.head.rotation = p.nod;
    this.head.y = SCOUT_GEO.neckY + p.dip;
    this.face.x = p.look;
    this.earR.rotation = p.ear;
    this.earL.rotation = -p.ear;
  }
}
