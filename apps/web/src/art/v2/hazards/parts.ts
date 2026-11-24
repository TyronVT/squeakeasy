// Pack A (hazards) baked parts. Owned by pack A. Keys must start with "hz.".
// Runtime-pure: only type imports from Pixi (see art/parts/traps.ts for the pattern).
//
// Colour (SPEC §7.2): hazard metal is `trapMetal`, the hot accents are `trapOrange` / `trapRed`, and
// each hazard adds its own `ELEMENT_TONE` (ember flames, frost ice). The language stays triangular:
// spike finials on the grate, a horned crescent on the axe, a starburst of crystals on the vent.
import type { PartDef } from '@/art/ArtKit';
import type { Pen } from '@/art/pen';
import { arcPts, type Pts } from '@/art/shapes';
import { C } from '@/art/tokens';
import { softLayerAlphas } from '@/art/parts/traps';
import { ELEMENT_TONE } from '@/art/v2/contracts';
import {
  HZ_GEO,
  VENT_CRYSTALS,
  VENT_FLOOR_CRYSTALS,
  axeBackY,
  axeBladePts,
  bladePts,
  crescentPts,
  crystalPts,
  flamePts,
  starPts,
} from './geo';

const O = C.outline;
const EMBER = ELEMENT_TONE.ember;
const IRON = ELEMENT_TONE.iron;
const FROST = ELEMENT_TONE.frost;
/** Particles and decal details: a touch thinner than the body outline (they are small). */
const SMALL_OUTLINE = 1.8;

const soft = (color: number, alpha: number) => ({ fill: { color, alpha }, outline: 0, rigid: true }) as const;

// ---------------------------------------------------------------------------
// Ember grate
// ---------------------------------------------------------------------------

/** Firebox sunk into the floor under the cage: dark box with a hot lining. Origin = floor point. */
function drawGratePit(pen: Pen): void {
  const { pitHalfW: hw, pitDepth: d } = HZ_GEO.grate;
  pen.roundRect(-hw, -3, hw * 2, d + 3, 4, { fill: C.bedrock });
  pen.roundRect(-hw + 6, -3, hw * 2 - 12, d - 3, 3, { fill: EMBER.deep, outline: 0 });
}

/** Soft warm glow behind the cage (no outline, not boiled). Origin = glow centre. */
function drawGrateGlow(pen: Pen): void {
  const alphas = softLayerAlphas(6);
  alphas.forEach((a, i) => {
    const k = 1 - (i / alphas.length) * 0.7;
    pen.ellipse(0, 0, 58 * k, 30 * k, soft(EMBER.light, a * 0.45));
  });
}

/** Row of flame tongues, base at y = 0. Scaled in y for armed / flare. */
function drawGrateFlames(pen: Pen): void {
  for (const t of HZ_GEO.grate.tongues) {
    pen.poly(flamePts(t.x, 0, t.w, t.h, t.lean), { fill: EMBER.main });
    pen.poly(flamePts(t.x + t.lean * 0.2, -1, t.w * 0.55, t.h * 0.58, t.lean * 0.6), { fill: EMBER.light, outline: 0 });
  }
}

const COAL_LUMPS: readonly [number, number, number, number][] = [
  [-30, -3, 9, 5], [-15, -4, 10, 6], [0, -3, 11, 6], [15, -4, 10, 6], [30, -3, 9, 5],
  [-22, -8, 7, 4], [-7, -9, 8, 5], [8, -9, 8, 5], [23, -8, 7, 4],
];

/** Glowing coal heap inside the cage. Origin = floor point. */
function drawGrateCoals(pen: Pen): void {
  for (const [x, y, rx, ry] of COAL_LUMPS) {
    pen.ellipse(x, y, rx, ry, { fill: EMBER.deep, outline: 2.4 });
    pen.ellipse(x - 1.5, y - ry * 0.35, rx * 0.5, ry * 0.35, { fill: EMBER.light, outline: 0 });
  }
}

/** Smothered coals: dark lumps under a dusting of ash. Origin = floor point. */
function drawGrateAsh(pen: Pen): void {
  for (const [x, y, rx, ry] of COAL_LUMPS) {
    pen.ellipse(x, y, rx, ry, { fill: C.bedrock, outline: 2.4 });
    pen.ellipse(x, y - ry * 0.45, rx * 0.7, ry * 0.4, { fill: C.pebble, outline: 0 });
  }
}

/** The fire cage: bars with spiky finials between a top and a base rail. Origin = floor point. */
function drawGrateCage(pen: Pen): void {
  const { halfW, barXs, railTop, finialH } = HZ_GEO.grate;
  for (const x of barXs) pen.roundRect(x - 2, railTop + 3, 4, -railTop - 4, 1.5, { fill: C.trapMetal, outline: 2.4 });
  for (const x of barXs) pen.triangle(x - 4, railTop + 1, x, railTop - finialH, x + 4, railTop + 1, { fill: C.trapMetal, outline: 2.4 });
  pen.roundRect(-halfW + 2, railTop, (halfW - 2) * 2, 5, 2.5, { fill: C.trapMetal });
  pen.roundRect(-halfW, -4, halfW * 2, 7, 3, { fill: C.trapMetal });
  for (const x of [-38, -26, 26, 38]) pen.dot(x, -0.5, 1.4, O, 0.75);
  // Hot warning diamond on the base rail.
  pen.poly([0, -6, 6, -0.5, 0, 5, -6, -0.5], { fill: C.trapOrange, outline: 2 });
}

/** A flare spark: small four-point diamond. Origin = centre. */
function drawGrateSpark(pen: Pen): void {
  pen.poly([0, -5, 1.8, 0, 0, 5, -1.8, 0], { fill: EMBER.light, outline: SMALL_OUTLINE });
}

/** Smoke / steam wisp: three puffs curling up. Origin = bottom puff centre. */
function drawSmoke(pen: Pen): void {
  pen.circle(0, 0, 8, { fill: IRON.light, outline: 2 });
  pen.circle(6, -9, 6.4, { fill: IRON.light, outline: 2 });
  pen.circle(1, -17, 4.6, { fill: IRON.light, outline: 2 });
}

// ---------------------------------------------------------------------------
// Swinging axe
// ---------------------------------------------------------------------------

/** Ceiling bracket with the pivot ring. Origin = attach point on the ceiling. */
function drawAxeMount(pen: Pen): void {
  pen.poly([-16, -7, 16, -7, 8, 4, -8, 4], { fill: C.trapMetal });
  pen.dot(-9, -3, 1.4, O, 0.8);
  pen.dot(9, -3, 1.4, O, 0.8);
  pen.circle(0, HZ_GEO.axe.pivotY - HZ_GEO.axe.mountY, 4.8, { fill: C.trapMetal, outline: 2.5 });
  pen.dot(0, HZ_GEO.axe.pivotY - HZ_GEO.axe.mountY, 1.5, O);
}

/** Haft and broad half-moon blade with a red-hot edge. Origin = pivot, hanging along +y. */
function drawAxeArm(pen: Pen): void {
  const { haftW, blade } = HZ_GEO.axe;
  const { cy, r, a0, a1 } = blade;
  const back = axeBackY();
  pen.roundRect(-haftW / 2, -3, haftW, back + 5, 3, { fill: C.trapMetal });
  pen.poly(axeBladePts(), { fill: IRON.main });
  // Red-hot cutting edge hugging the outer arc, kept inside the outline.
  pen.poly(crescentPts(0, cy, r - 1.6, 6.5, a0 + 0.04, a1 - 0.04), { fill: C.trapRed, outline: 0 });
  // Shine streak across the thick middle of the blade.
  pen.line(arcPts(0, cy, r - 13, r - 13, 0.36 * Math.PI, 0.64 * Math.PI, 8), { width: 2.6, color: IRON.light, rigid: true });
  // Collar where the haft meets the blade.
  pen.roundRect(-6.5, back - 6, 13, 10, 3, { fill: IRON.deep, outline: 2.4 });
  pen.dot(0, back - 1, 1.5, IRON.light);
}

/** Ice cladding over the frozen blade and haft (child of the swing). Origin = pivot. */
function drawAxeIce(pen: Pen): void {
  const { cy, r, sag, a0, a1 } = HZ_GEO.axe.blade;
  // Frost creeping up the haft.
  pen.roundRect(-6, 10, 12, axeBackY() - 8, 5, { fill: FROST.light, outline: 2 });
  // Crystals jutting out of the shell: a spiky rim reads as "frozen" by shape.
  for (const a of [a0 + 0.05, 0.27 * Math.PI, 0.5 * Math.PI, 0.73 * Math.PI, a1 - 0.05]) {
    const bx = Math.cos(a) * (r + 1), by = cy + Math.sin(a) * (r + 1);
    const out = Math.atan2(Math.cos(a), -Math.sin(a)); // outward, measured from straight up
    pen.poly(crystalPts(bx, by, out, 11, 7), { fill: FROST.main, outline: 2 });
  }
  // Translucent shell around the whole blade.
  pen.poly(bladePts(0, cy - 2, r + 5, a0 - 0.1, a1 + 0.1, sag - 4), { fill: { color: FROST.light, alpha: 0.6 }, outline: 2 });
  pen.line([-14, cy + 18, -6, cy + 25], { width: 2, color: FROST.light, rigid: true });
  pen.line([10, cy + 22, 15, cy + 18], { width: 2, color: FROST.light, rigid: true });
}

/** Icicles hanging (world-aligned) from the frozen blade. Origin = attach point, hanging along +y. */
function drawAxeIcicles(pen: Pen): void {
  const sticks: [number, number, number][] = [[-7, 5, 13], [1, 6, 20], [9, 4, 10]];
  for (const [x, w, h] of sticks) {
    pen.triangle(x - w / 2, -1, x + w / 2, -1, x, h, { fill: FROST.main, outline: 2 });
    pen.line([x - w * 0.15, 1, x, h * 0.6], { width: 1.4, color: FROST.light, rigid: true });
  }
}

/** Ice shard cracking off. Origin = centre. */
function drawAxeShard(pen: Pen): void {
  pen.triangle(-3, -3, 4, -1, -1, 5, { fill: FROST.light, outline: SMALL_OUTLINE });
}

/** Blade scrapes on the back wall along the swing arc, plus scuffs. Origin = floor point. */
function drawAxeGouge(pen: Pen): void {
  const { pivotY } = HZ_GEO.axe;
  const reach = HZ_GEO.axe.blade.cy + HZ_GEO.axe.blade.r;
  const q = Math.PI / 2;
  pen.ellipse(0, pivotY + reach + 2, 30, 7, soft(O, 0.1));
  pen.line(arcPts(0, pivotY, reach - 2, reach - 2, q - 0.5, q + 0.5, 12), { width: 2.6, color: O, alpha: 0.5, rigid: true });
  pen.line(arcPts(0, pivotY, reach + 4, reach + 4, q - 0.32, q + 0.28, 10), { width: 2, color: O, alpha: 0.4, rigid: true });
  pen.line(arcPts(0, pivotY, reach - 7, reach - 7, q - 0.2, q + 0.36, 8), { width: 1.6, color: O, alpha: 0.35, rigid: true });
  // Spark-burn nicks at the bottom of the arc.
  for (const [x, y] of [[-14, -30], [3, -28], [16, -31]] as const) {
    pen.dot(x, y, 2.4, C.trapOrange, 0.25);
    pen.dot(x, y, 1.2, C.trapOrange, 0.8);
  }
}

// ---------------------------------------------------------------------------
// Frost vent
// ---------------------------------------------------------------------------

/** Pipe stub out of the floor with louvre slots, a flared hood, a rim and a base flange. Origin = floor point. */
function drawVentPipe(pen: Pen): void {
  const { pipeHalfW: pw, rimHalfW: rw, mouthY } = HZ_GEO.vent;
  pen.roundRect(-pw, mouthY + 12, pw * 2, -mouthY - 8, 3, { fill: C.trapMetal });
  for (const y of [-19, -14, -9]) pen.line([-pw + 5, y, pw - 5, y], { width: 2.4, color: O });
  pen.poly([-pw - 1, mouthY + 13, pw + 1, mouthY + 13, rw - 2, mouthY + 4, -rw + 2, mouthY + 4], { fill: C.trapMetal });
  pen.roundRect(-rw, mouthY, rw * 2, 6, 3, { fill: C.trapMetal });
  // Rime on the rim and the flange.
  pen.roundRect(-rw + 4, mouthY + 0.5, rw * 2 - 8, 2.2, 1.1, { fill: FROST.light, outline: 0, rigid: true });
  pen.roundRect(-pw - 6, -4, (pw + 6) * 2, 6, 2, { fill: C.trapMetal });
  for (const x of [-pw - 2, pw + 2]) pen.dot(x, -1, 1.4, O, 0.75);
}

function drawCrystal(pen: Pen, x: number, y: number, a: number, len: number, w: number): void {
  pen.poly(crystalPts(x, y, a, len, w), { fill: FROST.main, outline: 2.6 });
  // Facet highlight along the crystal axis.
  const dx = Math.sin(a), dy = -Math.cos(a);
  pen.line([x + dx * len * 0.15 - dy * w * 0.12, y + dy * len * 0.15 + dx * w * 0.12, x + dx * len * 0.7, y + dy * len * 0.7], {
    width: 2,
    color: FROST.light,
    rigid: true,
  });
}

/** Starburst of big crystals out of the vent mouth. Origin = mouth centre (rim top). */
function drawVentCrystals(pen: Pen): void {
  // Outer crystals first so the tall middle one sits on top.
  const order = [0, 4, 1, 3, 2];
  for (const i of order) {
    const c = VENT_CRYSTALS[i]!;
    drawCrystal(pen, c.x, 3, c.a, c.len, c.w);
  }
}

/** Little crystals at the pipe foot. Origin = floor point. */
function drawVentFloorIce(pen: Pen): void {
  for (const c of VENT_FLOOR_CRYSTALS) drawCrystal(pen, c.x, 1, c.a, c.len, c.w);
}

/** Cold blast column out of the mouth: soft widening plume with wind chevrons. Origin = mouth centre. */
function drawVentBlast(pen: Pen): void {
  const h = HZ_GEO.vent.blastH;
  const alphas = softLayerAlphas(6);
  alphas.forEach((a, i) => {
    const k = i * 2.4;
    const top = -h + k;
    pen.poly([-15 + k * 0.4, 0, 15 - k * 0.4, 0, ...arcPts(0, top + 12, 34 - k, 12, 0, -Math.PI, 10)], soft(FROST.light, a * 0.6));
  });
  for (const s of [-1, 1]) pen.line([s * 7, -6, s * 18, -h + 14], { width: 2.4, color: FROST.main, alpha: 0.7, rigid: true });
  for (const [x, y] of [[0, -24], [-11, -42], [12, -38], [0, -52]] as const) {
    pen.line([x - 5, y + 5, x, y, x + 5, y + 5], { width: 2.4, color: FROST.deep, alpha: 0.8, rigid: true });
  }
}

/** A snow fleck: small six-point star. Origin = centre. */
function drawVentFlake(pen: Pen): void {
  pen.poly(starPts(6, 4.5, 1.8), { fill: FROST.light, outline: 1.4 });
}

/** Frost decal: rime spikes on the floor, a pale patch and a haze on the wall. Origin = floor point. */
function drawVentRime(pen: Pen): void {
  pen.ellipse(0, -16, 42, 24, soft(FROST.light, 0.14));
  pen.ellipse(0, -1, 46, 5, soft(FROST.light, 0.6));
  const spikes: [number, number, number][] = [[-40, 7, 9], [-31, 5, 6], [-18, 6, 8], [18, 6, 9], [30, 6, 12], [40, 5, 6]];
  for (const [x, w, h] of spikes) pen.triangle(x - w / 2, -1, x, -1 - h, x + w / 2, -1, soft(FROST.light, 0.8));
  for (const [x, y] of [[-34, -18], [-12, -26], [22, -22], [37, -12]] as const) pen.dot(x, y, 1.4, FROST.light, 0.85);
}

/** Melted ice slumped over the rim, drips hanging off it. Origin = mouth centre (rim top). */
function drawVentSlump(pen: Pen): void {
  const [a, b, c] = HZ_GEO.vent.drips;
  pen.capsule(a, 6, 6, 14, { fill: FROST.main });
  pen.capsule(b, 5, 5, 10, { fill: FROST.main });
  pen.capsule(c, 7, 6, 16, { fill: FROST.main });
  pen.ellipse(0, -1, 28, 7.5, { fill: FROST.main });
  pen.ellipse(-8, -4, 10, 2.4, { fill: FROST.light, outline: 0 });
}

/** Meltwater puddle on the floor. Origin = floor point. */
function drawVentPuddle(pen: Pen): void {
  pen.ellipse(0, 0, 44, 4.5, { fill: FROST.main, outline: 2 });
  pen.ellipse(-12, -1, 14, 1.5, { fill: FROST.light, outline: 0 });
  pen.ellipse(24, 0.5, 6, 1.2, { fill: FROST.light, outline: 0 });
}

/** Meltwater drop: teardrop pointing up. Origin = centre of its round bottom. */
function drawVentDrip(pen: Pen): void {
  const pts: Pts = [...arcPts(0, 0, 3, 3, -0.4, Math.PI + 0.4, 10), 0, -7];
  pen.poly(pts, { fill: FROST.main, outline: SMALL_OUTLINE });
}

export const packAParts: readonly PartDef[] = [
  { key: 'hz.grate.pit', draw: drawGratePit },
  { key: 'hz.grate.glow', draw: drawGrateGlow, boil: false, pad: 2 },
  { key: 'hz.grate.flames', draw: drawGrateFlames },
  { key: 'hz.grate.coals', draw: drawGrateCoals },
  { key: 'hz.grate.ash', draw: drawGrateAsh },
  { key: 'hz.grate.cage', draw: drawGrateCage },
  { key: 'hz.grate.spark', draw: drawGrateSpark },
  { key: 'hz.smoke', draw: drawSmoke },
  { key: 'hz.axe.mount', draw: drawAxeMount },
  { key: 'hz.axe.arm', draw: drawAxeArm },
  { key: 'hz.axe.ice', draw: drawAxeIce },
  { key: 'hz.axe.icicles', draw: drawAxeIcicles },
  { key: 'hz.axe.shard', draw: drawAxeShard },
  { key: 'hz.axe.gouge', draw: drawAxeGouge, boil: false },
  { key: 'hz.vent.pipe', draw: drawVentPipe },
  { key: 'hz.vent.crystals', draw: drawVentCrystals },
  { key: 'hz.vent.floorIce', draw: drawVentFloorIce },
  { key: 'hz.vent.blast', draw: drawVentBlast, boil: false, pad: 2 },
  { key: 'hz.vent.flake', draw: drawVentFlake },
  { key: 'hz.vent.rime', draw: drawVentRime, boil: false },
  { key: 'hz.vent.slump', draw: drawVentSlump },
  { key: 'hz.vent.puddle', draw: drawVentPuddle },
  { key: 'hz.vent.drip', draw: drawVentDrip },
];
