import type { PartDef } from '../ArtKit';
import type { Pen } from '../pen';
import { capsulePts, type Pts } from '../shapes';
import { C } from '../tokens';

// Baked environment decorations (SPEC §7.4 Environment). Placed by `placeDecor` in art/tiles.ts.
//   tile.root.a / tile.root.b      hanging root tendrils, origin = attach point at the top
//   tile.pebble.a / .b / .c        pebbles, origin = bottom centre (resting point)
//   tile.lantern                   hanging lantern, origin = hook at the top
//   tile.lantern.glow              soft halo, origin = centre (boil: false)
//   decal.footprint                small paw print, toes towards −y, origin = centre, low alpha

/** Lantern glass centre below the hook, in part px: place the glow here. */
export const LANTERN_GLOW_Y = 24;

/** Polygon of a stroke that tapers from width w0 to w1 along an open path. */
export function taperPts(path: Pts, w0: number, w1: number): Pts {
  const n = path.length / 2;
  const left: number[] = [];
  const right: number[] = [];
  for (let i = 0; i < n; i++) {
    const x = path[i * 2]!;
    const y = path[i * 2 + 1]!;
    const pi = Math.max(0, i - 1);
    const ni = Math.min(n - 1, i + 1);
    const dx = path[ni * 2]! - path[pi * 2]!;
    const dy = path[ni * 2 + 1]! - path[pi * 2 + 1]!;
    const len = Math.hypot(dx, dy) || 1;
    const hw = (w0 + (w1 - w0) * (i / Math.max(1, n - 1))) / 2;
    const nx = (-dy / len) * hw;
    const ny = (dx / len) * hw;
    left.push(x + nx, y + ny);
    right.unshift(x - nx, y - ny); // keeps (x, y) order, reverses point order
  }
  return [...left, ...right];
}

function drawRoot(pen: Pen, main: Pts, w0: number, rootlets: { path: Pts; w: number }[]): void {
  const style = { fill: C.root, outline: 1.6 };
  for (const r of rootlets) pen.poly(taperPts(r.path, r.w, 0.5), style);
  pen.poly(taperPts(main, w0, 0.7), style);
  // A lighter streak down the thick end reads as bark.
  pen.line(main.slice(0, 8).map((v, i) => (i % 2 === 0 ? v - 0.6 : v)), {
    width: 1,
    color: C.pebble,
    alpha: 0.5,
  });
}

function pebble(pen: Pen, cx: number, rx: number, ry: number, tint: number = C.pebble): void {
  pen.ellipse(cx, -ry, rx, ry, { fill: tint, outline: 1.8 });
  pen.dot(cx - rx * 0.35, -ry * 1.35, Math.max(0.9, ry * 0.25), C.sky, 0.55);
}

export const tilesParts: PartDef[] = [
  {
    key: 'tile.root.a',
    draw(pen) {
      drawRoot(
        pen,
        [0, -2, 1.5, 9, -1.5, 20, 1.2, 31, -1, 42, 0.8, 52],
        5,
        [
          { path: [-1, 18, -6, 25, -11, 29, -13, 35], w: 2.4 },
          { path: [1, 30, 6, 36, 8, 42], w: 2 },
          { path: [0, 6, 5, 10, 9, 11], w: 1.6 },
        ],
      );
    },
  },
  {
    key: 'tile.root.b',
    draw(pen) {
      drawRoot(
        pen,
        [0, -2, -1.5, 7, 1.5, 15, 4, 22, 3, 28, 0, 31, -1.5, 28],
        4.2,
        [
          { path: [-1, 8, -7, 13, -9, 19], w: 1.8 },
          { path: [2, 14, 7, 16, 10, 21], w: 1.5 },
        ],
      );
    },
  },
  {
    key: 'tile.pebble.a',
    draw(pen) {
      pebble(pen, 0, 7, 5);
    },
  },
  {
    key: 'tile.pebble.b',
    draw(pen) {
      pebble(pen, -6, 5.5, 4.2);
      pebble(pen, 6, 6.5, 4.6, C.mouseFurShade);
      pen.ellipse(0, -8.6, 4.4, 3.4, { fill: C.pebble, outline: 1.8 });
      pen.dot(-1.5, -10, 0.9, C.sky, 0.55);
    },
  },
  {
    key: 'tile.pebble.c',
    draw(pen) {
      pebble(pen, -3, 9, 6);
      pebble(pen, 8.5, 3.6, 2.8, C.mouseFurShade);
    },
  },
  {
    key: 'tile.lantern',
    draw(pen) {
      // Hook and ring.
      pen.line([0, -1, 0, 6], { width: 2, rigid: true });
      pen.circle(0, 8, 2.4, { outline: 1.6 });
      // Cap.
      pen.poly([-4, 10.5, 4, 10.5, 8, 15, -8, 15], { fill: C.root, outline: 2 });
      // Glass.
      pen.roundRect(-6.5, 15, 13, 17, 3, { fill: C.lantern, outline: 2 });
      pen.ellipse(0, 25.5, 2.4, 4, { fill: C.eyeWhite, outline: 0 });
      pen.line([-2.6, 16.5, -2.6, 30.5], { width: 1.1, alpha: 0.55 });
      pen.line([2.6, 16.5, 2.6, 30.5], { width: 1.1, alpha: 0.55 });
      // Base.
      pen.poly(capsulePts(0, 33, 17, 4.5), { fill: C.root, outline: 2 });
    },
  },
  {
    key: 'tile.lantern.glow',
    boil: false,
    pad: 2,
    draw(pen) {
      const steps = 12;
      for (let i = 0; i < steps; i++) {
        const r = 58 * (1 - i / steps) + 6;
        pen.dot(0, 0, r, C.lantern, 0.045);
      }
    },
  },
  {
    key: 'decal.footprint',
    boil: false,
    pad: 2,
    draw(pen) {
      const fill = { color: C.outline, alpha: 0.32 };
      pen.ellipse(0, 1.6, 3.4, 2.8, { fill, outline: 0, rigid: true });
      const toes: [number, number][] = [
        [-3.6, -2],
        [-1.3, -3.6],
        [1.3, -3.6],
        [3.6, -2],
      ];
      for (const [x, y] of toes) pen.ellipse(x, y, 1.15, 1.35, { fill, outline: 0, rigid: true });
    },
  },
];
