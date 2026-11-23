// Pack C (crew gear and scout): pure point helpers for the parts. No Pixi, so they are unit-testable.
import { arcPts, type Pts } from '@/art/shapes';

/** Reverse a flat [x, y, ...] list by point. */
export function reversePts(p: Pts): Pts {
  const out: Pts = [];
  for (let i = p.length - 2; i >= 0; i -= 2) out.push(p[i]!, p[i + 1]!);
  return out;
}

/** Closed half-ellipse (dome) with its flat side at y = cy, bulging up. */
export function dome(cx: number, cy: number, rx: number, ry: number): Pts {
  return arcPts(cx, cy, rx, ry, Math.PI, Math.PI * 2);
}

/** Teardrop with a round end of radius r at (x0, y0), pointing at (x1, y1). */
export function teardrop(x0: number, y0: number, x1: number, y1: number, r: number): Pts {
  const a = Math.atan2(y1 - y0, x1 - x0);
  return [...arcPts(x0, y0, r, r, a + Math.PI / 2, a + (Math.PI * 3) / 2, 10), x1, y1];
}

/** Star with n points (outer / inner radius) around (cx, cy), first point straight up. */
export function starPts(n: number, outer: number, inner: number, cx = 0, cy = 0): Pts {
  const pts: Pts = [];
  for (let i = 0; i < n * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / n;
    const r = i % 2 === 0 ? outer : inner;
    pts.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  return pts;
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

/** A crystal (bowed kite): base at (x, y), tip at (x, y - h), widest (half-width hw) at 40% up. */
export function crystalPts(x: number, y: number, hw: number, h: number): Pts {
  const w = y - h * 0.4;
  return [x, y - h, x + hw * 0.8, w - h * 0.2, x + hw, w, x + hw * 0.55, y - h * 0.08, x, y, x - hw * 0.55, y - h * 0.08, x - hw, w, x - hw * 0.8, w - h * 0.2];
}
