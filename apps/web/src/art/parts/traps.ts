// Trap, sealed-fog, padlock and scorch parts (SPEC §7.4, §9.3).
// Runtime-pure: only type imports from Pixi, so the geometry helpers are unit-testable.
import type { PartDef } from '../ArtKit';
import type { Pen } from '../pen';
import { C } from '../tokens';
import { circlePts, roundRectPts, type Pts } from '../shapes';

// ---------------------------------------------------------------------------
// Geometry shared with Trap.ts. Origin of every trap = lane floor centre, y up is negative.
// ---------------------------------------------------------------------------

export const TRAP_GEO = {
  /** Floor-to-ceiling height of a lane at cell size ~150 x 110. */
  laneH: 100,
  /** Default sealed cell box (centred on `cellCy`). */
  cellW: 150,
  cellH: 110,
  cellCy: -50,
  spike: {
    count: 5,
    w: 18,
    /** Spike height above its base (part origin), and the red-hot tip length. */
    h: 32,
    tip: 15,
    /** Plate top edge; the spikes are clipped just under it. */
    plateTop: -9,
    clipY: -6,
    /** Row offset: armed = red tips peeking over the plate, triggered = fully out. */
    armedY: 10,
    triggeredY: -14,
  },
  trapdoor: {
    /** Two doors hinged at +-hingeX, meeting in the middle. */
    hingeX: 41,
    hingeY: 2,
    len: 41,
    thick: 10,
    /** Door swing when open (rad, clockwise for the left door = free end down into the pit). */
    openRot: 1.15,
    holeW: 86,
    holeDepth: 30,
    /** The swung doors are visible above the floor and inside the pit only. */
    clipDepth: 27,
  },
  boulder: {
    r: 24,
    /** Ceiling attach point. */
    mountY: -100,
    /** Chain starts this far below the mount, length below. */
    chainTop: 4,
    chainLen: 24,
  },
} as const;

/** Hanging rock bottom, in swing-local coords (swing origin = mount). */
export const BOULDER_HANG_Y = TRAP_GEO.boulder.chainTop + TRAP_GEO.boulder.chainLen - 4 + TRAP_GEO.boulder.r * 2;
/** Rock bottom on the floor, in swing-local coords. */
export const BOULDER_FLOOR_Y = -TRAP_GEO.boulder.mountY;

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

function signedArea(p: Pts): number {
  let a = 0;
  const n = p.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    a += p[i * 2]! * p[j * 2 + 1]! - p[j * 2]! * p[i * 2 + 1]!;
  }
  return a / 2;
}

/**
 * Sutherland-Hodgman: clip `subject` to the convex polygon `clip` (either winding).
 * Returns [] when nothing is left.
 */
export function clipConvex(subject: Pts, clip: Pts): Pts {
  const s = signedArea(clip) >= 0 ? 1 : -1;
  let out = subject.slice();
  const cn = clip.length / 2;
  for (let e = 0; e < cn && out.length >= 6; e++) {
    const ax = clip[e * 2]!, ay = clip[e * 2 + 1]!;
    const bx = clip[((e + 1) % cn) * 2]!, by = clip[((e + 1) % cn) * 2 + 1]!;
    const side = (x: number, y: number) => s * ((bx - ax) * (y - ay) - (by - ay) * (x - ax));
    const input = out;
    out = [];
    const n = input.length / 2;
    for (let i = 0; i < n; i++) {
      const px = input[i * 2]!, py = input[i * 2 + 1]!;
      const qx = input[((i + 1) % n) * 2]!, qy = input[((i + 1) % n) * 2 + 1]!;
      const sp = side(px, py), sq = side(qx, qy);
      if (sp >= 0) out.push(px, py);
      if (sp >= 0 !== sq >= 0) {
        const t = sp / (sp - sq);
        out.push(px + (qx - px) * t, py + (qy - py) * t);
      }
    }
  }
  return out.length >= 6 ? out : [];
}

/** Axis-aligned rectangle polygon, top-left (x, y). */
export function rectPts(x: number, y: number, w: number, h: number): Pts {
  return [x, y, x + w, y, x + w, y + h, x, y + h];
}

/** Slanted hazard stripes clipped to a rectangle (every other band; the base fill shows between). */
export function hazardStripes(x: number, y: number, w: number, h: number, stripeW: number, slant = 0.8): Pts[] {
  const clip = rectPts(x, y, w, h);
  const out: Pts[] = [];
  const dx = h * slant;
  for (let u = x - dx; u < x + w; u += stripeW * 2) {
    const band = [u, y + h, u + stripeW, y + h, u + stripeW + dx, y, u + dx, y];
    const c = clipConvex(band, clip);
    if (c.length >= 6) out.push(c);
  }
  return out;
}

/** Per-layer alphas so n stacked layers ramp linearly from 1/n at the edge to 1 in the middle. */
export function softLayerAlphas(n: number): number[] {
  return Array.from({ length: n }, (_, i) => 1 / (n - i));
}

/** Seven-segment layout: a top, b upper-right, c lower-right, d bottom, e lower-left, f upper-left, g middle. */
const SEGMENTS: Record<string, string> = {
  '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc',
  '8': 'abcdefg', '9': 'abcdfg', a: 'abcefg', b: 'cdefg', c: 'adef', d: 'bcdeg', e: 'adefg', f: 'aefg',
};

export const HEX_DIGITS = '0123456789abcdef';

/** Stroke polylines for one hex digit in a w x h box centred on the origin, slightly italic. */
export function hexDigitStrokes(ch: string, w = 8, h = 14, slant = 0.12): Pts[] {
  const segs = SEGMENTS[ch.toLowerCase()];
  if (!segs) return [];
  const x0 = -w / 2, x1 = w / 2, y0 = -h / 2, y1 = h / 2;
  const ends: Record<string, [number, number, number, number]> = {
    a: [x0, y0, x1, y0], b: [x1, y0, x1, 0], c: [x1, 0, x1, y1], d: [x0, y1, x1, y1],
    e: [x0, 0, x0, y1], f: [x0, y0, x0, 0], g: [x0, 0, x1, 0],
  };
  return [...segs].map((s) => {
    const [ax, ay, bx, by] = ends[s]!;
    return [ax - ay * slant, ay, bx - by * slant, by];
  });
}

// ---------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------

const O = C.outline;

function drawSpikePlate(pen: Pen): void {
  const { plateTop } = TRAP_GEO.spike;
  pen.roundRect(-50, plateTop, 100, 12, 4, { fill: C.trapMetal });
  // Slot the spikes come out of, plus rivets.
  pen.line([-43, plateTop + 3.5, 43, plateTop + 3.5], { width: 2, color: O, alpha: 0.55 });
  for (const x of [-40, -20, 0, 20, 40]) pen.dot(x, plateTop + 7.5, 1.6, O, 0.7);
  // Warning chevrons at the ends: triangles point inward.
  pen.triangle(-49, plateTop - 1, -49, plateTop - 13, -41, plateTop - 7, { fill: C.trapOrange, outline: 2 });
  pen.triangle(49, plateTop - 1, 49, plateTop - 13, 41, plateTop - 7, { fill: C.trapOrange, outline: 2 });
}

/** Row of spikes, base at y = 0 (extends below so a half-raised row never shows a gap). */
function drawSpikeRow(pen: Pen): void {
  const { count, w, h, tip } = TRAP_GEO.spike;
  const span = count * w;
  for (let i = 0; i < count; i++) {
    const cx = -span / 2 + w / 2 + i * w;
    const hw = w / 2;
    const cutHw = (hw * tip) / h;
    // Metal shaft (trapezoid) then a red-hot tip sharing the cut edge.
    pen.poly([cx - hw, 14, cx - hw, 0, cx - cutHw, -h + tip, cx + cutHw, -h + tip, cx + hw, 0, cx + hw, 14], {
      fill: C.trapMetal,
      outline: 2.6,
    });
    pen.triangle(cx - cutHw, -h + tip, cx, -h, cx + cutHw, -h + tip, { fill: C.trapRed, outline: 2.6 });
  }
}

function drawTrapdoorHole(pen: Pen): void {
  const { holeW: w, holeDepth: d } = TRAP_GEO.trapdoor;
  const hw = w / 2;
  // Open-topped pit: bedrock lining, black depths, outline on the sides and bottom only.
  const lining = roundRectPts(-hw, -12, w, d + 12, 12);
  pen.poly(clipConvex(lining, rectPts(-hw - 2, -1, w + 4, d + 4)), { fill: C.bedrock, outline: 0 });
  pen.poly(clipConvex(roundRectPts(-hw + 6, -12, w - 12, d + 6, 9), rectPts(-hw, -1, w, d)), {
    fill: O,
    outline: 0,
  });
  pen.line([hw, -1, ...belowFloor(lining), -hw, -1], { width: 3, color: O });
}

/**
 * Points of a roundRectPts outline at or below y = 0, in drawing order. roundRectPts starts at
 * the top-right corner and runs clockwise, so this is right wall, bottom, left wall.
 */
export function belowFloor(outline: Pts): Pts {
  const out: Pts = [];
  for (let i = 0; i < outline.length; i += 2) if (outline[i + 1]! >= 0) out.push(outline[i]!, outline[i + 1]!);
  return out;
}

/** Trapdoor door, origin at the hinge; extends along +x to the centre seam. */
function drawTrapdoorPlate(pen: Pen): void {
  const { len, thick } = TRAP_GEO.trapdoor;
  const top = -thick / 2;
  pen.roundRect(-3, top, len + 3, thick, 3, { fill: C.trapOrange });
  for (const s of hazardStripes(5, top + 2, len - 8, thick - 4, 4.5, 0.9)) pen.poly(s, { fill: O, outline: 0 });
  // Hinge knuckle.
  pen.circle(0, 0, 5.5, { fill: C.trapMetal });
  pen.dot(0, 0, 1.6, O);
}

/** Warning sign beside the pit: red triangle with "!" on a metal post. Origin = post foot. */
function drawTrapdoorSign(pen: Pen): void {
  pen.roundRect(-2, -26, 4, 26, 2, { fill: C.trapMetal, outline: 2 });
  pen.poly([0, -45, 11, -25, -11, -25], { fill: C.trapRed });
  pen.line([0, -39, 0, -33], { width: 2.6, color: O });
  pen.dot(0, -29, 1.5, O);
}

/** Ceiling bracket, origin = attach point on the ceiling. */
function drawBoulderMount(pen: Pen): void {
  pen.poly([-14, -7, 14, -7, 7, 3, -7, 3], { fill: C.trapMetal });
  pen.dot(-8, -3, 1.4, O, 0.8);
  pen.dot(8, -3, 1.4, O, 0.8);
  pen.circle(0, 5, 3.5, { fill: C.trapMetal, outline: 2.5 });
}

function chainLinks(pen: Pen, from: number, to: number): number {
  let y = from;
  let i = 0;
  while (y + 9 <= to) {
    if (i % 2 === 0) {
      pen.capsule(0, y + 5, 7, 12, { fill: C.trapMetal, outline: 2.5 });
      pen.capsule(0, y + 5, 2, 5, { fill: O, outline: 0, rigid: true });
    } else {
      pen.capsule(0, y + 5, 3.5, 11, { fill: C.trapMetal, outline: 2.5 });
    }
    y += 8;
    i++;
  }
  return y;
}

/** Chain, origin at its top. */
function drawBoulderChain(pen: Pen): void {
  chainLinks(pen, 0, TRAP_GEO.boulder.chainLen + 2);
}

/** Snapped chain stub with a broken, open link. */
function drawBoulderChainSnapped(pen: Pen): void {
  const y = chainLinks(pen, 0, 18);
  pen.line([-3, y + 1, -4, y + 6, -1, y + 9], { width: 5, color: O });
  pen.line([-3, y + 1, -4, y + 6, -1, y + 9], { width: 2.2, color: C.trapMetal });
  pen.line([6, y + 4, 9, y + 2], { width: 1.5, color: O });
  pen.line([6, y + 8, 10, y + 9], { width: 1.5, color: O });
}

/** Boulder, origin at its bottom contact point. */
function drawBoulderRock(pen: Pen): void {
  const r = TRAP_GEO.boulder.r;
  const cy = -r;
  pen.poly(circlePts(0, cy, r), { fill: C.soil3 });
  // Volume: soft shade on the lower right, kept inside the outline.
  const inner = circlePts(0, cy, r - 2.4);
  const shade = clipConvex(circlePts(-5, cy - 6, r + 1), inner);
  pen.poly(inner, { fill: { color: O, alpha: 0.35 }, outline: 0 });
  if (shade.length) pen.poly(shade, { fill: C.soil3, outline: 0 });
  // Red warning stripe (diagonal band), clipped inside the outline.
  const a = -0.42;
  const dx = Math.cos(a), dy = Math.sin(a), nx = -dy, ny = dx;
  const bx = 0, by = cy - 2, L = r + 8, hw = 5;
  const band = [
    bx - dx * L - nx * hw, by - dy * L - ny * hw,
    bx + dx * L - nx * hw, by + dy * L - ny * hw,
    bx + dx * L + nx * hw, by + dy * L + ny * hw,
    bx - dx * L + nx * hw, by - dy * L + ny * hw,
  ];
  const stripe = clipConvex(band, inner);
  if (stripe.length) pen.poly(stripe, { fill: C.trapRed, outline: 0 });
  // Cracks and pits.
  pen.line([9, cy - 19, 5, cy - 13, 8, cy - 9], { width: 1.8, color: O });
  pen.line([-14, cy + 10, -9, cy + 12], { width: 1.8, color: O });
  pen.ellipse(-10, cy - 11, 2.4, 1.8, { fill: { color: O, alpha: 0.45 }, outline: 0 });
  pen.ellipse(11, cy + 9, 2.8, 2, { fill: { color: O, alpha: 0.45 }, outline: 0 });
}

/** Soft fog cell, centred on the origin: a soft rounded box with cloud puffs on its rim. */
function drawFogCell(pen: Pen): void {
  const { cellW: w, cellH: h } = TRAP_GEO;
  const edge = 18;
  const alphas = softLayerAlphas(8);
  const soft = { outline: 0, rigid: true } as const;
  alphas.forEach((alpha, i) => {
    const inset = (edge * i) / alphas.length;
    pen.roundRect(-w / 2 + 4 + inset, -h / 2 + 4 + inset, w - 8 - inset * 2, h - 8 - inset * 2, 30 - inset, {
      ...soft,
      fill: { color: C.fog, alpha },
    });
  });
  const puffs: [number, number, number][] = [
    [-44, -38, 20], [-6, -42, 22], [36, -38, 19],
    [-34, 38, 19], [8, 40, 20], [44, 36, 17],
    [-58, 2, 18], [58, -4, 18],
  ];
  for (const [cx, cy, r] of puffs) {
    alphas.forEach((alpha, i) => {
      const rr = r - (r * 0.75 * i) / alphas.length;
      pen.circle(cx, cy, rr, { ...soft, fill: { color: C.fog, alpha: alpha * 0.8 } });
    });
  }
}

function drawHexDigit(ch: string) {
  return (pen: Pen) => {
    for (const s of hexDigitStrokes(ch)) pen.line(s, { width: 2.6, color: C.cipher, rigid: true });
  };
}

/** Small padlock, origin at the body centre. */
function drawPadlock(pen: Pen): void {
  const shackle = [-6, -3, -6, -8, -4.5, -12, 0, -13.5, 4.5, -12, 6, -8, 6, -3];
  pen.line(shackle, { width: 7, color: O, rigid: true });
  pen.line(shackle, { width: 2.8, color: C.cipher, rigid: true });
  pen.roundRect(-10, -5, 20, 16, 4, { fill: C.cipher });
  pen.dot(0, 1.5, 2.3, O);
  pen.triangle(-1.6, 2, 1.6, 2, 0, 7, { fill: O, outline: 0, rigid: true });
}

/** Soot blotch on the floor and the wall behind, with a few embers. Origin = floor point. */
function drawScorch(pen: Pen): void {
  const soot = (alpha: number) => ({ fill: { color: O, alpha }, outline: 0, rigid: true });
  // Wall plume.
  pen.ellipse(0, -6, 38, 24, soot(0.1));
  pen.ellipse(-4, -4, 26, 17, soot(0.12));
  // Floor blotch with spiky splat rays (triangular language).
  for (const [x, len, s] of [[-30, 20, -1], [28, 22, 1], [-18, 14, -1], [16, 14, 1]] as const) {
    pen.triangle(x, -2.5, x, 2.5, x + s * len, 0, soot(0.18));
  }
  pen.ellipse(0, 0, 34, 6.5, soot(0.22));
  pen.ellipse(-6, 0.5, 22, 5, soot(0.22));
  pen.ellipse(4, -0.5, 13, 3.5, soot(0.25));
  // Embers.
  for (const [x, y, r] of [[-22, -3, 1.6], [-9, -11, 1.3], [7, -6, 1.8], [19, -2, 1.4], [26, -12, 1.1]] as const) {
    pen.dot(x, y, r + 1.2, C.trapOrange, 0.25);
    pen.dot(x, y, r, C.trapOrange, 0.85);
  }
}

export const trapsParts: PartDef[] = [
  { key: 'trap.spike.plate', draw: drawSpikePlate },
  { key: 'trap.spike.row', draw: drawSpikeRow },
  { key: 'trap.trapdoor.hole', draw: drawTrapdoorHole },
  { key: 'trap.trapdoor.plate', draw: drawTrapdoorPlate },
  { key: 'trap.trapdoor.sign', draw: drawTrapdoorSign },
  { key: 'trap.boulder.mount', draw: drawBoulderMount },
  { key: 'trap.boulder.chain', draw: drawBoulderChain },
  { key: 'trap.boulder.chainSnapped', draw: drawBoulderChainSnapped },
  { key: 'trap.boulder.rock', draw: drawBoulderRock },
  { key: 'fog.cell', draw: drawFogCell, boil: false, pad: 2 },
  { key: 'fog.padlock', draw: drawPadlock },
  ...[...HEX_DIGITS].map((ch): PartDef => ({ key: `fog.hex.${ch}`, draw: drawHexDigit(ch), boil: false, pad: 3 })),
  { key: 'decal.scorch', draw: drawScorch, boil: false },
];
