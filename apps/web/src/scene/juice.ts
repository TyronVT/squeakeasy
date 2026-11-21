'use client';
// SPEC §9.5 juice: trauma shake, hit-stop and flash rules, as data plus seek-safe helpers.
import gsap from 'gsap';

/** Per-event juice (SPEC §9.5 table). `freeze` in seconds. */
export const JUICE = {
  safe: { freeze: 0, trauma: 0 },
  hit: { freeze: 0.08, trauma: 0.35 },
  down: { freeze: 0.15, trauma: 0.6 },
  vault: { freeze: 0.25, trauma: 0.5 },
  empty: { freeze: 0, trauma: 0 },
} as const;

export type JuiceEvent = keyof typeof JUICE;

export const SHAKE = {
  /** Trauma lost per second. */
  decay: 1.2,
  maxX: 10,
  maxY: 8,
  /** 0.6° in radians. */
  maxRoll: (0.6 * Math.PI) / 180,
  /** Noise frequency, Hz. */
  freq: 18,
  /** How much a directional bias pulls the x offset toward the hit direction (0..1). */
  bias: 0.45,
} as const;

/** Sparkles per safe-step burst (SPEC §9.5: 4–8) and per burst in reduced motion (§9.6). */
export const SPARKLE_COUNT = { min: 4, max: 8, reduced: 3 } as const;
/** Coins in the vault fountain (SPEC §9.2). */
export const FOUNTAIN_COINS = 40;
/** Coin ting pitch step per consecutive coin (SPEC §9.5). */
export const COIN_PITCH_STEP = 1.06;
/** Minimum gap between two flashes anywhere (WCAG 2.3.1, SPEC §11): ≤ 3 per second. */
export const FLASH_MIN_GAP = 0.334;

/** Smooth 1D value noise in [-1, 1]: hashed lattice values, smoothstep-interpolated. */
export function valueNoise(seed: number): (t: number) => number {
  const lattice = (i: number) => {
    let h = (i * 374761393 + seed * 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return ((h >>> 0) / 0xffffffff) * 2 - 1;
  };
  return (t: number) => {
    const i = Math.floor(t);
    const f = t - i;
    const u = f * f * (3 - 2 * f);
    const a = lattice(i);
    return a + (lattice(i + 1) - a) * u;
  };
}

export interface ShakeOffset {
  x: number;
  y: number;
  rotation: number;
}

/** Trauma left `t` s after a kick of `trauma` (linear decay, SPEC §9.5). */
export function traumaAt(trauma: number, t: number): number {
  return Math.max(0, Math.min(1, trauma) - SHAKE.decay * t);
}

/** How long a kick of `trauma` keeps shaking, s. */
export function shakeDuration(trauma: number): number {
  return Math.min(1, Math.max(0, trauma)) / SHAKE.decay;
}

/**
 * Offset at `t` s after a kick: `max * trauma² * noise(t * freq)`. `dir` (−1 left, +1 right)
 * biases x toward the hit direction.
 */
export function shakeOffset(trauma: number, t: number, seed: number, dir = 0): ShakeOffset {
  const k = traumaAt(trauma, t) ** 2;
  if (k === 0) return { x: 0, y: 0, rotation: 0 };
  const nx = valueNoise(seed)(t * SHAKE.freq);
  const ny = valueNoise(seed + 101)(t * SHAKE.freq);
  const nr = valueNoise(seed + 202)(t * SHAKE.freq);
  const bx = dir === 0 ? nx : nx * (1 - SHAKE.bias) + Math.sign(dir) * SHAKE.bias;
  return { x: SHAKE.maxX * k * bx, y: SHAKE.maxY * k * ny, rotation: SHAKE.maxRoll * k * nr };
}

/** Something that can be shaken (the scene's shake layer). Offsets are relative to rest. */
export interface ShakeTarget {
  setShake(x: number, y: number, rotation: number): void;
}

/**
 * Append a trauma shake to `tl` at `at`. Seek-safe: one tween on a setter proxy, so any seek
 * re-renders the exact offset for that moment; it ends at rest. Returns its length.
 * Callers skip this in reduced motion (SPEC §9.6: no shake).
 */
export function addShake(tl: gsap.core.Timeline, target: ShakeTarget, trauma: number, at: number, seed: number, dir = 0): number {
  const d = shakeDuration(trauma);
  if (d <= 0) return 0;
  let p = 0;
  const proxy = {
    get p(): number {
      return p;
    },
    set p(v: number) {
      p = v;
      // Rest at both ends so seeking before or after the shake leaves the camera still.
      if (v <= 0 || v >= 1) {
        target.setShake(0, 0, 0);
        return;
      }
      const o = shakeOffset(trauma, v * d, seed, dir);
      target.setShake(o.x, o.y, o.rotation);
    },
  };
  tl.fromTo(proxy, { p: 0 }, { p: 1, duration: d, ease: 'none', immediateRender: false }, at);
  return d;
}

/** Fire-and-forget shake (gallery, editor). */
export function shakeNow(target: ShakeTarget, trauma: number, seed = 1, dir = 0): gsap.core.Timeline {
  const tl = gsap.timeline();
  addShake(tl, target, trauma, 0, seed, dir);
  return tl;
}

/**
 * Flash gate: allows a flash only if the last one was at least `FLASH_MIN_GAP` s earlier on the
 * same clock. Use one per timeline (build time) or per page (runtime).
 */
export class FlashGate {
  private last = -Infinity;

  allow(at: number): boolean {
    if (at - this.last < FLASH_MIN_GAP) return false;
    this.last = at;
    return true;
  }
}
