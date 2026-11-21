// Pickaxe swing timing for the home splash (pure: no Pixi, so it is unit-tested).
// One swing is a loop over u in [0, 1): anticipation (wind-up + hang), strike, impact hold, recover.
// Angles are the pickaxe rotation around the shoulder in the mouse's unmirrored space
// (0 = handle straight up, + = forward/clockwise when the mouse faces +x).
import { PICKAXE_TIP } from '@/art/parts/pickaxe';

/** Shoulder (pickaxe pivot) relative to the mouse's ground point, UNIT 64. */
export const SHOULDER = { x: 4, y: -17 } as const;
/** The pickaxe is shown a touch oversized: a chunky tool reads better than a realistic one. */
export const PROP_SCALE = 1.2;

export const SWING = {
  /** Resting "ready" angle between swings. */
  ready: 0.4,
  /** Top of the wind-up: handle back over the shoulder. */
  top: -1.2,
  /** Extra lift while hanging at the top. */
  hang: 0.08,
  /** Angle at contact: the pick tip meets the rock. */
  hit: 1.1,
  /** Phase boundaries (fractions of the period). */
  windEnd: 0.36,
  hangEnd: 0.43,
  impact: 0.5,
  holdEnd: 0.58,
  /** Squash at impact (x, y) and stretch at the top of the wind-up. */
  squash: { x: 1.14, y: 0.86 },
  stretch: { x: 0.95, y: 1.07 },
  /** Body lean (radians, + = toward the swing). */
  leanBack: -0.1,
  leanHit: 0.06,
} as const;

export interface SwingPose {
  /** Pickaxe rotation around the shoulder. */
  arm: number;
  /** Body lean around the feet. */
  lean: number;
  sx: number;
  sy: number;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const sineInOut = (t: number) => 0.5 - 0.5 * Math.cos(Math.PI * t);
const cubicIn = (t: number) => t * t * t;
const quadOut = (t: number) => 1 - (1 - t) * (1 - t);
/** back.out: overshoots then settles. */
const backOut = (t: number, s = 1.6) => 1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2;

/** Wrap any number into [0, 1). */
export function wrap01(u: number): number {
  return u - Math.floor(u);
}

/** Pose at phase u (wrapped into [0, 1)). Continuous across every phase boundary. */
export function swingPose(uIn: number): SwingPose {
  const u = wrap01(uIn);
  const S = SWING;
  const topHang = S.top - S.hang;
  if (u < S.windEnd) {
    const t = sineInOut(u / S.windEnd);
    return {
      arm: lerp(S.ready, S.top, t),
      lean: lerp(0, S.leanBack, t),
      sx: lerp(1, S.stretch.x, t),
      sy: lerp(1, S.stretch.y, t),
    };
  }
  if (u < S.hangEnd) {
    const t = quadOut((u - S.windEnd) / (S.hangEnd - S.windEnd));
    return { arm: lerp(S.top, topHang, t), lean: S.leanBack, sx: S.stretch.x, sy: S.stretch.y };
  }
  if (u < S.impact) {
    const t = cubicIn((u - S.hangEnd) / (S.impact - S.hangEnd));
    return {
      arm: lerp(topHang, S.hit, t),
      lean: lerp(S.leanBack, S.leanHit, t),
      sx: lerp(S.stretch.x, S.squash.x, t),
      sy: lerp(S.stretch.y, S.squash.y, t),
    };
  }
  if (u < S.holdEnd) {
    // Hit-stop: the pick bites and judders, the body stays squashed.
    const t = (u - S.impact) / (S.holdEnd - S.impact);
    const judder = Math.sin(t * Math.PI * 4) * 0.05 * (1 - t);
    return { arm: S.hit + judder, lean: S.leanHit, sx: S.squash.x, sy: S.squash.y };
  }
  const t = clamp01((u - S.holdEnd) / (1 - S.holdEnd));
  const b = backOut(t);
  return {
    arm: lerp(S.hit, S.ready, b),
    lean: lerp(S.leanHit, 0, b),
    sx: lerp(S.squash.x, 1, b),
    sy: lerp(S.squash.y, 1, b),
  };
}

/** True when going from phase u0 to u1 (forward, possibly wrapping past 1) passes `mark`. */
export function crossed(u0: number, u1: number, mark: number): boolean {
  if (u1 < u0) return false;
  // Count how many times `mark + n` lies in (u0, u1].
  return Math.floor(u1 - mark) > Math.floor(u0 - mark);
}

/** Pick tip relative to the mouse's ground point (unmirrored) for a pickaxe angle. */
export function tipAt(arm: number): { x: number; y: number } {
  const c = Math.cos(arm);
  const s = Math.sin(arm);
  const tx = PICKAXE_TIP.x * PROP_SCALE;
  const ty = PICKAXE_TIP.y * PROP_SCALE;
  return { x: SHOULDER.x + tx * c - ty * s, y: SHOULDER.y + tx * s + ty * c };
}

/**
 * A point given in body space (unmirrored, around the feet) after the pose's squash and lean:
 * the body container scales then rotates around the ground point.
 */
export function bodyPoint(pose: SwingPose, p: { x: number; y: number }): { x: number; y: number } {
  const x = p.x * pose.sx;
  const y = p.y * pose.sy;
  const c = Math.cos(pose.lean);
  const s = Math.sin(pose.lean);
  return { x: x * c - y * s, y: x * s + y * c };
}

/** Pick tip relative to the mouse's feet (unmirrored) for a full pose. */
export function poseTip(pose: SwingPose): { x: number; y: number } {
  return bodyPoint(pose, tipAt(pose.arm));
}

/** Where the pick lands at the impact frame: the rock face goes here (unmirrored, relative to the mouse). */
export const HIT = poseTip(swingPose(SWING.impact));

// --------------------------------------------------------------- rest (brow wipe)

export const REST = {
  /** Seconds the break lasts. */
  dur: 2.8,
  /** Pickaxe planted in front with its head on the floor; the mouse leans on it. */
  lean: 1.4,
} as const;

export type RestFace = 'neutral' | 'blink' | 'happy';

export interface RestPose {
  arm: number;
  lean: number;
  /** Free paw position in head space (null = hidden on the handle). */
  paw: { x: number; y: number } | null;
  face: RestFace;
  /** Head tilt (radians). */
  head: number;
}

/** The brow-wipe break at progress v in [0, 1]: plant the pick, two wipes across the brow, sigh. */
export function restPose(vIn: number): RestPose {
  const v = clamp01(vIn);
  const S = SWING;
  const plant = sineInOut(clamp01(v / 0.16));
  const lift = sineInOut(clamp01((v - 0.86) / 0.14));
  const arm = lerp(lerp(S.ready, REST.lean, plant), S.ready, lift);
  let paw: RestPose['paw'] = null;
  let face: RestFace = 'neutral';
  let head = 0;
  if (v >= 0.2 && v < 0.62) {
    // Two strokes across the brow (head space: the brow is around y = -24, from x = 10 to x = -10).
    const t = (v - 0.2) / 0.42;
    const stroke = Math.sin(t * Math.PI * 2 - Math.PI / 2) * 0.5 + 0.5; // 0 -> 1 -> 0 -> 1 ...
    const enter = clamp01(t / 0.12);
    const leave = clamp01((1 - t) / 0.12);
    const k = Math.min(enter, leave);
    paw = { x: lerp(8, lerp(11, -9, stroke), k), y: lerp(-6, -24 - Math.sin(stroke * Math.PI) * 2, k) };
    face = 'blink';
    head = -0.12 * k;
  } else if (v >= 0.62 && v < 0.86) {
    face = 'happy';
    head = 0.06 * Math.sin(((v - 0.62) / 0.24) * Math.PI);
  }
  return { arm, lean: 0.04 * plant * (1 - lift), paw, face, head };
}

// --------------------------------------------------------------- nugget flight

/** Launch velocity for a ballistic arc from p0 to p1 in `t` seconds under gravity g (+y is down). */
export function ballistic(
  p0: { x: number; y: number },
  p1: { x: number; y: number },
  t: number,
  g: number,
): { vx: number; vy: number } {
  return { vx: (p1.x - p0.x) / t, vy: (p1.y - p0.y - 0.5 * g * t * t) / t };
}
