import { describe, expect, it } from 'vitest';
import { portraitWorldHeight } from '@/ui/scene/usePortraitStageHeight';
import {
  COLS,
  GATE_COL,
  GATE_SCALE,
  LANES,
  cellRect,
  computeLayout,
  floorPoint,
  hollowRect,
  orientationFor,
  type Rect,
  type SceneLayout,
} from './layout';

const EPS = 1e-6;

function allCells(l: SceneLayout): { col: number; lane: number; r: Rect }[] {
  const out: { col: number; lane: number; r: Rect }[] = [];
  for (let col = 0; col < COLS; col++)
    for (let lane = 0; lane < LANES; lane++) out.push({ col, lane, r: cellRect(l, col, lane) });
  return out;
}

function overlapArea(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

const inside = (inner: Rect, outer: Rect) =>
  inner.x >= outer.x - EPS &&
  inner.y >= outer.y - EPS &&
  inner.x + inner.w <= outer.x + outer.w + EPS &&
  inner.y + inner.h <= outer.y + outer.h + EPS;

const SIZES: [number, number][] = [
  [1280, 800],
  [1242, 560], // /burrow stage at a 1280 x 800 window
  [1920, 1080],
  [2560, 900],
  [800, 450],
  [375, 812],
  [337, 568],
  [390, 844],
  [768, 1024],
  [700, 400],
];

describe('orientation', () => {
  it('is landscape only when width >= 720 and width > height', () => {
    expect(computeLayout(1280, 800).orientation).toBe('landscape');
    expect(computeLayout(720, 500).orientation).toBe('landscape');
    expect(computeLayout(375, 812).orientation).toBe('portrait');
    expect(computeLayout(700, 400).orientation).toBe('portrait'); // too narrow
    expect(computeLayout(800, 900).orientation).toBe('portrait'); // taller than wide
    expect(orientationFor(900, 900)).toBe('portrait');
  });
});

describe.each(SIZES)('layout %i x %i', (w, h) => {
  const l = computeLayout(w, h);
  const cells = allCells(l);

  it('keeps the world at least the viewport size, same width', () => {
    expect(l.world.width).toBe(w);
    expect(l.world.height).toBeGreaterThanOrEqual(h);
    if (l.orientation === 'landscape') expect(l.world.height).toBe(h);
  });

  it('puts every cell inside the world, inside the margins and below the surface band', () => {
    const area = {
      x: l.margin,
      y: l.surface.grassBottom,
      w: l.world.width - 2 * l.margin,
      h: l.world.height - l.surface.grassBottom - l.margin,
    };
    for (const { r } of cells) {
      expect(inside(r, area)).toBe(true);
      expect(inside(r, l.grid)).toBe(true);
    }
    expect(l.surface.skyBottom).toBeGreaterThan(0);
    expect(l.surface.grassBottom).toBeGreaterThan(l.surface.skyBottom);
    expect(l.grid.y).toBeGreaterThan(l.surface.grassBottom);
  });

  it('never overlaps two cells, and the cells tile the grid', () => {
    let sum = 0;
    for (let i = 0; i < cells.length; i++) {
      sum += cells[i]!.r.w * cells[i]!.r.h;
      for (let j = i + 1; j < cells.length; j++) expect(overlapArea(cells[i]!.r, cells[j]!.r)).toBeLessThan(EPS);
    }
    expect(sum).toBeCloseTo(l.grid.w * l.grid.h, 3);
  });

  it('makes the gate column 1.15x a fork column along the column axis', () => {
    const fork = cellRect(l, 0, 0);
    const gate = cellRect(l, GATE_COL, 0);
    if (l.orientation === 'landscape') {
      expect(gate.w / fork.w).toBeCloseTo(GATE_SCALE, 6);
      expect(gate.h).toBeCloseTo(fork.h, 6);
    } else {
      expect(gate.h / fork.h).toBeCloseTo(GATE_SCALE, 6);
      expect(gate.w).toBeCloseTo(fork.w, 6);
    }
  });

  it('runs columns and lanes along the right axes', () => {
    const a = cellRect(l, 0, 0);
    const nextCol = cellRect(l, 1, 0);
    const nextLane = cellRect(l, 0, 1);
    if (l.orientation === 'landscape') {
      expect(nextCol.x).toBeCloseTo(a.x + a.w, 6);
      expect(nextLane.y).toBeCloseTo(a.y + a.h, 6);
    } else {
      expect(nextCol.y).toBeCloseTo(a.y + a.h, 6);
      expect(nextLane.x).toBeCloseTo(a.x + a.w, 6);
    }
  });

  it('places junctions on column boundaries, inside the world', () => {
    expect(l.junctions).toHaveLength(COLS - 1);
    l.junctions.forEach((j, i) => {
      const a = cellRect(l, i, 0);
      const b = cellRect(l, i + 1, 0);
      expect(j.before).toBe(i + 1);
      if (l.orientation === 'landscape') {
        expect(j.cx).toBeCloseTo(a.x + a.w, 6);
        expect(j.cx).toBeCloseTo(b.x, 6);
      } else {
        expect(j.cy).toBeCloseTo(a.y + a.h, 6);
        expect(j.cy).toBeCloseTo(b.y, 6);
      }
      expect(inside(j, { x: 0, y: 0, w: l.world.width, h: l.world.height })).toBe(true);
    });
    expect(inside(l.entry, { x: 0, y: 0, w: l.world.width, h: l.world.height })).toBe(true);
    expect(l.hole.y).toBe(l.surface.grassBottom);
  });

  it('keeps hollows and floor points inside their cells', () => {
    for (const { col, lane, r } of cells) {
      const hollow = hollowRect(l, col, lane);
      expect(inside(hollow, r)).toBe(true);
      const f = floorPoint(l, col, lane);
      expect(f.x).toBeGreaterThan(r.x);
      expect(f.x).toBeLessThan(r.x + r.w);
      expect(f.y).toBeLessThanOrEqual(r.y + r.h);
    }
  });

  it('orders the strata down to bedrock below the grid', () => {
    const [s2, s3, rock] = l.strata;
    expect(s2).toBeGreaterThan(l.surface.grassBottom);
    expect(s3).toBeGreaterThan(s2);
    expect(rock).toBeGreaterThanOrEqual(l.grid.y + l.grid.h);
    expect(rock).toBeLessThan(l.world.height - 8);
  });
});

describe('sizes', () => {
  it('gives ~170 x 125 cells at 1280 x 800 landscape', () => {
    const l = computeLayout(1280, 800);
    const c = cellRect(l, 0, 0);
    expect(c.w).toBeGreaterThan(160);
    expect(c.w).toBeLessThan(180);
    expect(c.h).toBeGreaterThan(110);
    expect(c.h).toBeLessThan(135);
    expect(l.grid.x).toBeCloseTo(24, 6);
    expect(l.grid.x + l.grid.w).toBeCloseTo(1280 - 24, 6);
  });

  it('fits the /burrow stage (1242 x 560) without exceeding the viewport', () => {
    const l = computeLayout(1242, 560);
    expect(l.world.height).toBe(560);
    expect(l.grid.y + l.grid.h).toBeLessThanOrEqual(560 - 24);
    expect(cellRect(l, 0, 0).h).toBeGreaterThan(95);
  });

  it('gives 85-95 px lanes at 375 x 812 portrait, columns digging down', () => {
    const l = computeLayout(375, 812);
    const c = cellRect(l, 0, 0);
    expect(c.w).toBeGreaterThanOrEqual(85);
    expect(c.w).toBeLessThanOrEqual(95);
    expect(c.h).toBeGreaterThan(c.w); // fork rows a bit taller than lanes are wide
    expect(cellRect(l, GATE_COL, 0).y).toBeGreaterThan(cellRect(l, 0, 0).y);
    expect(l.world.height).toBeGreaterThan(812); // world taller than the viewport: camera follows (M6)
  });

  it('caps cell width on very wide screens and centres the grid', () => {
    const l = computeLayout(3840, 1200);
    expect(cellRect(l, 0, 0).w).toBeLessThanOrEqual(260);
    expect(l.grid.x).toBeCloseTo(3840 - (l.grid.x + l.grid.w), 6);
  });

  it('is deterministic', () => {
    expect(computeLayout(1280, 800)).toEqual(computeLayout(1280, 800));
  });
});

describe('cellRect', () => {
  it('rejects out-of-range cells', () => {
    const l = computeLayout(1280, 800);
    expect(() => cellRect(l, -1, 0)).toThrow(RangeError);
    expect(() => cellRect(l, COLS, 0)).toThrow(RangeError);
    expect(() => cellRect(l, 0, LANES)).toThrow(RangeError);
    expect(() => cellRect(l, 0.5, 0)).toThrow(RangeError);
  });
});


describe('portrait stage height (M6)', () => {
  it('fits the whole portrait world at scale 1, landscape gets none', () => {
    for (const w of [320, 360, 375, 390, 430, 600, 719]) {
      const h = portraitWorldHeight(w)!;
      const l = computeLayout(w, h);
      expect(l.orientation).toBe('portrait');
      expect(l.world.height).toBeLessThanOrEqual(h);
      expect(l.grid.y + l.grid.h).toBeLessThan(h);
    }
    expect(portraitWorldHeight(720)).toBeNull();
    expect(portraitWorldHeight(0)).toBeNull();
  });
});
