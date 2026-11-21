import type { PartDef } from '../ArtKit';
import type { Pen } from '../pen';
import { arcPts, circlePts, type Pts } from '../shapes';
import { C } from '../tokens';

/** FX outline: a touch thinner than characters (they are small), same colour. */
const FX_OUTLINE = 2.4;

/**
 * Speech bubble geometry (px at UNIT 64). Bubble origin = tail tip, so an emote can be
 * parked just above a head and scale out of it.
 */
export const BUBBLE = { x: -9, y: -34, w: 32, h: 25, r: 10 } as const;
/** Where the glyph sits inside the bubble, relative to the tail tip. */
export const BUBBLE_CENTER = { x: BUBBLE.x + BUBBLE.w / 2, y: BUBBLE.y + BUBBLE.h / 2 } as const;

function bubblePts(): Pts {
  const { x, y, w, h, r } = BUBBLE;
  const q = Math.PI / 2;
  const b = y + h;
  return [
    ...arcPts(x + w - r, y + r, r, r, -q, 0, 6),
    ...arcPts(x + w - r, b - r, r, r, 0, q, 6),
    // Tail: leaves the bottom edge and points down-left to the origin.
    9,
    b,
    0,
    0,
    2,
    b,
    ...arcPts(x + r, b - r, r, r, q, 2 * q, 6),
    ...arcPts(x + r, y + r, r, r, 2 * q, 3 * q, 6),
  ];
}

/** Classic parametric heart, centred, ~2·16·s wide. */
function heartPts(s: number): Pts {
  const pts: Pts = [];
  const n = 40;
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    const x = 16 * Math.pow(Math.sin(t), 3);
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    pts.push(x * s, -y * s - 1.2);
  }
  return pts;
}

/** Star with n points (outer/inner radius), first point straight up. */
function starPts(n: number, outer: number, inner: number): Pts {
  const pts: Pts = [];
  for (let i = 0; i < n * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / n;
    const r = i % 2 === 0 ? outer : inner;
    pts.push(Math.cos(a) * r, Math.sin(a) * r);
  }
  return pts;
}

/** 4-point twinkle: sharp tips, concave sides, vertical arms a bit longer. */
function sparklePts(outer: number, inner: number): Pts {
  const pts: Pts = [];
  const n = 64;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2; // 0 = straight up
    const k = Math.pow(1 - Math.abs(Math.sin(2 * a)), 2.4);
    const tip = outer * (0.78 + 0.22 * Math.abs(Math.cos(a)));
    const r = inner + (tip - inner) * k;
    pts.push(Math.sin(a) * r, -Math.cos(a) * r);
  }
  return pts;
}

/** Teardrop, point up, centred on the round part. */
function dropPts(w: number, h: number): Pts {
  const pts: Pts = [];
  const n = 32;
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    pts.push(w * Math.sin(t) * Math.sin(t / 2), -h * Math.cos(t));
  }
  return pts;
}

/** Union of circles with one shared outline: outline pass first, fills on top. */
function cloud(pen: Pen, puffs: readonly (readonly [number, number, number])[], fill: number, outline: number): void {
  for (const [x, y, r] of puffs) pen.poly(circlePts(x, y, r + outline / 2, 32), { fill: C.outline, outline: 0 });
  for (const [x, y, r] of puffs) pen.poly(circlePts(x, y, r - outline / 2, 32), { fill, outline: 0 });
}

const POOF: readonly (readonly [number, number, number])[] = [
  [-4, -6, 10.5],
  [8, -4, 10],
  [-13, 2, 8],
  [15, 4, 7.5],
  [-5, 6, 8],
  [6, 6, 8],
];

export const fxParts: PartDef[] = [
  {
    key: 'fx.bubble',
    draw(pen) {
      pen.poly(bubblePts(), { fill: C.uiPaper, outline: FX_OUTLINE });
    },
  },
  {
    key: 'fx.glyph.question',
    draw(pen) {
      const hook = [...arcPts(0, -3.5, 4.6, 4.2, Math.PI * 1.05, Math.PI * 2.3, 10), 0.6, 2.4];
      pen.line(hook, { width: 3.6, color: C.uiInk });
      pen.dot(0.4, 7, 2.1, C.uiInk);
    },
  },
  {
    key: 'fx.glyph.exclaim',
    draw(pen) {
      pen.poly([-2.6, -8.5, 2.6, -8.5, 1.3, 3, -1.3, 3], { fill: C.uiInk, outline: 1.4, outlineColor: C.uiInk });
      pen.dot(0, 7, 2.2, C.uiInk);
    },
  },
  {
    key: 'fx.glyph.heart',
    draw(pen) {
      pen.poly(heartPts(0.44), { fill: C.mouseNose, outline: 2 });
      pen.ellipse(-3.2, -3.2, 1.8, 1.2, { fill: { color: C.eyeWhite, alpha: 0.8 }, outline: 0, rigid: true });
    },
  },
  {
    key: 'fx.glyph.dots',
    draw(pen) {
      for (const x of [-6, 0, 6]) pen.dot(x, 1, 2.1, C.uiInk);
    },
  },
  {
    key: 'fx.star',
    draw(pen) {
      pen.poly(starPts(5, 10, 5), { fill: C.lantern, outline: FX_OUTLINE });
      pen.dot(-1.6, -2, 1.5, C.eyeWhite, 0.85);
    },
  },
  {
    key: 'fx.poof',
    draw(pen) {
      cloud(pen, POOF, C.fog, FX_OUTLINE);
      // Lit tops: smaller white puffs nudged up inside each big one.
      for (const [x, y, r] of POOF.slice(0, 3)) {
        pen.poly(circlePts(x - r * 0.2, y - r * 0.25, r * 0.55, 24), {
          fill: { color: C.eyeWhite, alpha: 0.55 },
          outline: 0,
        });
      }
    },
  },
  {
    key: 'fx.sparkle',
    draw(pen) {
      pen.poly(sparklePts(10.5, 2.6), { fill: C.vaultLight, outline: 2 });
      pen.dot(0, 0, 1.3, C.eyeWhite);
    },
  },
  {
    key: 'fx.sweat',
    draw(pen) {
      pen.poly(dropPts(6.5, 9.5), { fill: C.fog, outline: 2.2 });
      pen.ellipse(-2.2, 2.5, 1.3, 2.4, { fill: { color: C.eyeWhite, alpha: 0.95 }, outline: 0, rigid: true });
    },
  },
];
