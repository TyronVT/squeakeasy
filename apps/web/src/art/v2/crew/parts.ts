// Pack C (crew gear and scout mouse) baked parts. Owned by pack C. Keys must start with "gear." or "scout.".
// Runtime-pure: only type imports from Pixi (see art/parts/traps.ts for the pattern).
import type { PartDef } from '@/art/ArtKit';
import type { Pen } from '@/art/pen';
import { arcPts } from '@/art/shapes';
import { C } from '@/art/tokens';
import { ELEMENT_TONE, type CrewWeapon, type Element } from '@/art/v2/contracts';
import { crystalPts, dome, ribbon, starPts, teardrop } from './geom';

/*
 * Crew gear (PIVOT §4 pack C) equips the raider `Mouse` rig (art/Mouse.ts), drawn at UNIT 64.
 * Pivots:
 *   cap.*                     origin = the mouse's neck (like the raider headpieces); the gear
 *                             re-pivots it at CREW_GEO.capPivot so a knock tilts it on the crown
 *   paw / torch / spear /     origin = the grip (the front paw), weapon pointing up (-y)
 *   shield
 *   torch.flame / flare       origin = the flame base (CREW_GEO.fxAt.torch in weapon space)
 *   spear.glint, shield.shine origin = their centre
 * Scout mouse parts (the rest of the scout reuses `mouse.*`):
 *   scout.scarf               origin = the neck
 *   scout.scarfTail           origin = the knot at the back of the neck, trailing toward -x
 *
 * Headpieces stay low and round (pack B's guards have the tall crests): each one changes the
 * head-top a different way so the 32 px silhouettes differ: plain = forward peak, ember = back
 * neck-flap, frost = pompom, iron = wide rim.
 */

/** Rig geometry shared with CrewGear.ts and ScoutMouse.ts (px at UNIT 64, y up is negative). */
export const CREW_GEO = {
  /** The raider's head rest y in body space (`NECK_Y` in art/Mouse.ts): the breathe is head.y - neckY. */
  neckY: -25,
  /** Front paw (weapon grip) in mouse body space at rest. */
  grip: { x: 15, y: -14 },
  /** Cap tilt pivot relative to the neck: the crown. */
  capPivot: { x: 0, y: -27 },
  /** Weapon rest rotation around the grip (+ tips the top forward). */
  restTilt: { torch: 0.9, iceSpear: 0.12, ironShield: 0, none: 0 } satisfies Record<CrewWeapon, number>,
  /** Where the `use` effect sits in weapon space: flame base, spear tip, shield boss, fist. */
  fxAt: {
    torch: { x: 0, y: -27 },
    iceSpear: { x: 0, y: -62 },
    ironShield: { x: 5, y: -4 },
    none: { x: 0, y: -4 },
  } satisfies Record<CrewWeapon, { x: number; y: number }>,
  /** Weapon bob per px of breathe. */
  bob: 0.6,
} as const;

/** Scout mouse rig geometry (before SCOUT_SCALE, at UNIT 64 like the raider). */
export const SCOUT_GEO = {
  neckY: -25,
  /** The head sits a touch forward of the body: nose first. */
  headX: 2,
  earBase: { x: 10, y: -26 },
  tailBase: { x: -11, y: -9 },
  scarfKnot: { x: -9, y: -25 },
  footX: 6,
} as const;

const THIN = 1.5;
const MID = 2;

/** Part keys (namespaced `gear.` / `scout.`). */
export const gearKey = {
  cap: (el: Element) => `gear.cap.${el}`,
  paw: 'gear.paw',
  torch: 'gear.torch',
  flame: 'gear.torch.flame',
  flare: 'gear.torch.flare',
  spear: 'gear.spear',
  glint: 'gear.spear.glint',
  shield: 'gear.shield',
  shine: 'gear.shield.shine',
} as const;

export const scoutKey = {
  scarf: 'scout.scarf',
  scarfTail: 'scout.scarfTail',
} as const;

/** The weapon sprite and its `use` effect sprite per weapon (`none`: just the paw). */
export const WEAPON_PARTS: Readonly<Record<CrewWeapon, { weapon: string | null; fx: string | null }>> = {
  torch: { weapon: gearKey.torch, fx: gearKey.flare },
  iceSpear: { weapon: gearKey.spear, fx: gearKey.glint },
  ironShield: { weapon: gearKey.shield, fx: gearKey.shine },
  none: { weapon: null, fx: null },
};

// ---------------------------------------------------------------- headpieces (origin = neck)

/** Head circle (relative to the neck) is centre (0, -14), r 18: the crown is at y = -32, brows at -19. */
const BRIM_Y = -23;

const capPlain: PartDef = {
  key: gearKey.cap('plain'),
  draw(pen) {
    // Soft cloth crown with a seam and a button, and a stubby peak poking forward.
    pen.poly(dome(-1, BRIM_Y, 19.5, 12.5), { fill: C.laneFloor });
    pen.line(arcPts(-1, BRIM_Y, 9, 12.5, Math.PI * 1.5, Math.PI * 1.9, 6), { width: 1.2, alpha: 0.55 });
    pen.ellipse(16, BRIM_Y - 0.5, 12.5, 3.8, { fill: C.soil2 });
    pen.circle(-1, BRIM_Y - 13, 2.4, { fill: C.soil2, outline: THIN });
  },
};

function capEmber(): PartDef {
  const t = ELEMENT_TONE.ember;
  return {
    key: gearKey.cap('ember'),
    draw(pen) {
      // Neck-flap first (behind the crown), hanging off the back of the head.
      pen.poly(teardrop(-16, BRIM_Y + 1, -28, BRIM_Y + 13, 6), { fill: t.deep });
      pen.poly(dome(0, BRIM_Y, 20, 12), { fill: t.deep });
      pen.capsule(0, BRIM_Y, 42, 5.5, { fill: C.soil3, outline: MID });
      // Ember badge on the front of the crown.
      pen.circle(9, BRIM_Y - 6.5, 3.6, { fill: t.main, outline: THIN });
      pen.dot(9, BRIM_Y - 7.2, 1.5, t.light);
    },
  };
}

function capFrost(): PartDef {
  const t = ELEMENT_TONE.frost;
  return {
    key: gearKey.cap('frost'),
    draw(pen) {
      // Woolly hat: crown, ribbed cuff, round pompom.
      pen.poly(dome(0, BRIM_Y, 19, 14.5), { fill: t.main });
      pen.capsule(0, BRIM_Y, 41, 7, { fill: t.light, outline: MID });
      for (const x of [-12, -6, 0, 6, 12]) pen.line([x, BRIM_Y - 2, x, BRIM_Y + 2], { width: 1, color: t.deep, alpha: 0.8 });
      pen.circle(-3, BRIM_Y - 17, 5.4, { fill: t.light });
    },
  };
}

function capIron(): PartDef {
  const t = ELEMENT_TONE.iron;
  return {
    key: gearKey.cap('iron'),
    draw(pen) {
      // Iron bowl with a wide rim, a round knob and rivets.
      pen.poly(dome(0, BRIM_Y + 1, 20.5, 14), { fill: t.main });
      pen.capsule(0, BRIM_Y + 1, 48, 5.5, { fill: t.deep, outline: MID });
      pen.circle(0, BRIM_Y - 13.5, 2.8, { fill: t.light, outline: THIN });
      for (const x of [-12, -4, 4, 12]) pen.dot(x, BRIM_Y - 3, 1.2, C.outline);
      pen.line(arcPts(0, BRIM_Y + 1, 14, 10, Math.PI * 1.2, Math.PI * 1.42, 6), { width: 2, color: t.light, alpha: 0.9 });
    },
  };
}

// ---------------------------------------------------------------- weapons (origin = grip)

/** The front paw, a small round fist. Drawn over the shaft so it reads as holding it. */
const paw: PartDef = {
  key: gearKey.paw,
  draw(pen) {
    pen.ellipse(0, 0, 4.8, 4.3, { fill: C.mouseFur, outline: MID });
    pen.line([1.5, -2.6, 2.4, 0.2], { width: 1, alpha: 0.6 });
  },
};

function torch(): PartDef {
  return {
    key: gearKey.torch,
    draw(pen) {
      const top = CREW_GEO.fxAt.torch.y;
      pen.roundRect(-2.4, top + 3, 4.8, 9 - (top + 3), 2.4, { fill: C.root });
      // Pitch-soaked rag wrapped round the head.
      pen.roundRect(-4, top - 1, 8, 7, 2.5, { fill: C.soil3, outline: MID });
      pen.line([-3.5, top + 2.5, 3.5, top + 1], { width: 1, color: C.pebble, alpha: 0.7 });
    },
  };
}

function flame(): PartDef {
  const t = ELEMENT_TONE.ember;
  return {
    key: gearKey.flame,
    draw(pen) {
      pen.poly(teardrop(0, -6, 1, -21, 6.5), { fill: t.main });
      pen.poly(teardrop(0, -5, 0.5, -13.5, 3.4), { fill: t.light, outline: 0 });
    },
  };
}

/** Flame flare for the thrust: three tongues fanning out, sits behind the flame. */
function flare(): PartDef {
  const t = ELEMENT_TONE.ember;
  return {
    key: gearKey.flare,
    draw(pen) {
      pen.poly(teardrop(-3, -6, -13, -22, 6), { fill: t.deep });
      pen.poly(teardrop(3, -6, 15, -20, 6), { fill: t.deep });
      pen.poly(teardrop(0, -8, 1, -32, 9), { fill: t.main });
      pen.poly(teardrop(0, -7, 0.5, -21, 5), { fill: t.light, outline: 0 });
    },
  };
}

function spear(): PartDef {
  const t = ELEMENT_TONE.frost;
  return {
    key: gearKey.spear,
    draw(pen) {
      const tip = CREW_GEO.fxAt.iceSpear.y;
      const base = tip + 17;
      pen.roundRect(-1.9, base - 1, 3.8, 13 - base, 1.9, { fill: C.root });
      pen.roundRect(-3, base - 2, 6, 5, 1.5, { fill: C.soil3, outline: MID });
      pen.poly(crystalPts(0, base - 1, 6.5, base - 1 - tip + 2), { fill: t.main });
      pen.line([0, base - 4, 0, tip + 5], { width: 1.4, color: t.light, alpha: 0.95 });
    },
  };
}

function glint(): PartDef {
  const t = ELEMENT_TONE.frost;
  return {
    key: gearKey.glint,
    draw(pen) {
      pen.poly(starPts(4, 9, 2.2), { fill: t.light, outline: THIN });
      pen.dot(0, 0, 1.4, C.eyeWhite);
    },
  };
}

function shield(): PartDef {
  const t = ELEMENT_TONE.iron;
  const { x, y } = CREW_GEO.fxAt.ironShield;
  return {
    key: gearKey.shield,
    draw(pen) {
      // Round buckler: rim, face, boss, rivets, one shine.
      pen.circle(x, y, 13, { fill: t.deep });
      pen.circle(x, y, 10, { fill: t.main, outline: THIN });
      pen.circle(x, y, 3.8, { fill: t.light, outline: THIN });
      for (let i = 0; i < 4; i++) {
        const a = Math.PI / 4 + (i * Math.PI) / 2;
        pen.dot(x + Math.cos(a) * 11.5, y + Math.sin(a) * 11.5, 1.1, C.outline);
      }
      pen.line(arcPts(x, y, 7, 7, Math.PI * 1.1, Math.PI * 1.4, 5), { width: 1.8, color: t.light, alpha: 0.9 });
    },
  };
}

function shine(): PartDef {
  const t = ELEMENT_TONE.iron;
  return {
    key: gearKey.shine,
    draw(pen) {
      pen.poly(starPts(4, 11, 2.6), { fill: t.light, outline: THIN });
      pen.dot(0, 0, 1.6, C.eyeWhite);
      // Two short "clang" ring arcs.
      for (const s of [-1, 1]) {
        const a0 = s < 0 ? Math.PI * 0.8 : -Math.PI * 0.2;
        pen.line(arcPts(0, 0, 15, 15, a0, a0 + Math.PI * 0.4, 6), { width: 2, color: C.outline });
      }
    },
  };
}

// ---------------------------------------------------------------- scout

const SCARF = C.grass;
const SCARF_DARK = C.grassDark;

const scarf: PartDef = {
  key: scoutKey.scarf,
  draw(pen: Pen) {
    pen.capsule(0, 0.5, 27, 7, { fill: SCARF });
    pen.line([-4, -2, -4, 3], { width: 1.2, color: SCARF_DARK });
    pen.line([4, -2, 4, 3], { width: 1.2, color: SCARF_DARK });
    pen.circle(SCOUT_GEO.scarfKnot.x, 1, 3.6, { fill: SCARF_DARK, outline: MID });
  },
};

const scarfTail: PartDef = {
  key: scoutKey.scarfTail,
  draw(pen: Pen) {
    pen.poly(ribbon([0, 0, -6, 1.5, -12, 0, -18, 2], 5.5, 4), { fill: SCARF, outline: MID });
    pen.line([-16, -0.5, -16.5, 4], { width: 1, color: SCARF_DARK });
  },
};

export const packCParts: readonly PartDef[] = [
  capPlain,
  capEmber(),
  capFrost(),
  capIron(),
  paw,
  torch(),
  flame(),
  flare(),
  spear(),
  glint(),
  shield(),
  shine(),
  scarf,
  scarfTail,
];
