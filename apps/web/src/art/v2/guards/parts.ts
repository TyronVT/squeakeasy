// Pack B (guard mice) baked parts. Owned by pack B. Keys must start with "guard.".
// Runtime-pure: only type imports from Pixi (see art/parts/traps.ts for the pattern).
import type { PartDef } from '@/art/ArtKit';
import type { Pen } from '@/art/pen';
import { arcPts } from '@/art/shapes';
import { C } from '@/art/tokens';
import { ELEMENT_TONE, type HazardElement } from '@/art/v2/contracts';
import { dome, ribbon, spikePts, spline, starPts, teardrop } from './geom';

/*
 * Guard mice (PIVOT §4 pack B), drawn at UNIT 64 like the raider. A guard reuses the raider's
 * faces (`mouse.face.*`) and eye construction, but every other part is its own: a wider body
 * with an element tabard and belt, boots, stern brows, an element helmet with a tall crest, and
 * an upright weapon. Pivots:
 *   body / vest / foot        origin = ground point under the feet
 *   head / brow / helm / crest origin = neck; head circle centre at (0, HEAD_CY) like the raider
 *   ear                       origin = ear base (a right ear; the left one is mirrored)
 *   tail                      origin = tail base, curling toward -x
 *   weapon / paw              origin = the grip (the paw), weapon pointing up (-y)
 *   glow / flash / wisp       origin = their centre
 */

export const GUARD_ELEMENTS = ['ember', 'iron', 'frost'] as const satisfies readonly HazardElement[];

/** Rig geometry shared with Guard.ts (px at UNIT 64, y up is negative). */
export const GUARD_GEO = {
  /** Neck pivot above the feet (raider: -25; the guard stands a touch taller). */
  neckY: -27,
  /** Head circle relative to the neck: same as the raider, so `mouse.face.*` fits. */
  headCy: -14,
  headR: 18,
  /** Ear base relative to the neck. */
  earBase: { x: 10, y: -26 },
  tailBase: { x: -13, y: -9 },
  /** Wider stance than the raider (6.5). */
  footX: 9,
  /** Weapon grip (the front paw) in body space at rest. */
  grip: { x: 23, y: -15 },
  /** Helmet tilt pivot relative to the neck: the brim line. */
  helmPivot: { x: 0, y: -25 },
  /** Where the crest's element sits relative to the neck (fizzle wisps start here). */
  crest: { x: 0, y: -50 },
  /** "!" bubble tail tip in the unmirrored fx layer (x is multiplied by -facing: behind the head). */
  bubble: { x: 30, y: -64 },
  /** Weapon head in weapon space: where the strike glow and flash sit. */
  weaponHead: {
    ember: { x: 0, y: -51 },
    iron: { x: 7, y: -42 },
    frost: { x: 0, y: -60 },
  },
} as const;

const THIN = 1.5;
const MID = 2;

// ---------------------------------------------------------------- body

const body: PartDef = {
  key: 'guard.body',
  draw(pen) {
    // Wider and a bit taller than the raider's 26 x 24 capsule: a sturdier stance.
    pen.capsule(0, -17, 30, 28, { fill: C.mouseFur });
    pen.ellipse(1.5, -14, 8, 7, { fill: C.mouseFurShade, outline: 0 });
  },
};

/** Element tabard with an emblem disc, and a belt with an element buckle (origin = feet). */
function vest(el: HazardElement): PartDef {
  const t = ELEMENT_TONE[el];
  return {
    key: `guard.vest.${el}`,
    draw(pen) {
      pen.roundRect(-10.5, -30, 21, 21, 6, { fill: t.deep, outline: MID });
      pen.circle(0, -22.5, 3.4, { fill: t.light, outline: THIN });
      pen.capsule(0, -10, 27, 5, { fill: C.soil3, outline: MID });
      pen.roundRect(-3, -12.5, 6, 5, 1.5, { fill: t.light, outline: THIN });
    },
  };
}

const head: PartDef = {
  key: 'guard.head',
  draw(pen) {
    pen.circle(0, GUARD_GEO.headCy, GUARD_GEO.headR, { fill: C.mouseFur });
  },
};

const ear: PartDef = {
  key: 'guard.ear',
  draw(pen) {
    pen.ellipse(4, -7.5, 8.5, 9.5, { fill: C.mouseFur });
    pen.ellipse(4.3, -7, 5, 6, { fill: C.mouseEar, outline: 0 });
  },
};

/** Boots instead of bare pink feet. */
const foot: PartDef = {
  key: 'guard.foot',
  draw(pen) {
    pen.ellipse(1.8, -3.6, 6.6, 3.8, { fill: C.soil3, outline: MID });
    pen.line([-2.5, -5.2, 2.5, -6.2], { width: 1.2, color: C.pebble, alpha: 0.8 });
  },
};

const tail: PartDef = {
  key: 'guard.tail',
  draw(pen) {
    const path = spline([0, 0, -7, -0.5, -13, -5, -14.5, -12, -11, -17, -7.5, -15], 6);
    pen.poly(ribbon(path, 3.6, 1.7), { fill: C.mouseEar, outline: MID });
  },
};

/** Stern brows over the shared face (inner ends low): a guard, not a raider. Origin = neck. */
const brow: PartDef = {
  key: 'guard.brow',
  draw(pen) {
    pen.line([-11, -21, -3.5, -17.6], { width: 2.4 });
    pen.line([11, -21, 3.5, -17.6], { width: 2.4 });
  },
};

/** Front paw with a stubby arm reaching back to the shoulder. Origin = grip. */
const paw: PartDef = {
  key: 'guard.paw',
  draw(pen) {
    pen.poly(ribbon(spline([-12, -6, -6, -3.6, -1, -0.5], 3), 7, 6), { fill: C.mouseFur, outline: MID });
    pen.ellipse(0.5, 0, 4.6, 4.2, { fill: C.mouseFur, outline: MID });
  },
};

// ---------------------------------------------------------------- helmets (origin = neck)
// Each helmet is a base (`guard.helm.<el>`) plus a crest that carries the element
// (`guard.crest.<el>`), and a spent crest (`guard.crest.<el>.out`) once it fizzles.

const BRIM_Y = GUARD_GEO.helmPivot.y;

/** Shine stroke on a dome. */
function shine(pen: Pen, cy: number, rx: number, ry: number, color: number): void {
  pen.line(arcPts(0, cy, rx, ry, Math.PI * 1.2, Math.PI * 1.42, 6), { width: 2, color, alpha: 0.75 });
}

const HELM: Record<HazardElement, (pen: Pen) => void> = {
  /** Ember: a round cap with a socket on top holding the flame crest. */
  ember(pen) {
    const t = ELEMENT_TONE.ember;
    pen.roundRect(-4.5, -44, 9, 7, 2.5, { fill: C.soil3 });
    pen.poly(dome(0, BRIM_Y, 19, 14), { fill: t.deep });
    pen.capsule(0, BRIM_Y, 44, 6, { fill: C.soil3 });
    shine(pen, BRIM_Y, 13, 9, t.main);
  },
  /** Iron: a riveted kettle helm with a wide brim and a boss for the spike. */
  iron(pen) {
    const t = ELEMENT_TONE.iron;
    pen.poly(dome(0, BRIM_Y, 16, 17), { fill: t.main });
    pen.capsule(0, BRIM_Y - 4, 31, 4.5, { fill: t.deep, outline: THIN });
    for (const x of [-11, -5.5, 0, 5.5, 11]) pen.dot(x, BRIM_Y - 4, 1.1, C.outline);
    pen.capsule(0, BRIM_Y, 58, 7, { fill: t.main });
    pen.circle(0, BRIM_Y - 17, 4, { fill: t.deep });
    shine(pen, BRIM_Y - 1, 11, 12, t.light);
  },
  /** Frost: a circlet across the brow with a gem; the icicles rise from it. */
  frost(pen) {
    const t = ELEMENT_TONE.frost;
    pen.poly(ribbon(spline([-19, -24, -10, -29, 0, -30.5, 10, -29, 19, -24], 4), 6, 6), { fill: t.deep, outline: MID });
    pen.ellipse(0, -30.5, 3.2, 3.8, { fill: t.light, outline: THIN });
  },
};

/** Icicles of the frost crown: base x, base y, half-width, height, lean. Centre last so it overlaps. */
export const ICICLES: readonly (readonly [number, number, number, number, number])[] = [
  [-16, -25.5, 3.8, 17, -6],
  [16, -25.5, 3.8, 17, 6],
  [-8, -29.5, 4, 22, -3],
  [8, -29.5, 4, 22, 3],
  [0, -31, 4.2, 26, 0],
];

const CREST: Record<HazardElement, (pen: Pen) => void> = {
  /** A three-tongued flame plume. */
  ember(pen) {
    const t = ELEMENT_TONE.ember;
    pen.poly(
      [-7, -40, -11, -46, -10, -52, -14, -59, -5, -55, -3, -61, 1, -67, 4, -59, 6, -55, 11, -60, 10, -51, 8, -45, 7, -40],
      { fill: t.main },
    );
    pen.poly([-4, -41, -6, -47, -4, -52, -1, -59, 2, -53, 4, -48, 4, -41], { fill: t.light, outline: 0 });
  },
  /** A tall spike on the boss. */
  iron(pen) {
    const t = ELEMENT_TONE.iron;
    pen.poly(spikePts(0, BRIM_Y - 18, 3.6, 23), { fill: t.main });
    pen.line([-1, BRIM_Y - 21, -0.4, BRIM_Y - 34], { width: 1.4, color: t.light, rigid: true });
  },
  /** A fan of icicles: tall centre, shorter sides. */
  frost(pen) {
    const t = ELEMENT_TONE.frost;
    for (const [x, y, hw, h, lean] of ICICLES) {
      pen.poly(spikePts(x, y, hw, h, lean), { fill: t.main });
      pen.line([x - hw * 0.3, y - 2, x + lean * 0.6 - hw * 0.15, y - h * 0.6], { width: 1.3, color: t.light, rigid: true });
    }
  },
};

const CREST_OUT: Record<HazardElement, (pen: Pen) => void> = {
  /** A charred stub with one last curl of smoke. */
  ember(pen) {
    const t = ELEMENT_TONE.ember;
    pen.line([0, -44, -2.5, -48, 0.5, -52, -1.5, -56], { width: 2, color: C.pebble, alpha: 0.85 });
    pen.ellipse(0, -42, 6, 3.6, { fill: C.soil3 });
    pen.dot(-2, -42.5, 1.1, t.deep);
    pen.dot(2.2, -41.5, 0.9, t.deep);
  },
  /** The spike bent over and dulled. */
  iron(pen) {
    const t = ELEMENT_TONE.iron;
    const y = BRIM_Y - 18;
    pen.poly([-3.6, y, 3.6, y, 2.6, y - 7, -6, y - 14.5, -10, y - 13, -1.6, y - 6], { fill: t.deep });
  },
  /** Melted nubs and a drip. */
  frost(pen) {
    const t = ELEMENT_TONE.frost;
    for (const [x, y, hw, h, lean] of ICICLES) pen.poly(spikePts(x, y, hw * 0.9, Math.min(5, h * 0.3), lean * 0.3), { fill: t.main });
    pen.poly(teardrop(4, -21.5, 4.2, -26, 1.6), { fill: t.light, outline: THIN });
  },
};

// ---------------------------------------------------------------- weapons (origin = grip, pointing up)

const WEAPON: Record<HazardElement, (pen: Pen) => void> = {
  /** Ember: a long-handled club studded with live coals. */
  ember(pen) {
    const t = ELEMENT_TONE.ember;
    pen.roundRect(-2.3, -40, 4.6, 52, 2.3, { fill: C.root, outline: MID });
    pen.ellipse(0, -51, 7.5, 12.5, { fill: C.soil2 });
    pen.capsule(0, -39.5, 16, 4.5, { fill: ELEMENT_TONE.iron.main, outline: MID });
    for (const [x, y, r] of [[-3, -54, 2.4], [3.2, -48, 2.4], [1, -59.5, 2]] as const) {
      pen.circle(x, y, r, { fill: t.main, outline: THIN });
      pen.dot(x - r * 0.3, y - r * 0.3, r * 0.4, t.light);
    }
  },
  /** Iron: a halberd with a crescent blade, a back hook and a spear tip. */
  iron(pen) {
    const t = ELEMENT_TONE.iron;
    pen.roundRect(-2, -50, 4, 64, 2, { fill: C.root, outline: MID });
    pen.triangle(-1.5, -44, -10, -40.5, -1.5, -37, { fill: t.deep });
    pen.poly([1.5, -48, 8, -52.5, 14.5, -50, 17, -41, 14.5, -32, 8, -29, 1.5, -33.5], { fill: t.main });
    pen.line([15.6, -47, 16.4, -41, 15.2, -35], { width: 1.6, color: t.light, rigid: true });
    pen.dot(5, -44, 1.1, C.outline);
    pen.dot(5, -37.5, 1.1, C.outline);
    pen.poly(spikePts(0, -50, 3.6, 16), { fill: t.light });
  },
  /** Frost: a pike with a long icicle point. */
  frost(pen) {
    const t = ELEMENT_TONE.frost;
    pen.roundRect(-2, -46, 4, 60, 2, { fill: C.root, outline: MID });
    pen.poly(spikePts(0, -47, 4.6, 28), { fill: t.main });
    pen.line([-1.2, -50, -0.4, -66], { width: 1.4, color: t.light, rigid: true });
    pen.capsule(0, -46, 13, 4.5, { fill: t.deep, outline: MID });
  },
};

/** Soft glow on the weapon head while striking (flat, low alpha, no outline). */
function glow(el: HazardElement): PartDef {
  const t = ELEMENT_TONE[el];
  return {
    key: `guard.glow.${el}`,
    boil: false,
    draw(pen) {
      pen.circle(0, 0, 11, { fill: { color: t.light, alpha: 0.45 }, outline: 0, rigid: true });
      pen.circle(0, 0, 6, { fill: { color: t.light, alpha: 0.55 }, outline: 0, rigid: true });
    },
  };
}

/** Element flash at the strike's impact. */
const FLASH: Record<HazardElement, (pen: Pen) => void> = {
  ember(pen) {
    const t = ELEMENT_TONE.ember;
    pen.poly(starPts(7, 17, 8), { fill: t.main });
    pen.poly(starPts(7, 9.5, 4.8, 0, 0, Math.PI / 7), { fill: t.light, outline: THIN });
  },
  iron(pen) {
    const t = ELEMENT_TONE.iron;
    pen.poly(starPts(8, 16, 4.5), { fill: t.light });
    pen.circle(0, 0, 4, { fill: C.eyeWhite, outline: THIN });
  },
  frost(pen) {
    const t = ELEMENT_TONE.frost;
    pen.poly(starPts(6, 16, 5), { fill: t.light });
    pen.poly(starPts(6, 8, 3, 0, 0, Math.PI / 6), { fill: t.main, outline: THIN });
  },
};

/** What fizzles out of the helmet when the guard is beaten: smoke, a dull flake, a drip. */
const WISP: Record<HazardElement, (pen: Pen) => void> = {
  ember(pen) {
    pen.ellipse(0, 0, 5, 4, { fill: C.pebble, outline: THIN });
  },
  iron(pen) {
    pen.poly(starPts(4, 4.5, 1.8), { fill: ELEMENT_TONE.iron.deep, outline: THIN });
  },
  frost(pen) {
    pen.poly(teardrop(0, 2, 0.4, -5, 3), { fill: ELEMENT_TONE.frost.light, outline: THIN });
  },
};

// ---------------------------------------------------------------- keys + export

export const guardKey = {
  vest: (el: HazardElement) => `guard.vest.${el}`,
  helm: (el: HazardElement) => `guard.helm.${el}`,
  crest: (el: HazardElement) => `guard.crest.${el}`,
  crestOut: (el: HazardElement) => `guard.crest.${el}.out`,
  weapon: (el: HazardElement) => `guard.weapon.${el}`,
  glow: (el: HazardElement) => `guard.glow.${el}`,
  flash: (el: HazardElement) => `guard.flash.${el}`,
  wisp: (el: HazardElement) => `guard.wisp.${el}`,
} as const;

function perElement(el: HazardElement): PartDef[] {
  return [
    vest(el),
    { key: guardKey.helm(el), draw: HELM[el] },
    { key: guardKey.crest(el), draw: CREST[el] },
    { key: guardKey.crestOut(el), draw: CREST_OUT[el] },
    { key: guardKey.weapon(el), draw: WEAPON[el] },
    glow(el),
    { key: guardKey.flash(el), draw: FLASH[el] },
    { key: guardKey.wisp(el), draw: WISP[el] },
  ];
}

export const packBParts: readonly PartDef[] = [body, head, ear, foot, tail, brow, paw, ...GUARD_ELEMENTS.flatMap(perElement)];
