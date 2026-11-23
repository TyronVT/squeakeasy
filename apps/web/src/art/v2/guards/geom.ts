// Pack B (guard mice): pure point helpers for the guard parts. No Pixi, so they are unit-testable.
import { arcPts, type Pts } from '@/art/shapes';

/** Reverse a flat [x, y, ...] list by point. */
export function reversePts(p: Pts): Pts {
  const out: Pts = [];
  for (let i = p.length - 2; i >= 0; i -= 2) out.push(p[i]!, p[i + 1]!);
  return out;
}

/** Catmull-Rom through control points (open), sampled `per` points per span; passes through every point. */
export function spline(ctrl: Pts, per = 6): Pts {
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

/** A closed band around a polyline, width w0 at the start tapering to w1 at the end (one poly). */
export function ribbon(path: Pts, w0: number, w1: number): Pts {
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
export function teardrop(x0: number, y0: number, x1: number, y1: number, r: number): Pts {
  const a = Math.atan2(y1 - y0, x1 - x0);
  return [...arcPts(x0, y0, r, r, a + Math.PI / 2, a + (Math.PI * 3) / 2, 10), x1, y1];
}

/** Closed half-ellipse (dome) with its flat side at y = cy, bulging up. */
export function dome(cx: number, cy: number, rx: number, ry: number): Pts {
  return arcPts(cx, cy, rx, ry, Math.PI, Math.PI * 2);
}

/** Star with n points (outer/inner radius) around (cx, cy), first point straight up. */
export function starPts(n: number, outer: number, inner: number, cx = 0, cy = 0, turn = 0): Pts {
  const pts: Pts = [];
  for (let i = 0; i < n * 2; i++) {
    const a = -Math.PI / 2 + turn + (i * Math.PI) / n;
    const r = i % 2 === 0 ? outer : inner;
    pts.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  return pts;
}

/**
 * An upright spike: base centred on (x, y) with half-width hw, tip at (x + lean, y - h).
 * The sides bow out a little so it reads as an icicle / horn, not a flat triangle.
 */
export function spikePts(x: number, y: number, hw: number, h: number, lean = 0): Pts {
  const tipX = x + lean, tipY = y - h;
  const mid = (t: number, side: number) => {
    const bx = x + side * hw, by = y;
    const px = bx + (tipX - bx) * t, py = by + (tipY - by) * t;
    // Bow outward by up to a quarter of the half-width, most at the middle of each side.
    return [px + side * hw * 0.24 * Math.sin(Math.PI * t), py] as const;
  };
  const l1 = mid(0.4, -1), r1 = mid(0.4, 1);
  return [x - hw, y, l1[0], l1[1], tipX, tipY, r1[0], r1[1], x + hw, y];
}
