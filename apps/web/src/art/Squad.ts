'use client';
import { Container, type DestroyOptions } from 'pixi.js';
import gsap from 'gsap';
import type { ArtKit } from './ArtKit';
import { Mouse, type MouseRole } from './Mouse';
import { rng } from './rng';

// -----------------------------------------------------------------------------
// Follow-the-leader (SPEC §9.1), done deterministically.
//
// The spec describes followers chasing "the leader's position from 180 ms ago (ring
// buffer of positions)". A ring buffer sampled by a per-frame ticker cannot live inside
// the replay's single paused master timeline (SPEC §9.2): seeking, skipping or running
// at 2x would desync it. So the trail is planned up front, at build time, as ordinary
// GSAP tweens:
//
// - Every follower walks the leader's own polyline (so it turns the leader's corners and
//   U-turns instead of cutting across), parametrised by arc length. At the leader's
//   waypoint k a follower of rank r is `spacing * r` px of path behind it.
// - The follower's legs start `followLag(r)` later than the leader's: 180 ms for the
//   first follower, plus the 60 ms hop stagger per further rank (0.18 / 0.24 / 0.30 s).
//   Position and hops move together (moveDelay = hopDelay), so nobody slides unhopped.
// - Each follower has a seeded, stable ±6 px vertical jitter applied to its whole path.
// - A move that ends mostly vertical (portrait "dig down") lands the followers beside
//   the leader on the new floor, behind its facing, instead of stacked in the air.
//
// Every value a tween uses is either fixed at build time or read from the tween's own
// start, so the result seeks and scales like any other GSAP timeline.
// -----------------------------------------------------------------------------

export const DEFAULT_SQUAD_ROLES: readonly MouseRole[] = ['leader', 'scout', 'tank', 'hauler'];

/** Its jitter alternates (-3.6, +4.2, -4.3 px), which keeps the four heads apart. */
export const DEFAULT_SQUAD_SEED = 9;

export const FOLLOW = {
  /** Position lag of the first follower behind the leader (s). */
  lag: 0.18,
  /** Extra lag (and hop offset) per further follower (s). */
  stagger: 0.06,
  /** Formation spacing per rank, along the path (px, Squad-local). */
  // SPEC §9.1 starts at 18 px; tuned to 24 so followers' faces are not hidden behind the leader.
  spacing: 24,
  /** Max vertical jitter per follower (px). */
  jitter: 6,
  /** A move is "mostly vertical" when |dy| > |dx| * this. */
  verticalRatio: 1.5,
  /** Corners closer than this to a leg end are cut rather than walked (px). */
  minLeg: 6,
} as const;

/** Staggers of the squad-level motions (s). */
export const SQUAD_STAGGER = {
  anticipate: 0.03,
  flinch: 0.05, // SPEC §9.5
  celebrate: 0.04, // SPEC §9.1
  sadDroop: 0.05,
  fallInPit: 0.08,
} as const;

const FLINCH = { px: 3, squashX: 1.06, squashY: 0.92, in: 0.06, out: 0.24, worried: 0.45 } as const;
const PAT = { px: 2.5, delay: 0.3, in: 0.1, out: 0.14, count: 2 } as const;

export type Facing = 1 | -1;

export interface Pt {
  x: number;
  y: number;
}

/** Start delay of rank `rank`'s motion behind the leader's (s). */
export function followLag(rank: number): number {
  return rank <= 0 ? 0 : FOLLOW.lag + FOLLOW.stagger * (rank - 1);
}

/** How much longer than the leader's walk a squad of `size` takes to arrive (s). */
export function trailFor(size: number): number {
  return followLag(size - 1);
}

/** Seeded per-member vertical jitter in [-FOLLOW.jitter, FOLLOW.jitter]; the leader gets 0. */
export function squadJitter(size: number, seed: number): number[] {
  const r = rng(seed);
  return Array.from({ length: size }, (_, i) => (i === 0 ? 0 : Math.round((r() * 2 - 1) * FOLLOW.jitter * 10) / 10));
}

export function isMostlyVertical(dx: number, dy: number): boolean {
  return Math.abs(dy) > Math.abs(dx) * FOLLOW.verticalRatio;
}

/** Facing for a leg: turn toward a clearly horizontal-ish move, otherwise keep `prev`. */
export function facingFor(dx: number, dy: number, prev: Facing): Facing {
  if (Math.abs(dx) <= 0.5 || isMostlyVertical(dx, dy)) return prev;
  return dx > 0 ? 1 : -1;
}

/** Instant formation slot of rank `rank` around a leader at `at` facing `facing`. */
export function restSlot(at: Pt, facing: Facing, rank: number, jitter: number, spacing: number = FOLLOW.spacing): Pt {
  if (rank <= 0) return { x: at.x, y: at.y };
  return { x: at.x - facing * spacing * rank, y: at.y + jitter };
}

/** A polyline with cumulative arc lengths. */
class Polyline {
  readonly pts: Pt[];
  readonly cum: number[];

  constructor(pts: Pt[]) {
    this.pts = pts;
    this.cum = [0];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]!;
      const b = pts[i]!;
      this.cum.push(this.cum[i - 1]! + Math.hypot(b.x - a.x, b.y - a.y));
    }
  }

  get length(): number {
    return this.cum[this.cum.length - 1]!;
  }

  at(s: number): Pt {
    const { pts, cum } = this;
    if (s <= 0) return { ...pts[0]! };
    for (let i = 1; i < pts.length; i++) {
      if (s <= cum[i]! || i === pts.length - 1) {
        const a = pts[i - 1]!;
        const b = pts[i]!;
        const span = cum[i]! - cum[i - 1]!;
        const t = span > 0 ? Math.min(1, (s - cum[i - 1]!) / span) : 1;
        return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      }
    }
    return { ...pts[pts.length - 1]! };
  }

  /** Points from at(from) to at(to), through every vertex strictly between them. */
  between(from: number, to: number): Pt[] {
    const out = [this.at(from)];
    for (let i = 0; i < this.pts.length; i++) {
      const c = this.cum[i]!;
      if (c > from && c < to) out.push({ ...this.pts[i]! });
    }
    out.push(this.at(to));
    return out;
  }
}

/** Drop near-duplicate and collinear interior points so a walk isn't chopped into micro-legs. */
export function simplifyPath(pts: Pt[], minLeg: number = FOLLOW.minLeg): Pt[] {
  if (pts.length <= 2) return pts.slice();
  const dist = (p: Pt, q: Pt) => Math.hypot(p.x - q.x, p.y - q.y);
  // Near-duplicates (the end point always survives).
  const near: Pt[] = [pts[0]!];
  for (let i = 1; i < pts.length - 1; i++) if (dist(pts[i]!, near[near.length - 1]!) >= minLeg) near.push(pts[i]!);
  const end = pts[pts.length - 1]!;
  while (near.length > 1 && dist(near[near.length - 1]!, end) < minLeg) near.pop();
  near.push(end);
  // Collinear interior points (turn under ~5°, same way).
  const out: Pt[] = [near[0]!];
  for (let i = 1; i < near.length - 1; i++) {
    const prev = out[out.length - 1]!;
    const p = near[i]!;
    const next = near[i + 1]!;
    const ax = p.x - prev.x;
    const ay = p.y - prev.y;
    const bx = next.x - p.x;
    const by = next.y - p.y;
    const sin = Math.abs(ax * by - ay * bx) / (Math.hypot(ax, ay) * Math.hypot(bx, by));
    if (sin < 0.09 && ax * bx + ay * by > 0) continue;
    out.push(p);
  }
  out.push(end);
  return out;
}

export interface Leg {
  /** Leg target. */
  x: number;
  y: number;
  /** Start time in the squad timeline (s). */
  at: number;
  dur: number;
  /** Facing set at the leg start. */
  facing: Facing;
}

export interface MemberPlan {
  legs: Leg[];
  end: Pt;
  facing: Facing;
  /** When the member's last leg ends (s). */
  endAt: number;
}

export interface WalkPlan {
  members: MemberPlan[];
  /** Sum of the leader's segment durations (s). */
  leaderDuration: number;
  /** When the last member arrives (s): leaderDuration + trail. */
  duration: number;
}

/**
 * Pure follow-the-leader planner. `start[r]` / `startFacing[r]` are each member's planned
 * position and facing (rank 0 = leader). The leader walks `points` in order, segment k
 * taking `durs[k]` seconds; followers trail as described at the top of this file.
 */
export function planWalk(
  start: readonly Pt[],
  startFacing: readonly Facing[],
  points: readonly Pt[],
  durs: readonly number[],
  jitter: readonly number[],
  spacing: number = FOLLOW.spacing,
): WalkPlan {
  const n = start.length;
  const L0 = start[0]!;
  // Leader segments, dropping zero-length ones.
  const segs: { to: Pt; dur: number; len: number }[] = [];
  let prev = L0;
  points.forEach((p, k) => {
    const len = Math.hypot(p.x - prev.x, p.y - prev.y);
    if (len < 0.01) return;
    segs.push({ to: { x: p.x, y: p.y }, dur: Math.max(0, durs[k] ?? 0), len });
    prev = p;
  });

  const times = [0];
  for (const s of segs) times.push(times[times.length - 1]! + s.dur);
  const leaderDuration = times[times.length - 1]!;

  // Leader.
  const leaderLegs: Leg[] = [];
  let lf = startFacing[0] ?? 1;
  prev = L0;
  segs.forEach((s, k) => {
    lf = facingFor(s.to.x - prev.x, s.to.y - prev.y, lf);
    leaderLegs.push({ x: s.to.x, y: s.to.y, at: times[k]!, dur: s.dur, facing: lf });
    prev = s.to;
  });
  const leaderEnd = segs.length ? segs[segs.length - 1]!.to : { ...L0 };
  const last = segs[segs.length - 1];
  const lastFrom = segs.length >= 2 ? segs[segs.length - 2]!.to : L0;
  const endsVertical = last ? isMostlyVertical(last.to.x - lastFrom.x, last.to.y - lastFrom.y) : false;

  const members: MemberPlan[] = [
    { legs: leaderLegs, end: leaderEnd, facing: lf, endAt: leaderDuration },
  ];

  for (let r = 1; r < n; r++) {
    const j = jitter[r] ?? 0;
    const F0 = start[r]!;
    const lag = followLag(r);
    const back = spacing * r;
    const path = new Polyline([F0, { x: L0.x, y: L0.y + j }, ...segs.map((s) => ({ x: s.to.x, y: s.to.y + j }))]);
    const d0 = path.cum[1]!;
    let leaderArc = 0;
    let a = 0;
    let f: Facing = startFacing[r] ?? lf;
    let pos: Pt = { ...F0 };
    const legs: Leg[] = [];

    const walk = (pts: Pt[], at: number, dur: number) => {
      const simple = simplifyPath(pts);
      let total = 0;
      for (let i = 1; i < simple.length; i++) {
        total += Math.hypot(simple[i]!.x - simple[i - 1]!.x, simple[i]!.y - simple[i - 1]!.y);
      }
      if (total < 0.01) return;
      let t = at;
      for (let i = 1; i < simple.length; i++) {
        const p = simple[i]!;
        const q = simple[i - 1]!;
        const len = Math.hypot(p.x - q.x, p.y - q.y);
        if (len < 0.01) continue;
        const d = (dur * len) / total;
        f = facingFor(p.x - q.x, p.y - q.y, f);
        legs.push({ x: p.x, y: p.y, at: t, dur: d, facing: f });
        t += d;
        pos = { x: p.x, y: p.y };
      }
    };

    segs.forEach((s, k) => {
      leaderArc += s.len;
      const at = times[k]! + lag;
      if (endsVertical && k === segs.length - 1) {
        // Land beside the leader on the new floor, behind its facing.
        const slot = restSlot(s.to, lf, r, j, spacing);
        walk([path.at(a), slot], at, s.dur);
        return;
      }
      const target = Math.min(path.length, Math.max(a, d0 + leaderArc - back));
      if (target - a > 0.01) walk(path.between(a, target), at, s.dur);
      a = target;
    });

    const endAt = segs.length ? leaderDuration + lag : 0;
    // Ends facing the leader's way (a follower that walked "backwards" to its slot turns round).
    members.push({ legs, end: pos, facing: lf, endAt });
  }

  return { members, leaderDuration, duration: segs.length ? leaderDuration + trailFor(n) : 0 };
}

// -----------------------------------------------------------------------------

export interface SquadOptions {
  /** Front to back (rank order). Default leader, scout, tank, hauler. */
  roles?: readonly MouseRole[];
  /** Seeds the per-member vertical jitter (default DEFAULT_SQUAD_SEED). */
  seed?: number;
  /** Formation spacing per rank in px (default FOLLOW.spacing = 24; SPEC §9.1 starting value was 18). */
  spacing?: number;
}

/**
 * A raid squad (SPEC §9.1): `members[0]` is the leader at the front, the rest follow in rank
 * order. Coordinates are in the Squad's local space (M3 walks it between `floorPoint`s).
 *
 * Planning: `hopTo` / `walkPath` / `place` keep a *planned* position and facing per member,
 * so a whole replay can be built up front into one master timeline (each move starts from
 * where the previous move will have left the squad, not from where it is now). If a move is
 * killed half-way (gallery, interruptions), call `syncPlan()` before building the next one.
 *
 * Timing: a walk whose leader takes D seconds lasts D + `trail` (0.30 s for 4 mice), plus
 * the last hop's settle (≤ half a hop period). `trail` = followLag(size - 1).
 */
export class Squad extends Container {
  readonly members: readonly Mouse[];
  readonly jitter: readonly number[];
  readonly spacing: number;
  private _reducedMotion = false;
  private plan: Pt[];
  private planFacing: Facing[];
  /** Per-member nudge driver (flinch knockback, sad pats); written to body.x at runtime. */
  private readonly nudges: { v: number }[];

  constructor(kit: ArtKit, opts: SquadOptions = {}) {
    super({ label: 'squad' });
    const roles = opts.roles?.length ? opts.roles : DEFAULT_SQUAD_ROLES;
    this.sortableChildren = true;
    this.members = roles.map((role, rank) => {
      const m = new Mouse(kit, role);
      m.zIndex = roles.length - rank; // leader draws on top
      return this.addChild(m);
    });
    this.jitter = squadJitter(roles.length, opts.seed ?? DEFAULT_SQUAD_SEED);
    this.spacing = opts.spacing ?? FOLLOW.spacing;
    this.nudges = this.members.map(() => ({ v: 0 }));
    this.plan = this.members.map(() => ({ x: 0, y: 0 }));
    this.planFacing = this.members.map(() => 1);
    this.place(0, 0, 1);
    this.members.forEach((m) => m.idle());
  }

  get leader(): Mouse {
    return this.members[0]!;
  }

  get size(): number {
    return this.members.length;
  }

  /** Extra seconds the last follower arrives after the leader. */
  get trail(): number {
    return trailFor(this.members.length);
  }

  /** Reduced-motion variants (SPEC §9.6); read when a motion is built. */
  get reducedMotion(): boolean {
    return this._reducedMotion;
  }

  set reducedMotion(v: boolean) {
    this._reducedMotion = v;
    for (const m of this.members) m.reducedMotion = v;
  }

  /** Planned leader position after every move built so far. */
  get planned(): Pt & { facing: Facing } {
    return { ...this.plan[0]!, facing: this.planFacing[0]! };
  }

  /** Instant formation with the leader at (x, y), followers behind `facing`. Resets the plan. */
  place(x: number, y: number, facing: Facing = 1): this {
    this.members.forEach((m, r) => {
      const p = restSlot({ x, y }, facing, r, this.jitter[r] ?? 0, this.spacing);
      m.position.set(p.x, p.y);
      m.facing = facing;
      this.plan[r] = p;
      this.planFacing[r] = facing;
    });
    return this;
  }

  /** Re-read the plan from where the members actually are (after an interrupted move). */
  syncPlan(): this {
    this.members.forEach((m, r) => {
      this.plan[r] = { x: m.x, y: m.y };
      this.planFacing[r] = m.facing;
    });
    return this;
  }

  /**
   * Leader walks to (x, y) in `dur` s; followers trail into formation behind it.
   * Total duration ≈ dur + `trail`.
   */
  hopTo(x: number, y: number, dur: number): gsap.core.Timeline {
    return this.build([{ x, y }], [dur]);
  }

  /** Leader walks `points` in order at `speedPxPerSec`; followers take the same corners. */
  walkPath(points: readonly Pt[], speedPxPerSec: number): gsap.core.Timeline {
    const speed = Math.max(1, speedPxPerSec);
    let prev = this.plan[0]!;
    const durs = points.map((p) => {
      const d = Math.hypot(p.x - prev.x, p.y - prev.y) / speed;
      prev = p;
      return d;
    });
    return this.build(points, durs);
  }

  private build(points: readonly Pt[], durs: readonly number[]): gsap.core.Timeline {
    const plan = planWalk(this.plan, this.planFacing, points, durs, this.jitter, this.spacing);
    const tl = gsap.timeline();
    plan.members.forEach((mp, r) => {
      const m = this.members[r]!;
      for (const leg of mp.legs) {
        // Facing as a zero-length set (not a call) so seeking backwards restores it.
        tl.set(m, { facing: leg.facing }, leg.at);
        tl.add(m.hopTo(leg.x, leg.y, leg.dur, { face: false }), leg.at);
      }
      if (mp.legs.length) tl.set(m, { facing: mp.facing }, mp.endAt);
      this.plan[r] = mp.end;
      this.planFacing[r] = mp.facing;
    });
    return tl;
  }

  // ---------------------------------------------------------------------------
  // Squad motions. Each returns a finite timeline built from the members' own motions.
  // ---------------------------------------------------------------------------

  /** Everyone crouches, front to back, 30 ms apart. */
  anticipate(): gsap.core.Timeline {
    const tl = gsap.timeline();
    this.members.forEach((m, r) => tl.add(m.anticipate(), r * SQUAD_STAGGER.anticipate));
    return tl;
  }

  /**
   * Non-front members flinch away from a hit (`dir` +1 = it came from +x), 50 ms apart from the
   * front: a 3 px knockback with a squash and a worried glance. Reduced motion: the glance only.
   */
  flinch(dir: Facing): gsap.core.Timeline {
    const tl = gsap.timeline();
    for (let r = 1; r < this.members.length; r++) {
      const m = this.members[r]!;
      const at = (r - 1) * SQUAD_STAGGER.flinch;
      tl.call(() => void (m.faceName === 'neutral' && m.setFace('worried')), undefined, at);
      tl.call(() => void (m.faceName === 'worried' && m.setFace('neutral')), undefined, at + FLINCH.worried);
      if (this._reducedMotion) continue;
      // World knockback = -dir; body sits inside the mirrored rig, so multiply by facing at runtime.
      tl.add(this.nudge(r, (): Facing => (dir === 1 ? -1 : 1), FLINCH.px, FLINCH.in, FLINCH.out), at);
      tl.to(m.body.scale, { x: FLINCH.squashX, y: FLINCH.squashY, duration: FLINCH.in, ease: 'power2.out' }, at);
      tl.to(m.body.scale, { x: 1, y: 1, duration: FLINCH.out, ease: 'back.out(3)' }, at + FLINCH.in);
    }
    return tl;
  }

  /** The front mouse takes the hit (`hurt`), the rest flinch 50 ms apart behind it. */
  hurtFront(dir: Facing): gsap.core.Timeline {
    return gsap.timeline().add(this.leader.hurt(dir), 0).add(this.flinch(dir), SQUAD_STAGGER.flinch);
  }

  /** Everyone celebrates, front to back, 40 ms apart. */
  celebrate(): gsap.core.Timeline {
    const tl = gsap.timeline();
    this.members.forEach((m, r) => tl.add(m.celebrate(), r * SQUAD_STAGGER.celebrate));
    return tl;
  }

  /** Everyone droops; the followers give little consoling pats (x nudges) toward the leader. */
  sadDroop(): gsap.core.Timeline {
    const tl = gsap.timeline();
    this.members.forEach((m, r) => {
      const at = r * SQUAD_STAGGER.sadDroop;
      tl.add(m.sadDroop(), at);
      if (r === 0 || this._reducedMotion) return;
      const toLeader = () => (this.leader.x >= m.x ? 1 : -1);
      for (let i = 0; i < PAT.count; i++) {
        tl.add(this.nudge(r, toLeader, PAT.px, PAT.in, PAT.out), at + PAT.delay + i * (PAT.in + PAT.out));
      }
    });
    return tl;
  }

  /** Everyone falls in, front to back. */
  fallInPit(): gsap.core.Timeline {
    const tl = gsap.timeline();
    this.members.forEach((m, r) => tl.add(m.fallInPit(), r * SQUAD_STAGGER.fallInPit));
    return tl;
  }

  /** The leader scouts the fork; the others wait. */
  lookAround(): gsap.core.Timeline {
    return this.leader.lookAround();
  }

  /** Pause or resume every member's idle loops (hit-stop, SPEC §9.5). */
  setFrozen(on: boolean): this {
    for (const m of this.members) m.setFrozen(on);
    return this;
  }

  /**
   * Kill running squad nudges and member motions and return everyone to the rest pose (keeps
   * position and facing). Like Mouse.restore, motions queued later in a timeline survive.
   */
  restore(): this {
    this.members.forEach((m, r) => {
      const n = this.nudges[r]!;
      gsap.killTweensOf(n, undefined, true);
      n.v = 0;
      m.body.x = 0;
      m.restore(); // also kills the flinch squash on body.scale and resets the face
    });
    return this;
  }

  override destroy(options?: DestroyOptions): void {
    for (const n of this.nudges) gsap.killTweensOf(n);
    super.destroy(options);
  }

  /**
   * Out-and-back body.x nudge of `px` toward world direction `dir()` (read every frame, so the
   * value depends only on tween progress and the mouse's current facing: seek-safe).
   */
  private nudge(rank: number, dir: () => Facing, px: number, tIn: number, tOut: number): gsap.core.Timeline {
    const m = this.members[rank]!;
    const n = this.nudges[rank]!;
    const apply = () => {
      m.body.x = dir() * px * n.v * m.facing;
    };
    return gsap
      .timeline()
      .to(n, { v: 1, duration: tIn, ease: 'power2.out', onUpdate: apply })
      .to(n, { v: 0, duration: tOut, ease: 'back.out(2)', onUpdate: apply });
  }
}
