// Test helper (pack B): a tiny software rasterizer for baked-part rigs, so unit tests can run the
// 32 px silhouette comparison and look at poses without WebGL. It records what each PartDef draws
// through `Pen`, places it with the rig's real transforms and point-samples pixel centres
// (filled polygons, outline strokes and dots at >= 50% alpha), close to the gallery's
// `checkSilhouettes` (alpha > 127, no antialiasing). Imported by tests only.
import { Container, type Graphics } from 'pixi.js';
import type { ArtKit, PartDef } from '@/art/ArtKit';
import { Pen } from '@/art/pen';
import { circlePts, type Pts } from '@/art/shapes';

interface Shape {
  kind: 'fill' | 'stroke';
  pts: Pts;
  closed: boolean;
  width: number;
}

/** Just the slice of the Graphics API that `Pen` uses. */
class RecordingGraphics {
  readonly shapes: Shape[] = [];
  /** Every fill / stroke colour drawn (numbers only), for palette checks. */
  readonly colors = new Set<number>();
  private cur: { pts: Pts; closed: boolean } | null = null;

  poly(pts: Pts): this {
    this.cur = { pts: pts.slice(), closed: true };
    return this;
  }

  circle(cx: number, cy: number, r: number): this {
    this.cur = { pts: circlePts(cx, cy, r, 16), closed: true };
    return this;
  }

  moveTo(x: number, y: number): this {
    this.cur = { pts: [x, y], closed: false };
    return this;
  }

  lineTo(x: number, y: number): this {
    this.cur?.pts.push(x, y);
    return this;
  }

  fill(style: unknown): this {
    if (typeof style === 'number') this.colors.add(style);
    else if (typeof style === 'object' && style !== null && typeof (style as { color?: unknown }).color === 'number') {
      this.colors.add((style as { color: number }).color);
    }
    const alpha = typeof style === 'object' && style !== null && 'alpha' in style ? Number((style as { alpha: unknown }).alpha) : 1;
    if (this.cur?.closed && alpha >= 0.5) this.shapes.push({ kind: 'fill', pts: this.cur.pts, closed: true, width: 0 });
    return this;
  }

  stroke(style: { width?: number; alpha?: number; color?: number }): this {
    if (style.color !== undefined) this.colors.add(style.color);
    if (this.cur && (style.alpha ?? 1) >= 0.5) {
      this.shapes.push({ kind: 'stroke', pts: this.cur.pts, closed: this.cur.closed, width: style.width ?? 1 });
    }
    return this;
  }
}

export function recordPart(def: PartDef): Shape[] {
  return recordPartFull(def).shapes;
}

/** Shapes plus the colours a part draws with. */
export function recordPartFull(def: PartDef): { shapes: Shape[]; colors: ReadonlySet<number> } {
  const g = new RecordingGraphics();
  def.draw(new Pen(g as unknown as Graphics, 0, () => 0.5));
  return { shapes: g.shapes, colors: g.colors };
}

/** Stand-in for ArtKit: sprites are plain containers that remember their part key. */
export class StubPart extends Container {
  part: string;
  constructor(key: string) {
    super({ label: key });
    this.part = key;
  }
}

export function stubKit(): ArtKit {
  return { sprite: (key: string) => new StubPart(key) } as unknown as ArtKit;
}

export interface RasterFrame {
  /** Pixel grid origin (px, after `scale`) and size. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Unit -> px scale. */
  scale: number;
}

/** The gallery's silhouette check: 32 px tall units in a 96 x 60 frame, feet at y = 0. */
export const CHECK_FRAME: RasterFrame = { x: -48, y: -56, w: 96, h: 60, scale: 32 / 64 };

interface Placed {
  kind: 'fill' | 'stroke';
  pts: Pts;
  closed: boolean;
  half: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function collect(root: Container, parts: ReadonlyMap<string, PartDef>, cache: Map<string, Shape[]>): Placed[] {
  const out: Placed[] = [];
  const walk = (node: Container, alpha: number) => {
    if (!node.visible) return;
    const a = alpha * node.alpha;
    if (a < 0.5) return;
    if (node instanceof StubPart) {
      const def = parts.get(node.part);
      if (!def) throw new Error(`testRaster: unknown part "${node.part}"`);
      let shapes = cache.get(node.part);
      if (!shapes) {
        shapes = recordPart(def);
        cache.set(node.part, shapes);
      }
      const m = node.getGlobalTransform();
      const s = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c));
      for (const sh of shapes) {
        const pts: Pts = [];
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (let i = 0; i < sh.pts.length; i += 2) {
          const x = sh.pts[i]!, y = sh.pts[i + 1]!;
          const px = m.a * x + m.c * y + m.tx, py = m.b * x + m.d * y + m.ty;
          pts.push(px, py);
          minX = Math.min(minX, px);
          maxX = Math.max(maxX, px);
          minY = Math.min(minY, py);
          maxY = Math.max(maxY, py);
        }
        const half = (sh.width * s) / 2;
        out.push({ kind: sh.kind, pts, closed: sh.closed, half, minX: minX - half, minY: minY - half, maxX: maxX + half, maxY: maxY + half });
      }
    }
    for (const c of node.children) walk(c, a);
  };
  walk(root, 1);
  return out;
}

function inside(pts: Pts, x: number, y: number): boolean {
  let hit = false;
  const n = pts.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = pts[i * 2]!, yi = pts[i * 2 + 1]!, xj = pts[j * 2]!, yj = pts[j * 2 + 1]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

function nearStroke(pts: Pts, closed: boolean, x: number, y: number, half: number): boolean {
  const n = pts.length / 2;
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const j = (i + 1) % n;
    const ax = pts[i * 2]!, ay = pts[i * 2 + 1]!, bx = pts[j * 2]!, by = pts[j * 2 + 1]!;
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2)) : 0;
    const ex = ax + dx * t - x, ey = ay + dy * t - y;
    if (ex * ex + ey * ey <= half * half) return true;
  }
  return false;
}

/** Coverage mask (1 = opaque) of a rig of baked parts, row-major `frame.w` x `frame.h`. */
export function rasterize(root: Container, parts: ReadonlyMap<string, PartDef>, frame: RasterFrame = CHECK_FRAME): Uint8Array {
  const shapes = collect(root, parts, new Map());
  const mask = new Uint8Array(frame.w * frame.h);
  for (let j = 0; j < frame.h; j++) {
    const y = (frame.y + j + 0.5) / frame.scale;
    for (let i = 0; i < frame.w; i++) {
      const x = (frame.x + i + 0.5) / frame.scale;
      for (const s of shapes) {
        if (x < s.minX || x > s.maxX || y < s.minY || y > s.maxY) continue;
        if ((s.kind === 'fill' && inside(s.pts, x, y)) || (s.half > 0 && nearStroke(s.pts, s.closed, x, y, s.half))) {
          mask[j * frame.w + i] = 1;
          break;
        }
      }
    }
  }
  return mask;
}

/** XOR / union, as in `dev/gallery/silhouette.ts`. */
export function maskDiff(a: Uint8Array, b: Uint8Array): number {
  let xor = 0, union = 0;
  for (let k = 0; k < a.length; k++) {
    const x = a[k]!, y = b[k]!;
    if (x | y) union++;
    if (x ^ y) xor++;
  }
  return union ? xor / union : 0;
}

/** Rows of '#' and '.' for eyeballing a mask in a test log. */
export function asciiMask(mask: Uint8Array, w: number): string {
  const rows: string[] = [];
  for (let j = 0; j < mask.length / w; j++) {
    let r = '';
    for (let i = 0; i < w; i++) r += mask[j * w + i] ? '#' : '.';
    rows.push(r);
  }
  return rows.join('\n');
}
