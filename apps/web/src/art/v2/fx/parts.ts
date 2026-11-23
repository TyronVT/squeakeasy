// Pack D (one-shot FX) baked parts. Owned by pack D. Keys must start with "fx2.".
// Runtime-pure: only type imports from Pixi (see art/parts/traps.ts for the pattern).
//
// Colour (SPEC §7.2): bursts use `ELEMENT_TONE`; the sniff tag is `uiPaper` with a `good` check or
// a `bad` cross; the scout's stop flag is `bad` on a `root` post and its clear mark is white chalk;
// the revenge stamp prints in `bad` ink on a `root` wooden stamp. Never `trapRed`, gold or cipher.
import type { PartDef } from '@/art/ArtKit';
import type { Pen } from '@/art/pen';
import { arcPts, circlePts, type Pts } from '@/art/shapes';
import { C } from '@/art/tokens';
import { ELEMENT_TONE } from '@/art/v2/contracts';
import {
  FX_GEO,
  REVENGE_WORD,
  brokenLoop,
  centredRoundRect,
  flameTonguePts,
  glintPts,
  jaggedStarPts,
  regularPts,
  shardPts,
  sparkPts,
  stampWordStrokes,
  tagPts,
} from './geo';

const O = C.outline;
const EMBER = ELEMENT_TONE.ember;
const FROST = ELEMENT_TONE.frost;
const IRON = ELEMENT_TONE.iron;
/** FX are small: a touch thinner outline than characters, same colour (as art/parts/fx.ts). */
const FX_OUTLINE = 2.2;
const SMALL_OUTLINE = 1.6;
/** Rubber-stamp ink. */
const INK = C.bad;

/** Ink-on-outline stroke: a dark under-stroke, then the colour on top. */
function inkLine(pen: Pen, pts: Pts, width: number, color: number): void {
  pen.line(pts, { width: width + 3, color: O, rigid: true });
  pen.line(pts, { width, color, rigid: true });
}

// ---------------------------------------------------------------------------
// Element bursts
// ---------------------------------------------------------------------------

function drawEmberSpark(pen: Pen): void {
  pen.poly(sparkPts(6, 10), { fill: EMBER.light, outline: SMALL_OUTLINE });
  pen.dot(0, 1.5, 1.2, C.eyeWhite, 0.9);
}

/** Flame lick, base at y = 0 (the view scales it up out of the floor). */
function drawEmberLick(pen: Pen): void {
  pen.poly(flameTonguePts(-11, 0, 16, 26, -7), { fill: EMBER.deep, outline: FX_OUTLINE });
  pen.poly(flameTonguePts(11, 0, 16, 29, 8), { fill: EMBER.deep, outline: FX_OUTLINE });
  pen.poly(flameTonguePts(0, 0, 26, 46, 4), { fill: EMBER.main, outline: FX_OUTLINE });
  pen.poly(flameTonguePts(0.5, -2, 14, 27, 3), { fill: EMBER.light, outline: 0 });
}

function drawFrostShard(pen: Pen): void {
  pen.poly(shardPts(7, 16), { fill: FROST.light, outline: SMALL_OUTLINE });
  pen.line([0, -6.5, 0.8, 5.5], { width: 1.2, color: FROST.deep, alpha: 0.8, rigid: true });
}

/** Ring of rime with crystal points sticking out, centred. */
function drawFrostRing(pen: Pen): void {
  const R = 26;
  const loop = circlePts(0, 0, R, 40);
  const ring = [...loop, loop[0]!, loop[1]!];
  // Crystals first so the ring's outline crosses their bases.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const len = i % 2 === 0 ? 11 : 7;
    const ux = Math.cos(a), uy = Math.sin(a);
    const px = -uy, py = ux;
    const bx = ux * (R - 1), by = uy * (R - 1);
    pen.triangle(
      bx + px * 3.4, by + py * 3.4,
      bx - px * 3.4, by - py * 3.4,
      ux * (R + len), uy * (R + len),
      { fill: FROST.light, outline: SMALL_OUTLINE },
    );
  }
  pen.line(ring, { width: 7, color: O, rigid: true });
  pen.line(ring, { width: 4, color: FROST.main, rigid: true });
  pen.line([...arcPts(0, 0, R, R, Math.PI * 1.1, Math.PI * 1.6, 10)], { width: 1.6, color: FROST.light, rigid: true });
}

function drawIronGlint(pen: Pen): void {
  pen.poly(glintPts(8, 2), { fill: IRON.light, outline: SMALL_OUTLINE });
  pen.dot(0, 0, 1.1, C.eyeWhite);
}

/** Comic clang star: jagged points, a lighter core. Centred. */
function drawIronClang(pen: Pen): void {
  pen.poly(jaggedStarPts([30, 22, 27, 19, 31, 21, 26, 18, 28, 20], 13), { fill: IRON.main, outline: FX_OUTLINE });
  pen.poly(jaggedStarPts([17, 12, 15, 11, 17, 12, 15, 10, 16, 11], 8), { fill: IRON.light, outline: 0 });
  pen.dot(-3, -3, 2.4, C.eyeWhite, 0.9);
}

// ---------------------------------------------------------------------------
// Sniff puff and tag
// ---------------------------------------------------------------------------

/** Small three-lobe puff cloud with one shared outline, centred. */
function drawSniffPuff(pen: Pen): void {
  const lobes: readonly (readonly [number, number, number])[] = [
    [-4, 1, 6.5],
    [4, 0, 7],
    [0, -4, 6.5],
  ];
  for (const [x, y, r] of lobes) pen.poly(circlePts(x, y, r + FX_OUTLINE / 2, 24), { fill: O, outline: 0 });
  for (const [x, y, r] of lobes) pen.poly(circlePts(x, y, r - FX_OUTLINE / 2, 24), { fill: C.fog, outline: 0 });
  pen.poly(circlePts(-1.5, -5, 3, 16), { fill: { color: C.eyeWhite, alpha: 0.7 }, outline: 0, rigid: true });
}

/** Sniff lines: two short arcs, like air being drawn in. Origin between them; mirrored for the left side. */
function drawSniffWhiff(pen: Pen): void {
  pen.line(arcPts(-6, 0, 6, 6, -Math.PI * 0.32, Math.PI * 0.32, 8), { width: 2.2, color: O, alpha: 0.75 });
  pen.line(arcPts(-2, 0, 7, 9, -Math.PI * 0.3, Math.PI * 0.3, 8), { width: 2.2, color: O, alpha: 0.75 });
}

/** Paper tag hanging from (0, 0) on a short string; the glyph is drawn by the caller. */
function drawTag(pen: Pen): void {
  const { top, hole } = FX_GEO.tag;
  // String: a little loop over the hang point down through the hole.
  pen.line([0, 0, -2.5, (hole.y - 2) / 2, 0, hole.y - 1], { width: 1.6, color: O });
  pen.poly(tagPts(), { fill: C.uiPaper, outline: FX_OUTLINE });
  // Reinforced hole.
  pen.circle(0, hole.y, hole.r + 1.6, { fill: C.mouseFurShade, outline: 1.2 });
  pen.dot(0, hole.y, hole.r - 0.6, O);
  // Fold line under the cut corners.
  pen.line([-FX_GEO.tag.halfW + 3, top + 9.5, FX_GEO.tag.halfW - 3, top + 9.5], { width: 1, color: O, alpha: 0.25, rigid: true });
}

function drawTagYes(pen: Pen): void {
  drawTag(pen);
  const y = FX_GEO.tag.glyphY;
  inkLine(pen, [-6, y, -1.5, y + 5, 7, y - 5.5], 3.2, C.good);
}

function drawTagNo(pen: Pen): void {
  drawTag(pen);
  const y = FX_GEO.tag.glyphY;
  inkLine(pen, [-5.5, y - 5.5, 5.5, y + 5.5], 3.2, C.bad);
  inkLine(pen, [5.5, y - 5.5, -5.5, y + 5.5], 3.2, C.bad);
}

// ---------------------------------------------------------------------------
// Scout markers. Origin = the pin point on the floor.
// ---------------------------------------------------------------------------

/** Little stop flag: an octagon sign with a white bar on a wooden post, pushed into a dirt mound. */
function drawScoutBlocked(pen: Pen): void {
  const { postH, signR } = FX_GEO.marker;
  const sy = -postH - signR + 3;
  pen.roundRect(-1.9, -postH, 3.8, postH + 1, 1.5, { fill: C.root, outline: SMALL_OUTLINE });
  pen.ellipse(0, 0, 9, 3.2, { fill: C.soil2, outline: SMALL_OUTLINE });
  pen.poly(regularPts(8, signR, 0, sy, Math.PI / 8), { fill: C.bad, outline: FX_OUTLINE });
  pen.roundRect(-6.2, sy - 1.7, 12.4, 3.4, 1.4, { fill: C.eyeWhite, outline: 0, rigid: true });
}

/** Chalk check on the floor: white chalk over a dark edge, with a little chalk dust. */
function drawScoutClear(pen: Pen): void {
  const [x0, y0, x1, y1, x2, y2] = FX_GEO.marker.check;
  inkLine(pen, [x0, y0, x1, y1, x2, y2], 4.6, C.eyeWhite);
  pen.line([x1 + 3, y1 - 4, x2 - 2, y2 + 4.5], { width: 1.2, color: C.fog, rigid: true });
  for (const [x, y, r] of [[-14, -1, 1.2], [15, -20, 1], [6, -2, 0.9]] as const) pen.dot(x, y, r, C.eyeWhite, 0.85);
}

/** Puff of chalk dust (no outline, soft). */
function drawScoutDust(pen: Pen): void {
  pen.circle(0, 0, 4.5, { fill: { color: C.eyeWhite, alpha: 0.75 }, outline: 0, rigid: true });
  pen.circle(3, -2, 3, { fill: { color: C.fog, alpha: 0.8 }, outline: 0, rigid: true });
}

// ---------------------------------------------------------------------------
// Revenge stamp. Origin = the pin point (impression centre).
// ---------------------------------------------------------------------------

/** Wooden hand stamp, rubber face centred on (0, 0) (drawn upright; the view tilts it). */
function drawStampTool(pen: Pen): void {
  const { w } = FX_GEO.stamp;
  const hw = w / 2 + 2;
  // Inked rubber face, then the wooden block, neck and knob.
  pen.roundRect(-hw + 2, -5, (hw - 2) * 2, 6, 2, { fill: INK, outline: FX_OUTLINE });
  pen.roundRect(-hw, -17, hw * 2, 13, 4, { fill: C.root, outline: FX_OUTLINE });
  pen.line([-hw + 6, -13, hw - 6, -13], { width: 1.4, color: C.laneFloor, alpha: 0.8, rigid: true });
  pen.roundRect(-9, -34, 18, 18, 5, { fill: C.root, outline: FX_OUTLINE });
  pen.ellipse(0, -44, 17, 13, { fill: C.root, outline: FX_OUTLINE });
  pen.ellipse(-5, -48, 6, 3.5, { fill: { color: C.laneFloor, alpha: 0.9 }, outline: 0, rigid: true });
}

/** The impression: worn double border and stroke letters, flat ink (no outline). */
function drawStampInk(pen: Pen): void {
  const { w, h, r, letterW, letterH, gap, stroke } = FX_GEO.stamp;
  for (const run of brokenLoop(centredRoundRect(w - 4, h - 4, r), [
    [0.07, 0.1],
    [0.56, 0.585],
  ])) {
    pen.line(run, { width: 3.2, color: INK, alpha: 0.92 });
  }
  for (const run of brokenLoop(centredRoundRect(w - 14, h - 14, r - 3), [[0.31, 0.34]])) {
    pen.line(run, { width: 1.5, color: INK, alpha: 0.85 });
  }
  for (const s of stampWordStrokes(REVENGE_WORD, letterW, letterH, gap)) {
    pen.line(s, { width: stroke, color: INK, alpha: 0.92, cap: 'square' });
  }
}

/** One ink splat: a blob with two satellite drops. Centred. */
function drawStampSplat(pen: Pen): void {
  pen.poly(regularPts(7, 3.4).map((v, i) => v * (i % 4 < 2 ? 1 : 1.25)), { fill: INK, outline: 0 });
  pen.dot(6, -2, 1.5, INK);
  pen.dot(4.5, 3.5, 1, INK);
}

export const packDParts: readonly PartDef[] = [
  { key: 'fx2.ember.spark', draw: drawEmberSpark },
  { key: 'fx2.ember.lick', draw: drawEmberLick },
  { key: 'fx2.frost.shard', draw: drawFrostShard },
  { key: 'fx2.frost.ring', draw: drawFrostRing },
  { key: 'fx2.iron.glint', draw: drawIronGlint },
  { key: 'fx2.iron.clang', draw: drawIronClang },
  { key: 'fx2.sniff.puff', draw: drawSniffPuff },
  { key: 'fx2.sniff.whiff', draw: drawSniffWhiff },
  { key: 'fx2.sniff.tag.yes', draw: drawTagYes },
  { key: 'fx2.sniff.tag.no', draw: drawTagNo },
  { key: 'fx2.scout.blocked', draw: drawScoutBlocked },
  { key: 'fx2.scout.clear', draw: drawScoutClear },
  { key: 'fx2.scout.dust', draw: drawScoutDust, boil: false },
  { key: 'fx2.stamp.tool', draw: drawStampTool },
  { key: 'fx2.stamp.ink', draw: drawStampInk },
  { key: 'fx2.stamp.splat', draw: drawStampSplat },
];
