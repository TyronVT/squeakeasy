// Pack D (one-shot FX): what each effect plays, as data. Pure (no Pixi display objects), so the
// views, the gallery and the tests agree on part keys, particle counts and burst shapes.
import { budgeted, type BurstOptions } from '@/scene/particles';
import type { FxOneShot, HazardElement, ScoutMark, ScoutResult, SniffResult } from '@/art/v2/contracts';
import { BURST_FOR, scoutResultFromMask } from '@/art/v2/contracts';
import { FX_GEO } from './geo';

/** Reduced motion (SPEC §9.6): at most this many particles per effect. */
export const REDUCED_PARTICLES = 3;

/** Reduced-motion cross-fade length, s. */
export const FADE = 0.2;

/** What an effect asks the pool for: `n`, or at most 3 when reduced (the pool applies the budget). */
export function particleAsk(n: number, reducedMotion: boolean): number {
  return reducedMotion ? Math.min(REDUCED_PARTICLES, n) : n;
}

/** Particles an effect that wants `n` shows: capped at 3 when reduced, then budgeted (low power halves it). */
export function particleCount(n: number, reducedMotion: boolean): number {
  return budgeted(particleAsk(n, reducedMotion));
}

export type AccentMotion = 'lick' | 'ring' | 'pop';

export interface BurstPlan {
  fx: FxOneShot;
  /** Particle part and how many fly (before budget / reduced-motion caps). */
  particle: string;
  count: number;
  /** Burst shape for `addBurst` (x / y relative to the burst origin; the seed is added per play). */
  burst: Omit<BurstOptions, 'seed' | 'reducedMotion'>;
  /** The one big shape: flame lick, frost ring or clang star. */
  accent: string;
  accentMotion: AccentMotion;
  /** Accent position relative to the floor point. */
  accentY: number;
  /** When the particles start, s (the accent leads). */
  particlesAt: number;
}

const Y = FX_GEO.burstY;

export const BURST_PLAN: Readonly<Record<HazardElement, BurstPlan>> = {
  // Ember: a flame licks up out of the hit, sparks spit up and fall.
  ember: {
    fx: BURST_FOR.ember,
    particle: 'fx2.ember.spark',
    count: 10,
    burst: {
      x: 0,
      y: Y,
      angle: [-Math.PI * 0.88, -Math.PI * 0.12],
      speed: [150, 290],
      gravity: 560,
      life: [0.45, 0.7],
      scale: [1, 0.4],
      spin: [-3, 3],
      fade: 0.2,
      stagger: 0.012,
      spread: 6,
    },
    accent: 'fx2.ember.lick',
    accentMotion: 'lick',
    accentY: -4,
    particlesAt: 0.06,
  },
  // Frost: a ring of rime snaps outward, ice shards shatter off it.
  frost: {
    fx: BURST_FOR.frost,
    particle: 'fx2.frost.shard',
    count: 8,
    burst: {
      x: 0,
      y: Y,
      angle: [-Math.PI * 0.95, -Math.PI * 0.05],
      speed: [130, 250],
      gravity: 720,
      life: [0.5, 0.72],
      scale: [1, 0.75],
      spin: [-6, 6],
      fade: 0.18,
      stagger: 0.01,
      spread: 8,
    },
    accent: 'fx2.frost.ring',
    accentMotion: 'ring',
    accentY: Y,
    particlesAt: 0.04,
  },
  // Iron: a clang star pops on the hit, glints flick off the metal.
  iron: {
    fx: BURST_FOR.iron,
    particle: 'fx2.iron.glint',
    count: 6,
    burst: {
      x: 0,
      y: Y,
      angle: [-Math.PI * 0.9, -Math.PI * 0.1],
      speed: [90, 200],
      gravity: 180,
      life: [0.35, 0.55],
      scale: [1.1, 0.3],
      spin: [-2, 2],
      fade: 0.18,
      stagger: 0.02,
      spread: 10,
    },
    accent: 'fx2.iron.clang',
    accentMotion: 'pop',
    accentY: Y,
    particlesAt: 0.05,
  },
};

/** Stable per-element seed base, so a replay plays the same burst each time. */
export const BURST_SEED: Readonly<Record<HazardElement, number>> = { ember: 101, frost: 211, iron: 307 };

// ---------------------------------------------------------------------------
// Sniff tag, scout markers
// ---------------------------------------------------------------------------

export const SNIFF_TAG_PART: Readonly<Record<SniffResult, string>> = {
  yes: 'fx2.sniff.tag.yes',
  no: 'fx2.sniff.tag.no',
};

export function sniffTagPart(result: SniffResult): string {
  return SNIFF_TAG_PART[result];
}

/** blocked = stop flag on a post (tall), clear = chalk check on the floor (low): different by shape. */
export const SCOUT_MARKER_PART: Readonly<Record<ScoutMark, string>> = {
  blocked: 'fx2.scout.blocked',
  clear: 'fx2.scout.clear',
};

export function scoutMarkerPart(mark: ScoutMark): string {
  return SCOUT_MARKER_PART[mark];
}

/** The three marker parts for a scout answer mask (bit i = fork i blocked). */
export function scoutRowParts(mask: number): [string, string, string] {
  const r: ScoutResult = scoutResultFromMask(mask);
  return [scoutMarkerPart(r[0]), scoutMarkerPart(r[1]), scoutMarkerPart(r[2])];
}

/** Every part key pack D asks the kit for at runtime (tests check they are all baked). */
export function runtimePartKeys(): string[] {
  const keys = new Set<string>([
    ...Object.values(BURST_PLAN).flatMap((p) => [p.particle, p.accent]),
    ...Object.values(SNIFF_TAG_PART),
    ...Object.values(SCOUT_MARKER_PART),
    'fx2.sniff.puff',
    'fx2.sniff.whiff',
    'fx2.scout.dust',
    'fx2.stamp.tool',
    'fx2.stamp.ink',
    'fx2.stamp.splat',
  ]);
  return [...keys];
}
