'use client';
import { FillGradient } from 'pixi.js';
import type { PartDef } from '../ArtKit';
import type { Pen } from '../pen';
import { arcPts, ellipsePts, type Pts } from '../shapes';
import { C } from '../tokens';

/*
 * Raider mouse parts (SPEC §7.4), drawn at UNIT 64. Every part is drawn around the
 * pivot the rig (`Mouse.ts`) attaches it by:
 *   body / strap / foot     origin = ground point under the feet
 *   head / face / hats      origin = neck; head circle centre at (0, HEAD_CY)
 *   ear                     origin = ear base (a right ear; the left one is mirrored)
 *   tail                    origin = tail base, curling toward -x (the mouse faces +x)
 *   sack                    origin = where the sack rests on the mouse's back
 *   lampCone                origin = lamp lens, pointing +x
 */

/** Head circle centre relative to the neck pivot. */
export const HEAD_CY = -14;
export const HEAD_R = 18;
/** Leader lamp lens relative to the neck: where the cone attaches. */
export const LAMP_LENS = { x: 20, y: -47 } as const;

const THIN = 1.5;
const MID = 2;

// ---------------------------------------------------------------- helpers

/** Reverse a flat [x, y, ...] list by point. */
function reversePts(p: Pts): Pts {
  const out: Pts = [];
  for (let i = p.length - 2; i >= 0; i -= 2) out.push(p[i]!, p[i + 1]!);
  return out;
}

/** Catmull-Rom through control points, sampled `per` points per span. */
function spline(ctrl: Pts, per = 6): Pts {
  const n = ctrl.length / 2;
  const at = (i: number): [number, number] => {
    const k = Math.max(0, Math.min(n - 1, i));
    return [ctrl[k * 2]!, ctrl[k * 2 + 1]!];
  };
  const out: Pts = [];
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = at(i - 1), [x1, y1] = at(i), [x2, y2] = at(i + 1), [x3, y3] = at(i + 2);
    for (let s = 0; s < per; s++) {
      const t = s / per, t2 = t * t, t3 = t2 * t;
      out.push(
        0.5 * (2 * x1 + (-x0 + x2) * t + (2 * x0 - 5 * x1 + 4 * x2 - x3) * t2 + (-x0 + 3 * x1 - 3 * x2 + x3) * t3),
        0.5 * (2 * y1 + (-y0 + y2) * t + (2 * y0 - 5 * y1 + 4 * y2 - y3) * t2 + (-y0 + 3 * y1 - 3 * y2 + y3) * t3),
      );
    }
  }
  const [lx, ly] = at(n - 1);
  out.push(lx, ly);
  return out;
}

/**
 * A closed band around a polyline, width w0 at the start tapering to w1 at the end.
 * One Pen.poly, so fill and outline boil together (two stacked strokes would not).
 */
function ribbon(path: Pts, w0: number, w1: number): Pts {
  const n = path.length / 2;
  const left: Pts = [];
  const right: Pts = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    let dx = path[b * 2]! - path[a * 2]!;
    let dy = path[b * 2 + 1]! - path[a * 2 + 1]!;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    const w = (w0 + (w1 - w0) * (i / Math.max(1, n - 1))) / 2;
    const x = path[i * 2]!, y = path[i * 2 + 1]!;
    left.push(x - dy * w, y + dx * w);
    right.push(x + dy * w, y - dx * w);
  }
  return [...left, ...reversePts(right)];
}

/** Teardrop with a round end of radius r at (x0, y0), pointing at (x1, y1). */
function teardrop(x0: number, y0: number, x1: number, y1: number, r: number): Pts {
  const a = Math.atan2(y1 - y0, x1 - x0);
  return [...arcPts(x0, y0, r, r, a + Math.PI / 2, a + (Math.PI * 3) / 2, 10), x1, y1];
}

/** Closed half-ellipse (dome) with its flat side at y = cy. */
function dome(cx: number, cy: number, rx: number, ry: number): Pts {
  return arcPts(cx, cy, rx, ry, Math.PI, Math.PI * 2);
}

// ---------------------------------------------------------------- face

/** Eye centres relative to the neck: large and set low on the face. */
const EYE_X = 7;
const EYE_Y = -11;
const EYE_RX = 4.3;
const EYE_RY = 5.4;

interface EyeOpts {
  rx?: number;
  ry?: number;
  /** Pupil offset from the eye centre. */
  px?: number;
  py?: number;
  pr?: number;
}

/** The one eye construction (SPEC §7.3): white oval, black pupil, one white highlight dot. */
function eye(pen: Pen, cx: number, cy: number, o: EyeOpts = {}): void {
  const rx = o.rx ?? EYE_RX, ry = o.ry ?? EYE_RY, pr = o.pr ?? 3;
  const px = cx + (o.px ?? 0.3), py = cy + (o.py ?? 0.9);
  pen.ellipse(cx, cy, rx, ry, { fill: C.eyeWhite, outline: THIN });
  pen.dot(px, py, pr, C.pupil);
  pen.dot(px - pr * 0.38, py - pr * 0.42, Math.max(0.9, pr * 0.4), C.eyeWhite);
}

function eyes(pen: Pen, o?: EyeOpts): void {
  eye(pen, -EYE_X, EYE_Y, o);
  eye(pen, EYE_X, EYE_Y, o);
}

/** Spiral-eye variant for `dizzy`: same white oval and highlight, spiral instead of a pupil. */
function spiralEye(pen: Pen, cx: number, cy: number, dir: number): void {
  pen.ellipse(cx, cy, EYE_RX, EYE_RY, { fill: C.eyeWhite, outline: THIN });
  const pts: Pts = [];
  const turns = 2.2, steps = 40;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = dir * t * turns * Math.PI * 2;
    pts.push(cx + Math.cos(a) * t * 3.4, cy + 0.4 + Math.sin(a) * t * 4.2);
  }
  pen.line(pts, { width: 1.3, color: C.pupil, rigid: true });
  pen.dot(cx - 2.2, cy - 3, 0.9, C.eyeWhite);
}

function nose(pen: Pen): void {
  pen.ellipse(0, -5.6, 2.7, 2.2, { fill: C.mouseNose, outline: 1.2 });
  pen.dot(-0.8, -6.3, 0.7, C.eyeWhite, 0.8);
}

function whiskers(pen: Pen): void {
  for (const s of [-1, 1]) {
    pen.line([s * 6, -5.2, s * 13, -6.6, s * 19.5, -7.8], { width: 1, alpha: 0.75 });
    pen.line([s * 6, -4, s * 13, -3, s * 19, -1.2], { width: 1, alpha: 0.75 });
  }
}

function cheeks(pen: Pen, alpha: number): void {
  for (const s of [-1, 1]) {
    pen.poly(ellipsePts(s * 12, -4.2, 3.2, 1.9), { fill: { color: C.mouseEar, alpha }, outline: 0, rigid: true });
  }
}

/** Little "w" mouth under the nose. */
function mouthW(pen: Pen): void {
  const l = reversePts(arcPts(-1.5, -3.4, 1.5, 1.3, 0, Math.PI, 5));
  const r = reversePts(arcPts(1.5, -3.4, 1.5, 1.3, 0, Math.PI, 5));
  pen.line([...l, ...r], { width: 1.2 });
}

/** inner/outer: vertical offsets of the brow ends (negative = higher). */
function brows(pen: Pen, inner: number, outer: number, y = -19): void {
  pen.line([-EYE_X - 3.5, y + outer, -EYE_X + 2.5, y + inner], { width: 1.6 });
  pen.line([EYE_X + 3.5, y + outer, EYE_X - 2.5, y + inner], { width: 1.6 });
}

function sweat(pen: Pen, x: number, y: number): void {
  pen.poly(teardrop(x, y + 2.5, x + 0.5, y - 3.5, 2.2), { fill: C.eyeWhite, outline: 1.2 });
}

const FACE_DRAW: Record<string, (pen: Pen) => void> = {
  neutral(pen) {
    eyes(pen);
    mouthW(pen);
  },
  blink(pen) {
    for (const s of [-1, 1]) pen.line(arcPts(s * EYE_X, EYE_Y - 0.5, 4, 2.6, Math.PI * 0.1, Math.PI * 0.9, 8), { width: 1.7 });
    mouthW(pen);
  },
  worried(pen) {
    eyes(pen, { pr: 2.6, py: -0.4 });
    brows(pen, -2.4, 0.6);
    // Wobbly little mouth.
    pen.line([-3, -2.2, -1.5, -3.1, 0, -2.2, 1.5, -3.1, 3, -2.2], { width: 1.2 });
  },
  panic(pen) {
    eyes(pen, { rx: 5, ry: 6.2, pr: 1.8, px: 0, py: 0 });
    brows(pen, -2.6, -1.2, -21);
    pen.ellipse(0, -0.8, 2.6, 3, { fill: C.pupil, outline: 1 });
    pen.dot(0, 0.6, 1.3, C.mouseNose);
    sweat(pen, 15, -21);
  },
  happy(pen) {
    eyes(pen, { pr: 3.3, py: 0.5 });
    // Open "D" smile with a tongue.
    pen.poly(arcPts(0, -3.2, 5, 4.4, 0, Math.PI, 10), { fill: C.pupil, outline: 1.2 });
    pen.dot(0, -0.3, 2, C.mouseNose);
  },
  sad(pen) {
    eyes(pen, { pr: 2.8, py: 1.6, px: 0 });
    brows(pen, -2.8, 0.8);
    pen.line(arcPts(0, -0.8, 3.2, 2.2, Math.PI * 1.1, Math.PI * 1.9, 8), { width: 1.3 });
  },
  dizzy(pen) {
    spiralEye(pen, -EYE_X, EYE_Y, 1);
    spiralEye(pen, EYE_X, EYE_Y, -1);
    pen.line([-3.4, -2.2, -1.7, -3.2, 0, -2.2, 1.7, -3.2, 3.4, -2.2], { width: 1.2 });
  },
};

function facePart(name: string, draw: (pen: Pen) => void): PartDef {
  return {
    key: `mouse.face.${name}`,
    draw(pen) {
      cheeks(pen, name === 'happy' ? 0.9 : 0.45);
      whiskers(pen);
      draw(pen);
      nose(pen);
    },
  };
}

// ---------------------------------------------------------------- body

const body: PartDef = {
  key: 'mouse.body',
  draw(pen) {
    pen.capsule(0, -16, 26, 24, { fill: C.mouseFur });
    pen.ellipse(1.5, -13, 7.5, 6.5, { fill: C.mouseFurShade, outline: 0 });
  },
};

const head: PartDef = {
  key: 'mouse.head',
  draw(pen) {
    pen.circle(0, HEAD_CY, HEAD_R, { fill: C.mouseFur });
    // Fur tuft on the crown.
    pen.line([-2.5, HEAD_CY - HEAD_R + 0.5, -1, HEAD_CY - HEAD_R - 3, 0.8, HEAD_CY - HEAD_R + 0.5], { width: MID });
  },
};

const ear: PartDef = {
  key: 'mouse.ear',
  draw(pen) {
    pen.ellipse(4, -7.5, 8.5, 9.5, { fill: C.mouseFur });
    pen.ellipse(4.3, -7, 5, 6, { fill: C.mouseEar, outline: 0 });
  },
};

const foot: PartDef = {
  key: 'mouse.foot',
  draw(pen) {
    pen.ellipse(1.5, -3.2, 5.5, 3.4, { fill: C.mouseEar, outline: MID });
  },
};

const tail: PartDef = {
  key: 'mouse.tail',
  draw(pen) {
    const path = spline([0, 0, -7, -0.5, -13, -5, -14.5, -12, -11, -17, -7.5, -15], 6);
    pen.poly(ribbon(path, 3.4, 1.6), { fill: C.mouseEar, outline: MID });
  },
};

// ---------------------------------------------------------------- headpieces (origin = neck)

/** Leader: miner helmet, dome + brim, lamp housing on top with a lantern lens facing +x. */
const helmet: PartDef = {
  key: 'mouse.helmet',
  draw(pen) {
    // Lamp housing on the crown, lens forward (drawn first so the dome overlaps its foot).
    pen.roundRect(3, -53, 17, 13, 3.5, { fill: C.pebble });
    pen.line([7, -50, 7, -43], { width: 1.5, alpha: 0.5 });
    pen.poly(dome(0, -22, 22, 19), { fill: C.laneWall });
    pen.capsule(2, -22, 54, 7.5, { fill: C.soil3 });
    pen.ellipse(LAMP_LENS.x, LAMP_LENS.y, 4.6, 7.2, { fill: C.pebble });
    pen.ellipse(LAMP_LENS.x + 0.6, LAMP_LENS.y, 3, 5.2, { fill: C.lantern, outline: THIN });
    pen.dot(LAMP_LENS.x - 0.8, LAMP_LENS.y - 2.4, 1.3, C.eyeWhite);
    // Shine on the dome.
    pen.line(arcPts(0, -22, 15, 13, Math.PI * 1.18, Math.PI * 1.42, 6), { width: 2.2, color: C.pebble, alpha: 0.7 });
  },
};

/** Leader lamp light: soft cone, no outline, low alpha (one gradient). */
const lampCone: PartDef = {
  key: 'mouse.lampCone',
  boil: false,
  pad: 0,
  draw(pen) {
    const a = ((C.lantern >> 16) & 0xff), g = ((C.lantern >> 8) & 0xff), b = C.lantern & 0xff;
    const fill = new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0.5 },
      end: { x: 1, y: 0.5 },
      colorStops: [
        { offset: 0, color: { r: a, g, b, a: 0.55 } },
        { offset: 0.6, color: { r: a, g, b, a: 0.2 } },
        { offset: 1, color: { r: a, g, b, a: 0 } },
      ],
      textureSpace: 'local',
    });
    const far = arcPts(46, 0, 14, 22, -Math.PI / 2, Math.PI / 2, 12);
    pen.poly([0, -3, ...far, 0, 3], { fill, outline: 0, rigid: true });
  },
};

/** Scout: round goggles pushed up on the forehead. */
const goggles: PartDef = {
  key: 'mouse.goggles',
  draw(pen) {
    // Strap across the forehead, lenses perched on it.
    const strap = spline([-19, -22, -10, -27.5, 0, -29, 10, -27.5, 19, -22], 4);
    pen.poly(ribbon(strap, 5, 5), { fill: C.soil3, outline: MID });
    pen.roundRect(-3.5, -33.5, 7, 4.5, 2, { fill: C.soil2, outline: MID });
    for (const s of [-1, 1]) {
      pen.ellipse(s * 8.5, -32, 8, 7, { fill: C.pebble });
      pen.ellipse(s * 8.5, -32, 5, 4.3, { fill: C.sky, outline: MID });
      pen.line([s * 8.5 - 2.6, -31, s * 8.5 + 0.6, -34.4], { width: 1.4, color: C.eyeWhite, rigid: true });
    }
  },
};

/** Tank: upturned cooking pot, rim band and a long handle sticking out the back. */
const pot: PartDef = {
  key: 'mouse.pot',
  draw(pen) {
    pen.roundRect(-40, -38.5, 22, 5.5, 2.5, { fill: C.soil3 });
    pen.dot(-36, -35.75, 1.3, C.outline);
    pen.roundRect(-19, -47, 38, 24, 4, { fill: C.trapMetal });
    pen.capsule(0, -23.5, 46, 7, { fill: C.trapMetal });
    // Rivets where the handle joins, and a shine streak.
    pen.dot(-15.5, -38, 1.2, C.outline);
    pen.dot(-15.5, -33.5, 1.2, C.outline);
    pen.roundRect(9, -44, 3.5, 15, 1.75, { fill: { color: C.eyeWhite, alpha: 0.55 }, outline: 0, rigid: true });
  },
};

/** Bandit: `bandit` bandana over the crown, knot and tails flying off the back. */
const bandana: PartDef = {
  key: 'mouse.bandana',
  draw(pen) {
    // Tails first so the knot sits over them.
    pen.poly(teardrop(-19, -24, -42, -33, 4.2), { fill: C.bandit });
    pen.poly(teardrop(-19, -22, -39, -9, 4), { fill: C.bandit });
    const r = HEAD_R + 1.2;
    const cap = arcPts(0, HEAD_CY, r, r, Math.PI * 1.07, Math.PI * 1.93, 20);
    const lower: Pts = [];
    const ex = r * Math.cos(Math.PI * 0.07);
    for (let i = 0; i <= 10; i++) {
      const x = ex - (2 * ex * i) / 10;
      lower.push(x, HEAD_CY - r * Math.sin(Math.PI * 0.07) - 5 + 4 * (1 - (x / ex) ** 2));
    }
    pen.poly([...cap, ...lower], { fill: C.bandit });
    for (const [x, y] of [[-8, -26], [0, -29], [8, -26], [-12, -21], [4, -23], [12, -21], [-4, -23]] as const) {
      pen.dot(x, y, 1.1, C.eyeWhite, 0.9);
    }
    pen.circle(-18.5, -23, 5.2, { fill: C.bandit });
  },
};

// ---------------------------------------------------------------- hauler

/** Bulging loot sack, origin where it rests on the back; it hangs toward -x. */
const sack: PartDef = {
  key: 'mouse.sack',
  draw(pen) {
    // A coin peeking out (gold is fine here: it's loot).
    pen.circle(-16.5, -26.5, 4.4, { fill: C.vaultGold, outline: MID });
    pen.dot(-16.5, -26.5, 2, C.vaultDeep);
    // Bag body.
    const bag = spline([0, -18, -4, -23, -12, -24, -21, -18, -23, -6, -18, 2, -8, 3, 0, -2, 1, -10], 5);
    pen.poly(bag, { fill: C.laneFloor });
    // Bunched neck + rope tie.
    pen.poly([-15, -23, -13, -29, -10, -25, -7, -30, -6, -23], { fill: C.laneFloor, outline: MID });
    pen.capsule(-10.5, -23.2, 11, 3.4, { fill: C.root, outline: MID });
    // Patch.
    pen.roundRect(-17, -11, 6, 6, 1.5, { fill: C.soil1, outline: THIN });
    pen.line([-16, -8, -12, -8], { width: 1, alpha: 0.7 });
  },
};

/** Shoulder strap across the chest (hauler), origin = ground point like the body. */
const strap: PartDef = {
  key: 'mouse.strap',
  draw(pen) {
    pen.poly(ribbon(spline([8, -27, 1, -18, -8, -11, -12, -9], 4), 3.6, 3.6), { fill: C.root, outline: MID });
  },
};

// ---------------------------------------------------------------- export

export const MOUSE_FACE_NAMES = ['neutral', 'blink', 'worried', 'panic', 'happy', 'sad', 'dizzy'] as const;

export const mouseParts: PartDef[] = [
  body,
  head,
  ear,
  foot,
  tail,
  ...MOUSE_FACE_NAMES.map((n) => facePart(n, FACE_DRAW[n]!)),
  helmet,
  lampCone,
  goggles,
  pot,
  bandana,
  sack,
  strap,
];
