// Pack D (one-shot FX): pure geometry shared by the baked parts, the views and the tests.
// No Pixi, no GSAP: point lists and layout numbers only.
import { roundRectPts, type Pts } from '@/art/shapes';

// ---------------------------------------------------------------------------
// Layout (px at UNIT 64). Bursts and the puff sit on the floor point; marker and stamp on their pin.
// ---------------------------------------------------------------------------

export const FX_GEO = {
  /** Burst centre above the floor point: about the lead mouse's chest. */
  burstY: -24,
  sniff: {
    /** Puff cloud centre. */
    puffY: -22,
    /** Where the three puffs bloom, relative to the floor point. */
    puffs: [
      [-8, -20, 1],
      [7, -27, 0.85],
      [3, -15, 0.75],
    ] as const satisfies readonly (readonly [number, number, number])[],
    /** Sniff lines either side of the puff (nose twitch). */
    whiffX: 18,
    /** The tag hangs from this point (its string top). */
    tagHangY: -50,
  },
  tag: {
    /** Tag body, relative to the hang point (string top). */
    top: 10,
    bottom: 36,
    halfW: 12,
    /** Corner cut at the top of the tag. */
    cut: 6,
    hole: { y: 15, r: 2.6 },
    glyphY: 26,
  },
  marker: {
    /** Stop flag: post height and octagon radius. */
    postH: 24,
    signR: 10.5,
    /** Chalk check, relative to the pin point. */
    check: [-11, -13, -4, -5, 12, -24] as const,
  },
  stamp: {
    w: 124,
    h: 44,
    r: 7,
    /** Tilt of the stamp and its impression (a turn, never a skew). */
    tilt: -0.11,
    letterW: 10,
    letterH: 18,
    gap: 4.5,
    stroke: 3,
    /** Tool: how far above the pin it starts and lifts to. */
    liftY: -64,
  },
} as const;

/** The word the revenge stamp prints. */
export const REVENGE_WORD = 'REVENGE';

/** Ink spatter around the impression: x, y (pin space, before the tilt), scale, angle. */
export const STAMP_SPATTER: readonly (readonly [number, number, number, number])[] = [
  [-66, -14, 1, 0.4],
  [64, 12, 0.9, 2.6],
  [58, -24, 0.65, -0.9],
  [-58, 22, 0.7, 2],
  [6, 28, 0.55, 1.4],
];

/** Chalk dust puffs around a scout marker as it is drawn. */
export const MARKER_DUST: readonly (readonly [number, number])[] = [
  [-14, -3],
  [14, -4],
];

// ---------------------------------------------------------------------------
// Stroke letters (like `hexDigitStrokes` in art/parts/traps.ts, but upright capitals).
// ---------------------------------------------------------------------------

/** Open polylines for one capital letter in a w x h box centred on (0, 0); [] if unknown. */
export function stampLetterStrokes(ch: string, w: number, h: number): Pts[] {
  const x0 = -w / 2, x1 = w / 2, y0 = -h / 2, y1 = h / 2;
  const k = Math.min(w, h) * 0.28; // corner round-off
  switch (ch.toUpperCase()) {
    case 'E':
      return [
        [x1, y0, x0, y0, x0, y1, x1, y1],
        [x0, 0, x1 - w * 0.2, 0],
      ];
    case 'R':
      return [
        [x0, y1, x0, y0, x1 - k, y0, x1, y0 + k, x1, -k, x1 - k, 0, x0, 0],
        [x0 + w * 0.4, 0, x1, y1],
      ];
    case 'V':
      return [[x0, y0, 0, y1, x1, y0]];
    case 'N':
      return [[x0, y1, x0, y0, x1, y1, x1, y0]];
    case 'G':
      return [[x1, y0 + k, x1 - k, y0, x0 + k, y0, x0, y0 + k, x0, y1 - k, x0 + k, y1, x1 - k, y1, x1, y1 - k, x1, 0, 0, 0]];
    default:
      return [];
  }
}

/** Every letter's strokes, laid out left to right and centred on (0, 0). */
export function stampWordStrokes(word: string, w: number, h: number, gap: number): Pts[] {
  const n = word.length;
  const total = n * w + (n - 1) * gap;
  const out: Pts[] = [];
  [...word].forEach((ch, i) => {
    const cx = -total / 2 + w / 2 + i * (w + gap);
    for (const s of stampLetterStrokes(ch, w, h)) out.push(s.map((v, j) => (j % 2 === 0 ? v + cx : v)));
  });
  return out;
}

/** Width of `stampWordStrokes(word, w, h, gap)`. */
export function stampWordWidth(word: string, w: number, gap: number): number {
  return word.length * w + (word.length - 1) * gap;
}

/**
 * A closed loop split into open runs with gaps (worn rubber-stamp border). `gaps` are
 * [start, end) fractions of the vertex count; vertices inside a gap are dropped.
 */
export function brokenLoop(pts: Pts, gaps: readonly (readonly [number, number])[]): Pts[] {
  const n = pts.length / 2;
  const inGap = (i: number) => gaps.some(([a, b]) => i / n >= a && i / n < b);
  const runs: Pts[] = [];
  let cur: Pts = [];
  // Walk once around, closing back to the start so the loop has no seam where there is no gap.
  for (let k = 0; k <= n; k++) {
    const i = k % n;
    if (inGap(i)) {
      if (cur.length >= 4) runs.push(cur);
      cur = [];
      continue;
    }
    cur.push(pts[i * 2]!, pts[i * 2 + 1]!);
  }
  if (cur.length >= 4) runs.push(cur);
  // If the loop had no gap at the seam, join the last run onto the first.
  if (runs.length > 1 && !inGap(0) && !inGap(n - 1)) {
    const last = runs.pop()!;
    runs[0] = [...last.slice(0, -2), ...runs[0]!];
  }
  return runs;
}

/** Rounded-rect loop centred on (0, 0). */
export function centredRoundRect(w: number, h: number, r: number): Pts {
  return roundRectPts(-w / 2, -h / 2, w, h, r);
}

// ---------------------------------------------------------------------------
// Particle and accent outlines
// ---------------------------------------------------------------------------

/** Regular polygon with n corners, first corner rotated by `rot` from straight up. */
export function regularPts(n: number, r: number, cx = 0, cy = 0, rot = 0): Pts {
  const pts: Pts = [];
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + rot + (i / n) * Math.PI * 2;
    pts.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  return pts;
}

/** Star with per-point outer radii (jagged clang star), first point straight up. */
export function jaggedStarPts(outer: readonly number[], inner: number): Pts {
  const n = outer.length;
  const pts: Pts = [];
  for (let i = 0; i < n * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / n;
    const r = i % 2 === 0 ? outer[i / 2]! : inner;
    pts.push(Math.cos(a) * r, Math.sin(a) * r);
  }
  return pts;
}

/** 4-point twinkle with concave sides (metal glint). */
export function glintPts(outer: number, inner: number): Pts {
  const pts: Pts = [];
  const n = 48;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = Math.pow(1 - Math.abs(Math.sin(2 * a)), 2.6);
    const r = inner + (outer - inner) * k;
    pts.push(Math.sin(a) * r, -Math.cos(a) * r);
  }
  return pts;
}

/** Flame tongue, base centred on (cx, by), tip `lean` px sideways. Base round, tip pointed. */
export function flameTonguePts(cx: number, by: number, w: number, h: number, lean: number): Pts {
  const pts: Pts = [];
  const n = 18;
  // Right side up from the base, then left side down.
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const half = (w / 2) * Math.sin(Math.PI * (0.5 + 0.5 * t)) * (1 - 0.15 * t) + (w / 2) * 0.12 * (1 - t);
    pts.push(cx + half * (1 - t) + lean * t * t, by - h * t);
  }
  for (let i = n - 1; i >= 1; i--) {
    const t = i / n;
    const half = (w / 2) * Math.sin(Math.PI * (0.5 + 0.5 * t)) * (1 - 0.15 * t) + (w / 2) * 0.12 * (1 - t);
    pts.push(cx - half * (1 - t) + lean * t * t, by - h * t);
  }
  // Round bottom.
  for (let i = 1; i < 8; i++) {
    const a = Math.PI - (i / 8) * Math.PI;
    pts.push(cx + Math.cos(a) * (w / 2) * 0.62, by + Math.sin(a) * w * 0.18);
  }
  return pts;
}

/** Ice shard: a long thin diamond, point up, centred. */
export function shardPts(w: number, h: number): Pts {
  return [0, -h / 2, w / 2, -h * 0.08, 0, h / 2, -w / 2, -h * 0.14];
}

/** Ember spark: a teardrop with its point up, centred on the round part. */
export function sparkPts(w: number, h: number): Pts {
  const pts: Pts = [];
  const n = 20;
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    pts.push((w / 2) * Math.sin(t) * Math.sin(t / 2) * 1.3, -(h / 2) * Math.cos(t));
  }
  return pts;
}

/** Luggage tag hanging from (0, 0): body with both top corners cut, relative to the hang point. */
export function tagPts(): Pts {
  const { top, bottom, halfW: hw, cut } = FX_GEO.tag;
  const r = 3;
  return [
    -hw + cut, top,
    hw - cut, top,
    hw, top + cut,
    hw, bottom - r,
    hw - r * 0.3, bottom - r * 0.3,
    hw - r, bottom,
    -hw + r, bottom,
    -hw + r * 0.3, bottom - r * 0.3,
    -hw, bottom - r,
    -hw, top + cut,
  ];
}
