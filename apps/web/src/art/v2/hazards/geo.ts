// Pack A (hazards): geometry shared by the baked parts and the views, plus pure helpers.
// Runtime-pure (no Pixi, no GSAP) so it is unit-testable. Origin = lane floor centre of a
// ~150 x 110 cell (as `TRAP_GEO`), y up is negative.
import { boundsOf, type Pts } from '@/art/shapes';
import { TRAP_GEO } from '@/art/parts/traps';
import { HAZARD_STATES, type ElementHazardKind, type HazardKind, type HazardState } from '@/art/v2/contracts';

// ---------------------------------------------------------------------------
// States
// ---------------------------------------------------------------------------

const SPIKE_STATES: readonly HazardState[] = HAZARD_STATES.filter((s) => s !== 'countered');

export function isElementHazard(kind: HazardKind): kind is ElementHazardKind {
  return kind !== 'spike';
}

/** States a hazard can show. The spike cannot be countered (rules), so it has no `countered` look. */
export function validHazardStates(kind: HazardKind): readonly HazardState[] {
  return isElementHazard(kind) ? HAZARD_STATES : SPIKE_STATES;
}

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

/**
 * Flame tongue: round bottom (radius w / 2) sitting on `baseY`, sides curving in to a pointed tip
 * `h` above the base, the tip pushed `lean` px sideways.
 */
export function flamePts(cx: number, baseY: number, w: number, h: number, lean = 0, n = 8): Pts {
  const r = w / 2;
  const cy = baseY - r;
  const tipX = cx + lean, tipY = baseY - h;
  const pts: Pts = [];
  // Right side: quadratic from the bulge up to the tip.
  const side = (sx: number, from: number, to: number) => {
    const ctrlX = sx, ctrlY = cy - (h - r) * 0.55;
    for (let i = from; i !== to; i += from < to ? 1 : -1) {
      const t = i / n;
      const u = 1 - t;
      pts.push(u * u * sx + 2 * u * t * ctrlX + t * t * tipX, u * u * cy + 2 * u * t * ctrlY + t * t * tipY);
    }
  };
  side(cx + r, 0, n);
  pts.push(tipX, tipY);
  side(cx - r, n - 1, -1);
  // Bottom half circle, left to right through the bottom (y down = positive sin).
  for (let i = 1; i < n; i++) {
    const a = Math.PI - (Math.PI * i) / n;
    pts.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  return pts;
}

/**
 * Crescent blade: the outer arc of a circle (centre cx, cy, radius r) from angle a0 to a1, and an
 * inner edge that tapers from 0 at both tips to `d` thick in the middle. Sharp tips, no flat ends.
 */
export function crescentPts(cx: number, cy: number, r: number, d: number, a0: number, a1: number, n = 28): Pts {
  const pts: Pts = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    pts.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  for (let i = n - 1; i >= 1; i--) {
    const a = a0 + ((a1 - a0) * i) / n;
    const rr = r - d * Math.sin((Math.PI * i) / n);
    pts.push(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  return pts;
}

/**
 * Broad half-moon blade: the outer arc of a circle (centre cx, cy, radius r) from a0 to a1 (the
 * cutting edge), closed by a back edge that sags `sag` px below the chord between the tips.
 */
export function bladePts(cx: number, cy: number, r: number, a0: number, a1: number, sag: number, n = 28): Pts {
  const pts: Pts = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    pts.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  const x1 = cx + Math.cos(a1) * r, y1 = cy + Math.sin(a1) * r;
  const x0 = cx + Math.cos(a0) * r, y0 = cy + Math.sin(a0) * r;
  // Quadratic back edge from the a1 tip to the a0 tip; its midpoint sits `sag` below the chord.
  const ctrlX = (x0 + x1) / 2, ctrlY = (y0 + y1) / 2 + sag * 2;
  const m = Math.max(4, Math.round(n / 3));
  for (let i = 1; i < m; i++) {
    const t = i / m, u = 1 - t;
    pts.push(u * u * x1 + 2 * u * t * ctrlX + t * t * x0, u * u * y1 + 2 * u * t * ctrlY + t * t * y0);
  }
  return pts;
}

/**
 * Ice crystal: a long pointed hexagon from a narrow base at (x, y) out to its tip `len` away.
 * `angle` is measured from straight up, positive leaning toward +x.
 */
export function crystalPts(x: number, y: number, angle: number, len: number, w: number): Pts {
  const dx = Math.sin(angle), dy = -Math.cos(angle);
  const nx = -dy, ny = dx;
  const at = (along: number, across: number): [number, number] => [x + dx * along + nx * across, y + dy * along + ny * across];
  return [
    ...at(0, -w * 0.3),
    ...at(len * 0.32, -w / 2),
    ...at(len, 0),
    ...at(len * 0.32, w / 2),
    ...at(0, w * 0.3),
  ];
}

/** n angles spread evenly and symmetrically over `spread` rad, centred on 0. */
export function fanAngles(n: number, spread: number): number[] {
  if (n <= 1) return [0];
  return Array.from({ length: n }, (_, i) => -spread / 2 + (spread * i) / (n - 1));
}

/** n-point star (outer / inner radius), first point straight up. */
export function starPts(n: number, outer: number, inner: number): Pts {
  const pts: Pts = [];
  for (let i = 0; i < n * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / n;
    const r = i % 2 === 0 ? outer : inner;
    pts.push(Math.cos(a) * r, Math.sin(a) * r);
  }
  return pts;
}

/** Pendulum extremes after being let go from `start` rad: alternating sign, decaying by `decay`, then 0 (rest). */
export function pendulumKeys(start: number, decay: number, swings: number): number[] {
  const out: number[] = [];
  for (let i = 1; i <= swings; i++) out.push(start * Math.pow(-decay, i));
  out.push(0);
  return out;
}

/** Rotate points about the origin by `angle` (Pixi convention: positive = clockwise on screen, y down). */
export function rotatePts(pts: Pts, angle: number): Pts {
  const c = Math.cos(angle), s = Math.sin(angle);
  const out: Pts = [];
  for (let i = 0; i < pts.length; i += 2) {
    const x = pts[i]!, y = pts[i + 1]!;
    out.push(x * c - y * s, x * s + y * c);
  }
  return out;
}

/** The lowest point (max y) of `pts` once rotated by `angle` about the origin. */
export function lowestPoint(pts: Pts, angle: number): { x: number; y: number } {
  const r = rotatePts(pts, angle);
  const { maxY } = boundsOf(r);
  for (let i = 0; i < r.length; i += 2) if (r[i + 1] === maxY) return { x: r[i]!, y: maxY };
  return { x: 0, y: maxY };
}

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------

const CEILING = -TRAP_GEO.laneH;

export const HZ_GEO = {
  grate: {
    /** Fire cage on the floor: base rail, bars with spike finials, top rail. */
    halfW: 44,
    barXs: [-36, -24, -12, 0, 12, 24, 36],
    railTop: -23,
    finialH: 9,
    /** Firebox sunk into the floor under the cage. */
    pitHalfW: 40,
    pitDepth: 12,
    /** Flame row base (sprite y); tongue heights are at scale 1. */
    flameBaseY: -5,
    tongues: [
      { x: -27, w: 15, h: 34, lean: -3 },
      { x: -10, w: 17, h: 44, lean: 2 },
      { x: 8, w: 17, h: 40, lean: -2 },
      { x: 26, w: 15, h: 32, lean: 3 },
    ],
    /** Flame scale.y per pose: armed glow, after the flare, and the flare peak. */
    armedFlame: 0.75,
    restFlame: 0.9,
    flareFlame: 1.75,
    glowY: -16,
    /** Doused: smoke wisps rest here (and rise from just above the cage). */
    smoke: [
      [-22, -46],
      [2, -58],
      [24, -44],
    ],
    smokeAlpha: 0.85,
    /** Flare sparks fly from near the cage top to these points. */
    sparks: [
      [-30, -74],
      [-14, -96],
      [4, -88],
      [20, -100],
      [34, -70],
    ],
  },
  axe: {
    /** Ceiling bracket (part origin) and the pivot the pendulum swings from. */
    mountY: CEILING,
    pivotY: CEILING + 5,
    haftW: 7,
    /** Half-moon blade, in swing-local coords (pivot = 0, 0; y down along the haft). */
    blade: { cy: 26, r: 34, sag: 7, a0: 0.07 * Math.PI, a1: 0.93 * Math.PI },
    /** Creak back this far before letting go (rad), then swing with this decay. */
    pullBack: 1.05,
    decay: 0.72,
    swings: 4,
    /** One pendulum half-swing (s), whatever the amplitude. */
    halfSwing: 0.34,
    /** Frozen mid-swing (rad, blade toward -x). */
    frozenAngle: 0.55,
    /** Shards that crack off the ice, x offsets from the icicles. */
    shards: [-10, 3, 13],
  },
  vent: {
    pipeHalfW: 12,
    rimHalfW: 26,
    /** Rim top: crystals, the blast and the slumped ice start here. */
    mouthY: -34,
    blastH: 62,
    /** Cold-blast snow flecks end here (start at the mouth). */
    flakes: [
      [-16, -72],
      [-5, -94],
      [7, -82],
      [17, -100],
      [-24, -60],
    ],
    /** Melt drips: x positions (the slumped ice hangs a drip at each). */
    drips: [-21, -9, 16],
    dripTop: 10,
    steam: [
      [-12, -64],
      [12, -72],
    ],
  },
} as const;

/** Big crystals fanned out of the vent mouth (relative to the mouth). */
export const VENT_CRYSTALS = fanAngles(5, 1.9).map((a, i) => ({
  a,
  len: [22, 30, 38, 30, 22][i]!,
  w: [9, 10, 12, 10, 9][i]!,
  x: a * 7,
}));

/** Little crystals at the foot of the vent pipe (relative to the floor point). */
export const VENT_FLOOR_CRYSTALS = [
  { x: -19, a: -0.5, len: 12, w: 6 },
  { x: -26, a: -0.95, len: 9, w: 5 },
  { x: 19, a: 0.5, len: 12, w: 6 },
  { x: 26, a: 1, len: 8, w: 5 },
] as const;

/** The axe blade's outline in swing-local coords. */
export function axeBladePts(): Pts {
  const { cy, r, sag, a0, a1 } = HZ_GEO.axe.blade;
  return bladePts(0, cy, r, a0, a1, sag);
}

/** Where the haft meets the blade: the middle of the blade's sagging back edge (swing-local y). */
export function axeBackY(): number {
  const { cy, r, sag, a0 } = HZ_GEO.axe.blade;
  return cy + Math.sin(a0) * r + sag;
}

/** Where the icicles hang when the axe is frozen: the blade's lowest point, relative to the pivot. */
export function frozenIcicleAnchor(): { x: number; y: number } {
  const p = lowestPoint(axeBladePts(), HZ_GEO.axe.frozenAngle);
  return { x: p.x, y: p.y - 2 };
}
