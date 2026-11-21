'use client';
import type { Container, Graphics } from 'pixi.js';
import type { ArtKit, PartSprite } from './ArtKit';
import { LANTERN_GLOW_Y } from './parts/tiles';
import { Pen } from './pen';
import { hashSeed, rng } from './rng';
import { arcPts, roundRectPts, type Pts } from './shapes';
import { C } from './tokens';
import {
  COLS,
  GATE_COL,
  LANES,
  cellMin,
  cellRect,
  hollowRect,
  type Point,
  type Rect,
  type SceneLayout,
} from '@/scene/layout';

// ---------------------------------------------------------------------------------------------
// Soil cross-section (bg)
// ---------------------------------------------------------------------------------------------

export interface SoilBands {
  /** Bottom of the sky band. */
  skyBottom: number;
  /** Bottom of the grass strip (top of soil). */
  grassBottom: number;
  /** Strata boundaries (soil1→soil2, soil2→soil3, soil3→bedrock). */
  strata: [number, number, number];
}

/** Band heights as fractions of the scene height (M0 default, no layout). */
export function soilBands(h: number): SoilBands {
  const skyBottom = Math.round(h * 0.07);
  const grassBottom = skyBottom + Math.max(10, Math.round(h * 0.03));
  const soil = h - grassBottom;
  return {
    skyBottom,
    grassBottom,
    strata: [grassBottom + soil * 0.33, grassBottom + soil * 0.63, grassBottom + soil * 0.9],
  };
}

/** Bands that line up with a scene layout (strata edges fall in the soil between tunnels). */
export function layoutBands(layout: SceneLayout): SoilBands {
  return { ...layout.surface, strata: [...layout.strata] };
}

/** Polygon points for a gently wavy horizontal edge at height y, closed down to `bottom`. */
function wavyBand(w: number, y: number, bottom: number, amp: number, rand: () => number): number[] {
  const pts: number[] = [];
  const step = 48;
  const phase = rand() * Math.PI * 2;
  const freq = 0.006 + rand() * 0.006;
  for (let x = 0; x <= w + step; x += step) {
    const px = Math.min(x, w);
    pts.push(px, y + Math.sin(px * freq + phase) * amp + (rand() - 0.5) * amp * 0.6);
  }
  pts.push(w, bottom, 0, bottom);
  return pts;
}

/**
 * Draw the static soil cross-section (sky, grass, three strata, bedrock, pebbles).
 * Called on layout changes only, never per frame. `bands` defaults to the M0 proportions.
 */
export function drawSoilBackground(g: Graphics, w: number, h: number, seed: number, bands?: SoilBands): void {
  const rand = rng(seed);
  const b = bands ?? soilBands(h);
  g.clear();

  g.rect(0, 0, w, b.grassBottom).fill(C.sky);

  // Soil strata, each drawn from its wavy top edge to the bottom, painted top-down.
  g.rect(0, b.grassBottom, w, h - b.grassBottom).fill(C.soil1);
  const [s2, s3, rock] = b.strata;
  g.poly(wavyBand(w, s2, h, 6, rand)).fill(C.soil2);
  g.poly(wavyBand(w, s3, h, 7, rand)).fill(C.soil3);
  g.poly(wavyBand(w, rock, h, 5, rand)).fill(C.bedrock);

  // Pebbles scattered through the strata.
  const pebbles = Math.round((w * h) / 9000);
  for (let i = 0; i < pebbles; i++) {
    const x = rand() * w;
    const y = b.grassBottom + 8 + rand() * (rock - b.grassBottom - 8);
    const r = 2 + rand() * 4;
    g.ellipse(x, y, r * 1.3, r).fill({ color: C.pebble, alpha: 0.55 });
  }

  // Grass strip with a darker lip and tufts on top.
  g.rect(0, b.skyBottom, w, b.grassBottom - b.skyBottom).fill(C.grass);
  g.rect(0, b.grassBottom - 3, w, 3).fill(C.grassDark);
  for (let x = rand() * 14; x < w; x += 10 + rand() * 14) {
    const th = 4 + rand() * 6;
    g.poly([x - 3, b.skyBottom + 1, x, b.skyBottom - th, x + 3, b.skyBottom + 1]).fill(C.grass);
  }
}

/** Soil for a scene layout, sized to the whole world. */
export function drawSoilForLayout(g: Graphics, layout: SceneLayout, seed: number): void {
  drawSoilBackground(g, layout.world.width, layout.world.height, seed, layoutBands(layout));
}

// ---------------------------------------------------------------------------------------------
// Tunnels (lane hollows, junctions, gate arch)
// ---------------------------------------------------------------------------------------------

export interface Chamber {
  col: number;
  lane: number;
  rect: Rect;
  gate: boolean;
}

/** A rounded passage: lane connectors, junction shafts/bands and the entry shaft. */
export interface Passage extends Rect {
  r: number;
}

export interface TunnelGeometry {
  chambers: Chamber[];
  passages: Passage[];
  /** Surface entrance (on the grass top line), when column 0 is included. */
  hole: Point | null;
  /** Line-width scale: 1 at a ~120 px cell. */
  scale: number;
}

/** Inclusive column range; default all seven. */
export interface ColumnRange {
  from: number;
  to: number;
}

const ALL: ColumnRange = { from: 0, to: COLS - 1 };

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Line/decor scale for a layout: 1 at a 120 px cell. */
export function tileScale(layout: SceneLayout): number {
  return clamp(cellMin(layout) / 120, 0.5, 1.6);
}

/** Every carved shape for a layout (or a column range of it). Pure geometry. */
export function tunnelGeometry(layout: SceneLayout, range: ColumnRange = ALL): TunnelGeometry {
  const chambers: Chamber[] = [];
  const passages: Passage[] = [];
  const land = layout.orientation === 'landscape';
  const from = clamp(range.from, 0, COLS - 1);
  const to = clamp(range.to, from, COLS - 1);
  const k = tileScale(layout);

  for (let col = from; col <= to; col++)
    for (let lane = 0; lane < LANES; lane++)
      chambers.push({ col, lane, rect: hollowRect(layout, col, lane), gate: col === GATE_COL });

  // Lane connector from a to b (b is the next column's hollow, or a junction).
  const connect = (a: Rect, b: Rect) => {
    const lip = 6 * k;
    if (land) {
      const h = a.h * 0.52;
      const x0 = a.x + a.w - lip;
      const x1 = b.x + lip;
      passages.push({ x: x0, y: a.y + a.h - h, w: x1 - x0, h, r: h * 0.38 });
    } else {
      const w = a.w * 0.42;
      const y0 = a.y + a.h - lip;
      const y1 = b.y + lip;
      passages.push({ x: a.x + (a.w - w) / 2, y: y0, w, h: y1 - y0, r: w * 0.38 });
    }
  };

  for (let col = from; col < to; col++)
    for (let lane = 0; lane < LANES; lane++) connect(hollowRect(layout, col, lane), hollowRect(layout, col + 1, lane));

  for (const j of layout.junctions) {
    if (j.before <= from || j.before > to) continue;
    passages.push({ ...j, r: Math.min(j.w, j.h) / 2 });
  }

  let hole: Point | null = null;
  if (from === 0) {
    const e = layout.entry;
    passages.push({ ...e, r: Math.min(e.w, e.h) / 2 });
    hole = { x: layout.hole.x, y: layout.surface.skyBottom };
    const shaftW = land ? e.w : layout.laneSize * 0.3;
    if (land) {
      for (let lane = 0; lane < LANES; lane++) {
        const a = hollowRect(layout, 0, lane);
        const h = a.h * 0.52;
        const x0 = e.cx - e.w / 2;
        passages.push({ x: x0, y: a.y + a.h - h, w: a.x + 6 * k - x0, h, r: h * 0.38 });
      }
    } else {
      for (let lane = 0; lane < LANES; lane++) {
        const a = hollowRect(layout, 0, lane);
        const w = a.w * 0.42;
        const y0 = e.cy - e.h / 2;
        passages.push({ x: a.x + (a.w - w) / 2, y: y0, w, h: a.y + 6 * k - y0, r: w * 0.38 });
      }
    }
    // Shaft from the surface hole down through the grass to the entry.
    const top = layout.surface.skyBottom + 2;
    const bottom = land ? layout.surface.grassBottom + shaftW : e.cy;
    passages.push({ x: hole.x - shaftW / 2, y: top, w: shaftW, h: bottom - top, r: shaftW / 2 });
  }

  return { chambers, passages, hole, scale: k };
}

interface ChamberShape {
  pts: Pts;
  /** Height of the arch (gate chambers) or the corner radius. */
  top: number;
  /** Ceiling y at a given x inside the chamber. */
  ceilingAt(x: number): number;
}

/** Chamber outline: rounded rect, or an arched top for the gate column. */
export function chamberShape(ch: Chamber): ChamberShape {
  const { x, y, w, h } = ch.rect;
  if (!ch.gate) {
    const r = Math.min(w, h) * 0.32;
    return {
      pts: roundRectPts(x, y, w, h, r),
      top: r,
      ceilingAt(px) {
        const dx = Math.min(px - x, x + w - px);
        if (dx >= r) return y;
        const d = r - Math.max(0, dx);
        return y + r - Math.sqrt(Math.max(0, r * r - d * d));
      },
    };
  }
  const archH = Math.min(h * 0.58, w * 0.5);
  const rb = Math.min(w, h) * 0.18;
  const cx = x + w / 2;
  const q = Math.PI / 2;
  const pts = [
    ...arcPts(cx, y + archH, w / 2, archH, Math.PI, Math.PI * 2, 28),
    ...arcPts(x + w - rb, y + h - rb, rb, rb, 0, q, 6),
    ...arcPts(x + rb, y + h - rb, rb, rb, q, Math.PI, 6),
  ];
  return {
    pts,
    top: archH,
    ceilingAt(px) {
      const u = clamp((px - cx) / (w / 2), -1, 1);
      return y + archH - archH * Math.sqrt(1 - u * u);
    },
  };
}

/** Scale a polygon about the centre of `r`, then shift it down: used for the inner shadow. */
function insetPts(pts: Pts, r: Rect, d: number): Pts {
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const sx = Math.max(0, 1 - (2 * d) / r.w);
  const sy = Math.max(0, 1 - (1.6 * d) / r.h);
  return pts.map((v, i) => (i % 2 === 0 ? cx + (v - cx) * sx : cy + (v - cy) * sy + d * 0.85));
}

/**
 * Resample a closed polygon every ~`step` px and push each point along its normal by a smooth,
 * seeded wave of ±amp px: hand-dug, lumpy edges that stay identical for the same seed.
 */
export function wobblePts(pts: Pts, amp: number, rand: () => number, step = 6): Pts {
  if (amp <= 0) return pts;
  const n = pts.length / 2;
  const dense: number[] = [];
  for (let i = 0; i < n; i++) {
    const x0 = pts[i * 2]!;
    const y0 = pts[i * 2 + 1]!;
    const x1 = pts[((i + 1) % n) * 2]!;
    const y1 = pts[((i + 1) % n) * 2 + 1]!;
    const segs = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step));
    for (let s = 0; s < segs; s++) dense.push(x0 + ((x1 - x0) * s) / segs, y0 + ((y1 - y0) * s) / segs);
  }
  const m = dense.length / 2;
  const f1 = (Math.PI * 2) / (34 + rand() * 18);
  const f2 = (Math.PI * 2) / (19 + rand() * 9);
  const p1 = rand() * Math.PI * 2;
  const p2 = rand() * Math.PI * 2;
  const out: number[] = [];
  let t = 0;
  for (let i = 0; i < m; i++) {
    const px = dense[((i + m - 1) % m) * 2]!;
    const py = dense[((i + m - 1) % m) * 2 + 1]!;
    const x = dense[i * 2]!;
    const y = dense[i * 2 + 1]!;
    const nx = dense[((i + 1) % m) * 2]!;
    const ny = dense[((i + 1) % m) * 2 + 1]!;
    if (i > 0) t += Math.hypot(x - px, y - py);
    const dx = nx - px;
    const dy = ny - py;
    const len = Math.hypot(dx, dy) || 1;
    const off = amp * (Math.sin(t * f1 + p1) * 0.78 + Math.sin(t * f2 + p2) * 0.22);
    out.push(x + (dy / len) * off, y - (dx / len) * off);
  }
  return out;
}

/** Rim (packed earth) and outline widths at a given scale. */
export function wallWidths(scale: number): { rim: number; ol: number } {
  return { rim: 5.5 * scale, ol: Math.max(1.5, 2.2 * scale) };
}

/**
 * Draw the carved tunnel network onto one Graphics. Call on layout changes only.
 * Passes paint every shape's outline, then its rim, then its floor, so overlapping
 * shapes merge into one hollow with a single outer edge.
 */
export function drawTunnels(g: Graphics, geo: TunnelGeometry, seed = 0, clear = true): void {
  if (clear) g.clear();
  const k = geo.scale;
  const { rim, ol } = wallWidths(k);
  const amp = 1.5 * k;
  const shapes = geo.chambers.map((ch) => {
    const s = chamberShape(ch);
    return { ...s, pts: wobblePts(s.pts, amp, rng(hashSeed(`wall:${seed}:${ch.col}:${ch.lane}`))) };
  });
  const all: Pts[] = [
    ...shapes.map((s) => s.pts),
    ...geo.passages.map((p, i) =>
      wobblePts(roundRectPts(p.x, p.y, p.w, p.h, p.r), amp * 0.7, rng(hashSeed(`pass:${seed}:${i}`))),
    ),
  ];

  for (const pts of all) g.poly(pts).fill(C.outline).stroke({ width: 2 * (rim + ol), color: C.outline, join: 'round' });
  for (const pts of all) g.poly(pts).fill(C.laneWall).stroke({ width: 2 * rim, color: C.laneWall, join: 'round' });
  for (const pts of all) g.poly(pts).fill(C.laneFloor);

  // Inner shadow under each chamber's ceiling and a packed floor line.
  geo.chambers.forEach((ch, i) => {
    const s = shapes[i]!;
    const r = ch.rect;
    g.poly(s.pts).fill({ color: C.laneWall, alpha: 0.32 });
    g.poly(insetPts(s.pts, r, 7 * k)).fill(C.laneFloor);
    const fy = r.y + r.h - 2.5 * k;
    const inset = Math.min(r.w, r.h) * 0.2;
    g.moveTo(r.x + inset, fy)
      .lineTo(r.x + r.w - inset, fy)
      .stroke({ width: 3 * k, color: C.laneWall, alpha: 0.4, cap: 'round' });
    // A few packed-dirt specks on the floor.
    const rand = rng(hashSeed(`floor:${ch.col}:${ch.lane}`));
    for (let n = 0; n < 4; n++) {
      const px = r.x + inset + rand() * (r.w - 2 * inset);
      g.ellipse(px, fy - (2 + rand() * 4) * k, (1.2 + rand()) * k, (0.9 + rand() * 0.6) * k).fill({
        color: C.laneWall,
        alpha: 0.35,
      });
    }
  });

  const pen = new Pen(g, 0, () => 0);
  geo.chambers.forEach((ch, i) => {
    if (ch.gate) drawGateArch(pen, ch, shapes[i]!, k);
  });

  if (geo.hole) drawHole(pen, geo.hole, geo.passages[geo.passages.length - 1]?.w ?? 24 * k, k);
}

/** Stone voussoirs round the gate chamber's arch, with a keystone and two jamb stones per side. */
function drawGateArch(pen: Pen, ch: Chamber, shape: ChamberShape, k: number): void {
  const { x, y, w } = ch.rect;
  const { rim } = wallWidths(k);
  const archH = shape.top;
  const cx = x + w / 2;
  const cy = y + archH;
  const t = 10 * k;
  const rx0 = w / 2 + rim * 0.2;
  const ry0 = archH + rim * 0.2;
  const n = 9;
  const gap = 0.035;
  const style = { fill: C.pebble, outline: Math.max(1.4, 1.8 * k) };
  for (let i = 0; i < n; i++) {
    const a0 = Math.PI + (Math.PI * i) / n + gap;
    const a1 = Math.PI + (Math.PI * (i + 1)) / n - gap;
    const key = i === (n - 1) / 2;
    const tt = key ? t * 1.35 : t;
    const inner = arcPts(cx, cy, rx0, ry0, a0, a1, 4);
    const outer = arcPts(cx, cy, rx0 + tt, ry0 + tt, a1, a0, 4);
    pen.poly([...inner, ...outer], style);
    if (key) pen.dot(cx - 2 * k, cy - ry0 - tt * 0.62, 1.4 * k, C.sky, 0.5);
  }
  // Jamb stones down each side of the arch.
  const jambTop = cy + 1 * k;
  const jambH = Math.max(6 * k, (ch.rect.h - archH) * 0.42);
  for (const side of [-1, 1]) {
    const jx = side < 0 ? x - rim * 0.2 - t : x + w + rim * 0.2;
    pen.roundRect(jx, jambTop, t, jambH, 2.5 * k, style);
    pen.roundRect(jx, jambTop + jambH + 1.5 * k, t, jambH * 0.8, 2.5 * k, style);
  }
}

/** Burrow entrance on the grass: a dark mouth with a little spoil heap beside it. */
function drawHole(pen: Pen, hole: Point, shaftW: number, k: number): void {
  const moundX = hole.x + shaftW * 1.25;
  const rx = shaftW * 0.8;
  const ry = shaftW * 0.42;
  pen.poly(arcPts(moundX, hole.y + 1, rx, ry, Math.PI, Math.PI * 2, 16), { fill: C.soil1, outline: 2 * k });
  pen.dot(moundX - rx * 0.3, hole.y - ry * 0.4, 1.6 * k, C.pebble, 0.9);
  pen.dot(moundX + rx * 0.35, hole.y - ry * 0.25, 1.2 * k, C.soil3, 0.9);
  pen.ellipse(hole.x, hole.y + 2 * k, shaftW * 0.62, 4.5 * k, { fill: C.outline, outline: 0 });
}

// ---------------------------------------------------------------------------------------------
// Decorations (baked parts placed by a seeded RNG per base)
// ---------------------------------------------------------------------------------------------

export interface DecorLayers {
  /** Roots and pebbles in the soil (behind the tunnels). */
  bg: Container;
  /** Footprints on the chamber floors. */
  decals: Container;
  /** Lanterns, ceiling roots and floor pebbles inside the chambers. */
  props: Container;
}

const PEBBLES = ['tile.pebble.a', 'tile.pebble.b', 'tile.pebble.c'] as const;
const ROOTS = ['tile.root.a', 'tile.root.b'] as const;

function pick<T>(list: readonly T[], rand: () => number): T {
  return list[Math.floor(rand() * list.length) % list.length]!;
}

function clearLayer(c: Container): void {
  for (const child of c.removeChildren()) child.destroy({ children: true });
}

const intersects = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * Place roots, pebbles, lanterns and footprints. Choices are seeded per cell, so the same
 * seed always gives the same burrow, in either orientation and for any column range.
 * Clears the given layers first; call on layout changes only.
 */
export function placeDecor(
  kit: ArtKit,
  layout: SceneLayout,
  seed: number,
  layers: DecorLayers,
  range: ColumnRange = ALL,
): void {
  clearLayer(layers.bg);
  clearLayer(layers.decals);
  clearLayer(layers.props);

  const geo = tunnelGeometry(layout, range);
  const k = geo.scale;
  const s = clamp(cellMin(layout) / 125, 0.45, 1.5);
  const { rim, ol } = wallWidths(k);
  const pad = rim + ol + 2;
  const obstacles: Rect[] = [
    ...geo.chambers.map((c) => c.rect),
    ...geo.passages.map((p) => ({ x: p.x, y: p.y, w: p.w, h: p.h })),
  ].map((r) => ({ x: r.x - pad, y: r.y - pad, w: r.w + 2 * pad, h: r.h + 2 * pad }));
  const cellRng = (tag: string, a: number, b = 0) => rng(hashSeed(`${tag}:${seed}:${a}:${b}`));

  const add = (layer: Container, key: string, x: number, y: number, scale: number, flip = false): PartSprite => {
    const sp = kit.sprite(key);
    sp.position.set(x, y);
    sp.scale.set(flip ? -scale : scale, scale);
    layer.addChild(sp);
    return sp;
  };

  // Roots hanging from the grass into the top soil, a couple per column (landscape) or lane (portrait).
  const land = layout.orientation === 'landscape';
  const spans: { id: number; x0: number; x1: number }[] = [];
  if (land) {
    for (let col = range.from; col <= range.to; col++) {
      const c = cellRect(layout, col, 0);
      spans.push({ id: col, x0: c.x, x1: c.x + c.w });
    }
  } else {
    for (let lane = 0; lane < LANES; lane++) {
      const c = cellRect(layout, 0, lane);
      spans.push({ id: lane, x0: c.x, x1: c.x + c.w });
    }
  }
  const holeX = geo.hole?.x ?? -1e9;
  for (const sp of spans) {
    const rand = cellRng('root', sp.id);
    const count = 1 + Math.floor(rand() * 2.2);
    for (let i = 0; i < count; i++) {
      const x = sp.x0 + (0.1 + rand() * 0.8) * (sp.x1 - sp.x0);
      const key = pick(ROOTS, rand);
      const sc = s * (0.8 + rand() * 0.45);
      const flip = rand() < 0.5;
      if (Math.abs(x - holeX) < 40 * s) continue;
      add(layers.bg, key, x, layout.surface.grassBottom - 2, sc, flip);
    }
  }

  // Pebbles lodged in the soil walls, kept clear of every hollow.
  for (let col = range.from; col <= range.to; col++) {
    for (let lane = 0; lane < LANES; lane++) {
      const rand = cellRng('soilpebble', col, lane);
      const c = cellRect(layout, col, lane);
      const want = rand() < 0.75 ? 1 : 0;
      let placed = 0;
      for (let tries = 0; tries < 8 && placed < want; tries++) {
        const x = c.x + rand() * c.w;
        const y = c.y + rand() * (c.h + 10);
        const sc = s * (0.7 + rand() * 0.5);
        const box = { x: x - 10 * sc, y: y - 10 * sc, w: 20 * sc, h: 10 * sc };
        if (obstacles.some((o) => intersects(o, box))) continue;
        add(layers.bg, pick(PEBBLES, rand), x, y, sc, rand() < 0.5).alpha = 0.9;
        placed++;
      }
    }
  }

  // Inside the chambers: one lantern per column (most columns), ceiling roots, floor pebbles, footprints.
  for (let col = range.from; col <= range.to; col++) {
    const rand = cellRng('lantern', col);
    const lane = Math.floor(rand() * LANES) % LANES;
    const lit = col === GATE_COL || rand() < 0.65;
    const side = rand() < 0.5 ? 0.22 : 0.78;
    if (!lit) continue;
    const ch = geo.chambers.find((c) => c.col === col && c.lane === lane);
    if (!ch) continue;
    const shape = chamberShape(ch);
    const x = ch.rect.x + ch.rect.w * side;
    const y = shape.ceilingAt(x) - 1;
    const ls = s * 0.9;
    const glow = add(layers.props, 'tile.lantern.glow', x, y + LANTERN_GLOW_Y * ls, ls * 1.1);
    glow.alpha = 0.75;
    add(layers.props, 'tile.lantern', x, y, ls);
  }

  for (const ch of geo.chambers) {
    const rand = cellRng('chamber', ch.col, ch.lane);
    const shape = chamberShape(ch);
    const r = ch.rect;
    if (rand() < 0.4) {
      const x = r.x + r.w * (rand() < 0.5 ? 0.38 : 0.62);
      add(layers.props, pick(ROOTS, rand), x, shape.ceilingAt(x) - 2, s * (0.45 + rand() * 0.2), rand() < 0.5);
    }
    if (rand() < 0.55) {
      const left = rand() < 0.5;
      const x = r.x + r.w * (left ? 0.12 + rand() * 0.08 : 0.8 + rand() * 0.08);
      add(layers.props, pick(PEBBLES, rand), x, r.y + r.h - 1.5 * k, s * (0.6 + rand() * 0.3), left);
    }
    if (!ch.gate && rand() < 0.3) {
      const steps = 4 + Math.floor(rand() * 3);
      const x0 = r.x + r.w * 0.18;
      const dx = (r.w * 0.64) / (steps - 1);
      const fy = r.y + r.h - 6 * k;
      for (let i = 0; i < steps; i++) {
        const fp = add(layers.decals, 'decal.footprint', x0 + i * dx, fy + (i % 2 === 0 ? -2.2 : 2.2) * k, s);
        fp.rotation = Math.PI / 2;
        fp.scale.y *= 0.8;
      }
    }
  }
}
