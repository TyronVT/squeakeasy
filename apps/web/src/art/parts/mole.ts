import type { PartDef } from '../ArtKit';
import type { Pen } from '../pen';
import { arcPts, capsulePts, circlePts, type Pts } from '../shapes';
import { C } from '../tokens';

/**
 * Mole bouncer geometry (SPEC §7.4), px at UNIT 64. Mole origin = ground point.
 * The rig in `Mole.ts` places the parts with these numbers.
 */
export const MOLE = {
  /** Burrow opening on top of the mound. */
  hole: { y: -20, rx: 30, ry: 7 },
  mound: { rx: 50, ry: 27 },
  /** Body container origin (bottom-centre of the torso) when fully up, in Mole space. */
  bodyY: -14,
  /** Body-local attachment points. */
  face: { x: 0, y: -36 },
  goggles: { x: 0, y: -57 },
  shoulder: { x: 21, y: -24 },
  /** Arm rotations (rad). */
  arm: { rest: 0.35, tuck: -0.3, wind: -0.42, swing: 1.95, smug: 0.2 },
  /** Lift offset that puts every part below ground (clipped). */
  hiddenY: 116,
  /** The clip lets a swung pan dip this far below the ground line. */
  clipBelow: 8,
} as const;

/** Rotated capsule from (x1, y1) to (x2, y2), w thick: arms, handles. */
function limbPts(x1: number, y1: number, x2: number, y2: number, w: number): Pts {
  const len = Math.hypot(x2 - x1, y2 - y1);
  const a = Math.atan2(y2 - y1, x2 - x1);
  const cos = Math.cos(a), sin = Math.sin(a);
  const base = capsulePts(len / 2, 0, len + w, w);
  const out: Pts = [];
  for (let i = 0; i < base.length; i += 2) {
    const x = base[i]! - w / 2, y = base[i + 1]!;
    out.push(x1 + x * cos - y * sin, y1 + x * sin + y * cos);
  }
  return out;
}

/** Gumdrop body: round dome on top, slightly wider round bottom. Origin bottom-centre. */
function torsoPts(): Pts {
  const r = 27, cy = -39;
  return [
    ...arcPts(0, cy, r, r, Math.PI, Math.PI * 2, 28), // dome, left → right over the top
    ...arcPts(0, -9, 29, 9, 0, Math.PI, 14), // bottom bowl, right → left
  ];
}

/** Dome mound outline from angle t0 to t1 (0 = right foot, π = left foot). */
function domePts(t0: number, t1: number, n: number): Pts {
  const { rx, ry } = MOLE.mound;
  const pts: Pts = [];
  for (let i = 0; i <= n; i++) {
    const t = t0 + ((t1 - t0) * i) / n;
    // Slightly flattened crest (superellipse-ish) so it reads as a pile, not a ball.
    const s = Math.sin(t);
    pts.push(Math.cos(t) * rx, -Math.sign(s) * Math.pow(Math.abs(s), 0.8) * ry);
  }
  return pts;
}

/** Same eye construction everywhere: white oval, pupil, one highlight (SPEC §7.3). */
function eye(pen: Pen, x: number, y: number, rx: number, ry: number, pr: number, dx = 0, dy = 0): void {
  pen.ellipse(x, y, rx, ry, { fill: C.eyeWhite, outline: 1.6 });
  pen.dot(x + dx, y + dy + 0.4, pr, C.pupil);
  pen.dot(x + dx + pr * 0.4, y + dy - pr * 0.35, Math.max(0.7, pr * 0.42), C.eyeWhite);
}

/** Muzzle, snout and teeth shared by every face. Face origin = face centre. */
function snout(pen: Pen): void {
  pen.ellipse(0, 7, 15, 11, { fill: { color: C.eyeWhite, alpha: 0.14 }, outline: 0 });
  pen.ellipse(0, 3, 12.5, 8.5, { fill: C.moleSnout, outline: 2.4 });
  pen.ellipse(-3.8, 3.5, 1.7, 2.2, { fill: C.outline, outline: 0, rigid: true });
  pen.ellipse(3.8, 3.5, 1.7, 2.2, { fill: C.outline, outline: 0, rigid: true });
  pen.ellipse(-5, -1.5, 3.2, 1.6, { fill: { color: C.eyeWhite, alpha: 0.7 }, outline: 0, rigid: true });
}

function whiskers(pen: Pen): void {
  for (const s of [-1, 1]) {
    pen.line([s * 12, 2, s * 19, 0], { width: 1, alpha: 0.7 });
    pen.line([s * 12, 5, s * 19, 6], { width: 1, alpha: 0.7 });
  }
}

function teeth(pen: Pen, y: number): void {
  pen.roundRect(-3.4, y, 3.2, 3.6, 0.8, { fill: C.eyeWhite, outline: 1.2 });
  pen.roundRect(0.2, y, 3.2, 3.6, 0.8, { fill: C.eyeWhite, outline: 1.2 });
}

const faceNormal: PartDef = {
  key: 'mole.face.normal',
  draw(pen) {
    eye(pen, -10, -10, 3.8, 4.4, 2.4);
    eye(pen, 10, -10, 3.8, 4.4, 2.4);
    snout(pen);
    whiskers(pen);
    teeth(pen, 11.5);
    pen.line(arcPts(0, 9, 6, 3.5, 0.25, Math.PI - 0.25, 8), { width: 1.6 });
  },
};

const faceSmug: PartDef = {
  key: 'mole.face.smug',
  draw(pen) {
    for (const s of [-1, 1]) {
      const x = s * 10, y = -10;
      eye(pen, x, y, 3.8, 4.4, 2.4, s * 0.6, 1);
      // Heavy lid over the top half, flat lower edge: half-lidded.
      pen.poly([...arcPts(x, y, 4.4, 5, Math.PI, Math.PI * 2, 10), x + 4.4, y - 0.4, x - 4.4, y - 0.4], {
        fill: C.moleFur,
        outline: 0,
      });
      pen.line([x - 4.2, y - 0.6, x + 4.2, y - 0.6], { width: 1.8 });
      // Raised brow on one side.
      pen.line(s < 0 ? [x - 4, y - 6, x + 3, y - 7] : [x - 3, y - 8.5, x + 4, y - 7], { width: 1.8 });
    }
    snout(pen);
    whiskers(pen);
    teeth(pen, 11.2);
    // Smirk: one corner up.
    pen.line([-6, 10.5, -1, 11.6, 4, 11, 7.5, 8.6], { width: 1.6 });
  },
};

const faceSurprised: PartDef = {
  key: 'mole.face.surprised',
  draw(pen) {
    eye(pen, -10, -11, 4.2, 5, 1.8);
    eye(pen, 10, -11, 4.2, 5, 1.8);
    pen.line([-14, -18.5, -7, -19.5], { width: 1.6 });
    pen.line([7, -19.5, 14, -18.5], { width: 1.6 });
    snout(pen);
    whiskers(pen);
    pen.ellipse(0, 14.5, 3.2, 3.6, { fill: C.pupil, outline: 1.4 });
  },
};

export const moleParts: PartDef[] = [
  {
    key: 'mole.torso',
    draw(pen) {
      pen.poly(torsoPts(), { fill: C.moleFur });
      // Soft rim light on the dome.
      pen.line(arcPts(0, -39, 22, 22, Math.PI * 1.12, Math.PI * 1.42, 8), {
        width: 3,
        color: C.eyeWhite,
        alpha: 0.22,
      });
      // Off-hand paw resting on the burrow rim, pink with pale claws.
      pen.ellipse(-19, -8, 7, 5.5, { fill: C.moleSnout, outline: 2.2 });
      for (const dx of [-4, -0.5, 3]) pen.line([-19 + dx, -4.5, -19 + dx - 0.6, -1.5], { width: 1.4 });
    },
  },
  {
    key: 'mole.goggles',
    draw(pen) {
      // Leather strap following the forehead curve.
      const strap = arcPts(0, 26, 21, 26, Math.PI * 1.28, Math.PI * 1.72, 10);
      pen.line(strap, { width: 5.5 });
      pen.line(strap, { width: 3, color: C.root });
      for (const s of [-1, 1]) {
        pen.poly(circlePts(s * 9.5, -1, 7.5, 24), { fill: C.pebble, outline: 2.4 });
        pen.poly(circlePts(s * 9.5, -1, 4.8, 20), { fill: C.fog, outline: 1.6 });
        pen.dot(s * 9.5 - 1.6, -2.8, 1.4, C.eyeWhite);
      }
      pen.roundRect(-2.5, -2.5, 5, 3, 1.5, { fill: C.pebble, outline: 1.6 });
    },
  },
  {
    // Arm + frying pan, origin at the shoulder.
    key: 'mole.arm',
    draw(pen) {
      pen.poly(limbPts(5, -10, 9, -31, 5.5), { fill: C.root, outline: 2.4 });
      pen.poly(circlePts(11, -44, 13.5, 32), { fill: C.trapMetal });
      pen.poly(circlePts(11, -44, 10, 28), { fill: { color: C.outline, alpha: 0.14 }, outline: 0, rigid: true });
      pen.line(arcPts(11, -44, 10.5, 10.5, Math.PI * 1.05, Math.PI * 1.45, 6), {
        width: 2.2,
        color: C.eyeWhite,
        alpha: 0.75,
      });
      pen.poly(limbPts(0, 0, 5, -10, 9.5), { fill: C.moleFur, outline: 2.6 });
      pen.circle(6, -12, 5.2, { fill: C.moleSnout, outline: 2.2 });
      pen.line([2.5, -14.5, 6.5, -15.2], { width: 1.2 });
      pen.line([3, -11.5, 7, -12.1], { width: 1.2 });
    },
  },
  {
    // Rear of the mound with the dark burrow opening; drawn behind the body.
    key: 'mole.moundBack',
    draw(pen) {
      const { rx } = MOLE.mound;
      pen.poly([...domePts(0, Math.PI, 36), -rx, 0, rx, 0], { fill: C.soil1 });
      const h = MOLE.hole;
      pen.ellipse(0, h.y, h.rx, h.ry, { fill: C.bedrock, outline: 2.6 });
      pen.ellipse(0, h.y + 1.5, h.rx - 6, h.ry - 3, { fill: { color: C.outline, alpha: 0.5 }, outline: 0, rigid: true });
    },
  },
  {
    // Front lip of the mound: hides the lower body and everything when hidden.
    key: 'mole.mound',
    draw(pen) {
      const { ry } = MOLE.mound;
      const h = MOLE.hole;
      // Where the dome crosses the hole's centre line.
      const s = Math.pow(-h.y / ry, 1 / 0.8);
      const tc = Math.asin(Math.min(1, s));
      const pts: Pts = [
        ...domePts(Math.PI, Math.PI - tc, 10),
        ...arcPts(0, h.y, h.rx, h.ry, Math.PI, 0, 18),
        ...domePts(tc, 0, 10),
      ];
      pen.poly(pts, { fill: C.soil1 });
      // Crest highlight and crumbs.
      pen.line(arcPts(0, h.y, h.rx + 2, h.ry + 3, Math.PI * 0.82, Math.PI * 0.18, 10), {
        width: 2.4,
        color: C.laneFloor,
        alpha: 0.9,
      });
      for (const [x, y, r, c] of [
        [-32, -8, 3.2, C.soil2],
        [-18, -5, 2.2, C.pebble],
        [24, -7, 3, C.soil2],
        [36, -4, 2, C.pebble],
        [8, -4, 2.4, C.soil2],
        [-38, -3, 1.8, C.soil3],
      ] as const) {
        pen.circle(x, y, r, { fill: c, outline: 1.2 });
      }
    },
  },
  {
    key: 'mole.clod',
    draw(pen) {
      pen.poly([-3.5, -1, -1.5, -3.6, 2.4, -3, 3.8, 0.4, 1.6, 3.2, -2.6, 2.6], { fill: C.soil2, outline: 1.8 });
    },
  },
  faceNormal,
  faceSmug,
  faceSurprised,
];
