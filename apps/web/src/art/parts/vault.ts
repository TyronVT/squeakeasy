'use client';
import { FillGradient } from 'pixi.js';
import type { PartDef } from '../ArtKit';
import { coinParts } from '../Coin';
import type { Pen } from '../pen';
import { arcPts, type Pts } from '../shapes';
import { C } from '../tokens';

/** Vault geometry at UNIT 64. Origin = floor centre under the door (SPEC §7.4). */
export const VAULT = {
  /** Door radius. */
  doorR: 44,
  /** Door / chamber centre, above the floor. */
  doorY: -52,
  /** Chamber hollow radius (a dark lip shows around the closed door). */
  holeR: 47,
  /** Outer radius of the stone arch. */
  frameR: 58,
  /** Chamber floor line (loot pile and dust sit here). */
  floorY: -20,
  /** Door hinge, on the door's left edge. */
  hingeX: -44,
  /** Seal ring radius and tumbler orbit. */
  sealR: 22,
  tumblerOrbit: 9,
  /** Cobweb hub, in vault coordinates (inside the top-right of the chamber). */
  webX: 17,
  webY: -73,
} as const;

/** Tumbler positions around the seal centre (top, lower-right, lower-left). */
export const TUMBLER_ANGLES = [-Math.PI / 2, Math.PI / 6, (Math.PI * 5) / 6] as const;

const TAU = Math.PI * 2;

/** Annular segment between radii ri..ro and angles a0..a1, centred on (cx, cy). */
function ringSeg(cx: number, cy: number, ri: number, ro: number, a0: number, a1: number, n = 4): Pts {
  return [...arcPts(cx, cy, ro, ro, a0, a1, n), ...arcPts(cx, cy, ri, ri, a1, a0, n)];
}

/** Stone arch, dark hollow and floor; the sill the door sits on. */
function drawChamber(pen: Pen): void {
  const { doorY: cy, holeR, frameR } = VAULT;
  // Mortar behind the stones.
  pen.circle(0, cy, frameR, { fill: C.laneWall, outline: 3 });
  // Voussoir stones; the middle one (top) is a taller keystone.
  const n = 13;
  const a0 = Math.PI * 0.68;
  const a1 = Math.PI * 2.32;
  const step = (a1 - a0) / n;
  for (let i = 0; i < n; i++) {
    const a = a0 + step * (i + 0.5);
    const half = step / 2 - 0.035;
    const key = i === (n - 1) / 2;
    const ro = key ? frameR + 6 : frameR - 1;
    const half2 = key ? half + 0.04 : half;
    pen.poly(ringSeg(0, cy, holeR + 1, ro, a - half2, a + half2), { fill: C.pebble, outline: 2.5 });
    // Chip of shade on each stone's lower edge.
    pen.line(arcPts(0, cy, holeR + 4, holeR + 4, a - half2 * 0.6, a + half2 * 0.6, 3), {
      width: 2,
      color: C.soil1,
      alpha: 0.55,
    });
  }
  // Hollow: dark rim, slightly lighter back wall for depth.
  pen.circle(0, cy, holeR, { fill: C.bedrock, outline: 3 });
  pen.circle(0, cy + 5, holeR - 9, { fill: C.soil3, outline: 0 });
  // Floor: a chord segment across the bottom of the hollow.
  const af = Math.asin((VAULT.floorY - cy) / (holeR - 1.5));
  pen.poly(arcPts(0, cy, holeR - 1.5, holeR - 1.5, af, Math.PI - af, 16), { fill: C.soil2, outline: 2.5 });
  // Sill the door rests on.
  pen.roundRect(-64, -11, 128, 11, 4, { fill: C.pebble, outline: 3 });
  pen.line([-56, -3, -30, -3], { width: 2, color: C.soil1, alpha: 0.5 });
  pen.line([22, -3, 52, -3], { width: 2, color: C.soil1, alpha: 0.5 });
}

/** Round gold door, origin at the hinge (its left edge), so scaleX squashes toward the hinge. */
function drawDoor(pen: Pen): void {
  const R = VAULT.doorR;
  const cx = R;
  const gold = new FillGradient({
    type: 'linear',
    start: { x: 0.2, y: 0.05 },
    end: { x: 0.85, y: 1 },
    colorStops: [
      { offset: 0, color: C.vaultGold },
      { offset: 0.55, color: C.vaultGold },
      { offset: 1, color: C.vaultDeep },
    ],
  });
  pen.circle(cx, 0, R, { fill: gold, outline: 3.5 });
  // Rim highlight (top-left) and a deep band on the opposite side.
  pen.line(arcPts(cx, 0, R - 5, R - 5, Math.PI * 1.02, Math.PI * 1.58), { width: 4.5, color: C.vaultLight });
  pen.line(arcPts(cx, 0, R - 4.5, R - 4.5, Math.PI * 0.05, Math.PI * 0.5), { width: 3, color: C.vaultDeep });
  // Inner face ring.
  pen.circle(cx, 0, 33, { outline: 2.5, outlineColor: C.vaultDeep });
  pen.line(arcPts(cx, 0, 30.5, 30.5, Math.PI * 1.12, Math.PI * 1.42), { width: 2.5, color: C.vaultLight });
  // Four locking spokes from the seal to the inner ring.
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const p = [cx + c * 21, s * 21, cx + c * 31, s * 31];
    pen.line(p, { width: 8, color: C.outline });
    pen.line(p, { width: 4, color: C.vaultDeep });
    pen.dot(cx + c * 31, s * 31, 3.6, C.outline);
    pen.dot(cx + c * 31, s * 31, 2.2, C.vaultLight);
  }
  // Rivets around the rim.
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + Math.PI / 12;
    const x = cx + Math.cos(a) * (R - 6.5);
    const y = Math.sin(a) * (R - 6.5);
    pen.dot(x, y, 2.6, C.vaultDeep);
    pen.dot(x - 0.8, y - 0.8, 1, C.vaultLight);
  }
}

/** Hinge barrel with two bolts, origin at its centre. */
function drawHinge(pen: Pen): void {
  pen.capsule(0, 0, 11, 20, { fill: C.vaultDeep, outline: 2.5 });
  pen.line([-2.5, -6, -2.5, 6], { width: 1.6, color: C.vaultLight, alpha: 0.9 });
  pen.dot(1, -4.5, 1.8, C.outline);
  pen.dot(1, 4.5, 1.8, C.outline);
}

/** Cipher seal ring with glyph ticks, origin at its centre. */
function drawSealRing(pen: Pen): void {
  const R = VAULT.sealR;
  pen.circle(0, 0, R, { fill: C.cipher, outline: 3 });
  pen.circle(0, 0, 15, { fill: C.bedrock, outline: 2.5 });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU - Math.PI / 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    if (i % 4 === 0) {
      // Long index tick.
      pen.line([c * 15.5, s * 15.5, c * 20.5, s * 20.5], { width: 2, color: C.outline, rigid: true });
    } else if (i % 2 === 0) {
      // Little "glyph": short bar plus a dot.
      pen.line([c * 16.5, s * 16.5, c * 18.5, s * 18.5], { width: 1.6, color: C.outline, rigid: true });
      pen.dot(c * 20, s * 20, 0.9, C.outline);
    } else {
      pen.dot(c * 18.5, s * 18.5, 1.1, C.outline);
    }
  }
  pen.line(arcPts(0, 0, 19, 19, Math.PI * 1.08, Math.PI * 1.36), { width: 1.8, color: C.fog, alpha: 0.9 });
}

/** One tumbler dial; the notch points up at rotation 0. */
function drawTumbler(pen: Pen): void {
  // Pale dial with a dark pointer, so it reads against the dark seal plate.
  pen.circle(0, 0, 5.8, { fill: C.fog, outline: 2 });
  pen.triangle(-2.2, 0.4, 2.2, 0.4, 0, -5, { fill: C.outline, outline: 0, rigid: true });
  pen.dot(0, 0.4, 2.2, C.outline);
  pen.dot(0, 0.4, 1, C.cipher);
}

/** Gold coin pile, origin at its bottom centre (sits on the chamber floor). */
function drawLoot(pen: Pen): void {
  const w = 34;
  const h = 25;
  // Mound.
  pen.poly(arcPts(0, 0, w, h, Math.PI, TAU, 20), { fill: C.vaultDeep, outline: 3 });
  // Flat coins scattered over the mound, back rows first.
  const rows: [number, number[]][] = [
    [-23, [-5, 6]],
    [-18, [-14, -2, 10, 19]],
    [-12, [-22, -10, 2, 14, 24]],
    [-6, [-27, -16, -4, 8, 20, 29]],
    [-1, [-31, -20, -9, 3, 15, 26]],
  ];
  for (const [y, xs] of rows) {
    for (const x of xs) {
      pen.ellipse(x, y, 6.5, 3.2, { fill: C.vaultGold, outline: 1.8 });
      pen.line([x - 3, y - 1, x + 1, y - 1.6], { width: 1.4, color: C.vaultLight, rigid: true });
    }
  }
  // A few coins standing on edge, face-on.
  const upright: [number, number, number][] = [
    [-15, -22, 6.5],
    [14, -22, 6],
    [-24, -9, 5.5],
    [25, -10, 5.5],
    [0, -30, 7],
  ];
  for (const [x, y, r] of upright) {
    pen.circle(x, y, r, { fill: C.vaultGold, outline: 2 });
    pen.circle(x, y, r - 2.6, { outline: 1.3, outlineColor: C.vaultDeep });
    pen.dot(x - r * 0.35, y - r * 0.4, 1.1, C.vaultLight);
  }
  // Sparkles.
  const spark = (x: number, y: number, s: number) => {
    pen.line([x - s, y, x + s, y], { width: 1.6, color: C.vaultLight, rigid: true });
    pen.line([x, y - s, x, y + s], { width: 1.6, color: C.vaultLight, rigid: true });
  };
  spark(-24, -23, 3.5);
  spark(23, -19, 3);
  spark(9, -40, 3.5);
}

/** Dust layer on the floor of an empty chamber, origin at its bottom centre. */
function drawDust(pen: Pen): void {
  const top: Pts = [];
  const n = 14;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = -31 + t * 62;
    const bump = 3 + Math.sin(t * Math.PI) * 5 + Math.sin(t * 17) * 1;
    top.push(x, -bump);
  }
  pen.poly([...top, 31, 1, -31, 1], { fill: C.pebble, outline: 2, outlineColor: C.soil3 });
  pen.line(top.slice(2, 28), { width: 2, color: C.fog, alpha: 0.6 });
  // Two little dust drifts against the walls.
  pen.ellipse(-26, -4, 8, 6, { fill: C.pebble, outline: 0 });
  pen.ellipse(26, -3, 7, 5, { fill: C.pebble, outline: 0 });
  const specks: [number, number, number][] = [
    [-20, -13, 1.2],
    [-8, -16, 0.9],
    [6, -14, 1.1],
    [17, -12, 0.9],
  ];
  for (const [x, y, r] of specks) pen.dot(x, y, r, C.fog, 0.7);
}

/** A cobweb strung across the top-right of the chamber; origin at its hub. */
function drawCobweb(pen: Pen): void {
  const { holeR, doorY, webX, webY } = VAULT;
  const r = holeR - 1;
  const deg = [-108, -78, -48, -20, 6];
  const ends = deg.map((d) => {
    const a = (d * Math.PI) / 180;
    return [Math.cos(a) * r - webX, doorY + Math.sin(a) * r - webY] as const;
  });
  const style = { width: 1.3, color: C.fog, alpha: 0.85 };
  for (const [x, y] of ends) pen.line([0, 0, x, y], style);
  for (const t of [0.3, 0.58, 0.84]) {
    const pts: Pts = [];
    for (let i = 0; i < ends.length; i++) {
      const [x, y] = ends[i]!;
      pts.push(x * t, y * t);
      const next = ends[i + 1];
      if (next) {
        // Sag each thread toward the hub between spokes.
        const mx = ((x + next[0]) / 2) * t * 0.86;
        const my = ((y + next[1]) / 2) * t * 0.86;
        pts.push(mx, my);
      }
    }
    pen.line(pts, style);
  }
  pen.dot(0, 0, 1.4, C.fog, 0.9);
}

/** A soft dust mote. */
function drawMote(pen: Pen): void {
  pen.dot(0, 0, 2.2, C.fog, 0.8);
  pen.dot(0, 0, 1.2, C.fog, 1);
}

export const vaultParts: PartDef[] = [
  { key: 'vault.chamber', draw: drawChamber },
  { key: 'vault.door', draw: drawDoor },
  { key: 'vault.hinge', draw: drawHinge },
  { key: 'vault.seal.ring', draw: drawSealRing },
  { key: 'vault.seal.tumbler', draw: drawTumbler },
  { key: 'vault.loot', draw: drawLoot },
  { key: 'vault.dust', draw: drawDust, boil: false },
  { key: 'vault.cobweb', draw: drawCobweb },
  { key: 'vault.mote', draw: drawMote, boil: false },
  ...coinParts,
];
