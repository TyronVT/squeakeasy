// Pure point generators for the procedural art (no Pixi). Every shape is a flat
// [x0, y0, x1, y1, ...] polygon so the boil pass can jitter its vertices.

export type Pts = number[];

/** Segment count for a curve of radius r: smooth but cheap. */
export function segmentsFor(r: number): number {
  return Math.max(16, Math.min(64, Math.round(r * 1.5)));
}

export function arcPts(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n?: number): Pts {
  const segs = n ?? Math.max(3, Math.round((segmentsFor(Math.max(rx, ry)) * Math.abs(a1 - a0)) / (Math.PI * 2)));
  const pts: Pts = [];
  for (let i = 0; i <= segs; i++) {
    const a = a0 + ((a1 - a0) * i) / segs;
    pts.push(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry);
  }
  return pts;
}

export function ellipsePts(cx: number, cy: number, rx: number, ry: number, n?: number): Pts {
  const segs = n ?? segmentsFor(Math.max(rx, ry));
  const pts: Pts = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    pts.push(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry);
  }
  return pts;
}

export function circlePts(cx: number, cy: number, r: number, n?: number): Pts {
  return ellipsePts(cx, cy, r, r, n);
}

/** Rounded rectangle with top-left (x, y). Radius is clamped to half the short side. */
export function roundRectPts(x: number, y: number, w: number, h: number, r: number): Pts {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  if (rr === 0) return [x, y, x + w, y, x + w, y + h, x, y + h];
  const q = Math.PI / 2;
  const n = Math.max(3, Math.round(segmentsFor(rr) / 4));
  return [
    ...arcPts(x + w - rr, y + rr, rr, rr, -q, 0, n),
    ...arcPts(x + w - rr, y + h - rr, rr, rr, 0, q, n),
    ...arcPts(x + rr, y + h - rr, rr, rr, q, 2 * q, n),
    ...arcPts(x + rr, y + rr, rr, rr, 2 * q, 3 * q, n),
  ];
}

/** Capsule (stadium) centred on (cx, cy), w x h; the short side is fully round. */
export function capsulePts(cx: number, cy: number, w: number, h: number): Pts {
  return roundRectPts(cx - w / 2, cy - h / 2, w, h, Math.min(w, h) / 2);
}

/** Offset every vertex by up to ±amp px using `rand` (0..1). Returns a new array. */
export function jitter(pts: Pts, amp: number, rand: () => number): Pts {
  if (amp <= 0) return pts.slice();
  return pts.map((v) => v + (rand() * 2 - 1) * amp);
}

/** Axis-aligned bounds of a point list. */
export function boundsOf(pts: Pts): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < pts.length; i += 2) {
    const x = pts[i]!, y = pts[i + 1]!;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY };
}
