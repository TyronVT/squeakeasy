'use client';
import type { FillInput, Graphics } from 'pixi.js';
import { C, OUTLINE_PX } from './tokens';
import { capsulePts, circlePts, ellipsePts, jitter, roundRectPts, type Pts } from './shapes';

export interface ShapeStyle {
  /** Fill colour or one FillGradient (max one soft gradient per object, SPEC §7.1). Omit for stroke-only. */
  fill?: FillInput;
  /** Outline width in px; default OUTLINE_PX, 0 = no outline. */
  outline?: number;
  outlineColor?: number;
  /** Skip boil jitter for this shape (tiny details like pupils and highlights). */
  rigid?: boolean;
}

export interface LineStyle {
  width: number;
  color?: number;
  alpha?: number;
  cap?: 'round' | 'butt' | 'square';
  rigid?: boolean;
}

/**
 * Draws primitives as polygons onto one Graphics, with optional seeded vertex jitter
 * (the "boil" variants, SPEC §7.5). All art goes through a Pen so boil works everywhere.
 */
export class Pen {
  constructor(
    readonly g: Graphics,
    /** Jitter amplitude in px (0 for the clean variant). */
    readonly jitterPx: number,
    private readonly rand: () => number,
  ) {}

  private j(pts: Pts, rigid?: boolean): Pts {
    return rigid ? pts : jitter(pts, this.jitterPx, this.rand);
  }

  /** Closed polygon with fill and outline. */
  poly(pts: Pts, style: ShapeStyle = {}): this {
    const p = this.j(pts, style.rigid);
    this.g.poly(p, true);
    if (style.fill !== undefined) this.g.fill(style.fill);
    const w = style.outline ?? OUTLINE_PX;
    if (w > 0) this.g.stroke({ width: w, color: style.outlineColor ?? C.outline, join: 'round' });
    return this;
  }

  circle(cx: number, cy: number, r: number, style?: ShapeStyle): this {
    return this.poly(circlePts(cx, cy, r), style);
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, style?: ShapeStyle): this {
    return this.poly(ellipsePts(cx, cy, rx, ry), style);
  }

  /** Rounded rect with top-left (x, y). */
  roundRect(x: number, y: number, w: number, h: number, r: number, style?: ShapeStyle): this {
    return this.poly(roundRectPts(x, y, w, h, r), style);
  }

  /** Capsule centred on (cx, cy). */
  capsule(cx: number, cy: number, w: number, h: number, style?: ShapeStyle): this {
    return this.poly(capsulePts(cx, cy, w, h), style);
  }

  triangle(x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, style?: ShapeStyle): this {
    return this.poly([x1, y1, x2, y2, x3, y3], style);
  }

  /** Open polyline stroke (whiskers, mouths, ropes). */
  line(pts: Pts, style: LineStyle): this {
    const p = this.j(pts, style.rigid);
    if (p.length < 4) return this;
    this.g.moveTo(p[0]!, p[1]!);
    for (let i = 2; i < p.length; i += 2) this.g.lineTo(p[i]!, p[i + 1]!);
    this.g.stroke({
      width: style.width,
      color: style.color ?? C.outline,
      alpha: style.alpha ?? 1,
      cap: style.cap ?? 'round',
      join: 'round',
    });
    return this;
  }

  /** Small rigid dot, no outline (highlights, pupils, rivets). */
  dot(cx: number, cy: number, r: number, color: number, alpha = 1): this {
    this.g.circle(cx, cy, r).fill({ color, alpha });
    return this;
  }
}
