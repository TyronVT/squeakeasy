import { describe, expect, it } from 'vitest';
import type { Graphics } from 'pixi.js';
import { Pen } from '@/art/pen';
import { boundsOf, type Pts } from '@/art/shapes';
import { HAZARD_KINDS, HAZARD_STATES } from '@/art/v2/contracts';
import { packAParts } from './parts';
import {
  HZ_GEO,
  VENT_CRYSTALS,
  axeBackY,
  axeBladePts,
  bladePts,
  crescentPts,
  crystalPts,
  fanAngles,
  flamePts,
  frozenIcicleAnchor,
  isElementHazard,
  lowestPoint,
  pendulumKeys,
  rotatePts,
  starPts,
  validHazardStates,
} from './geo';

const finite = (pts: Pts) => pts.every((v) => Number.isFinite(v));

describe('validHazardStates', () => {
  it('gives element hazards every state and the spike no countered look', () => {
    for (const kind of HAZARD_KINDS) {
      const states = validHazardStates(kind);
      if (isElementHazard(kind)) expect(states).toEqual(HAZARD_STATES);
      else expect(states).toEqual(['sealed', 'armed', 'triggered']);
    }
  });
});

describe('flamePts', () => {
  it('sits on its base and points up to a single tip', () => {
    const pts = flamePts(10, -5, 16, 40, 3);
    expect(finite(pts)).toBe(true);
    const b = boundsOf(pts);
    expect(b.maxY).toBeCloseTo(-5, 5);
    expect(b.minY).toBeCloseTo(-45, 5);
    expect(b.minX).toBeGreaterThanOrEqual(10 - 8 - 1e-9);
    expect(b.maxX).toBeLessThanOrEqual(10 + 8 + 1e-9);
    // The highest point is the leaning tip.
    const i = pts.findIndex((v, k) => k % 2 === 1 && v === b.minY);
    expect(pts[i - 1]).toBeCloseTo(13, 5);
  });
});

describe('crescentPts', () => {
  const r = 30, d = 12, cy = 10;
  const pts = crescentPts(0, cy, r, d, 0, Math.PI, 20);

  it('stays inside the ring between r - d and r', () => {
    for (let i = 0; i < pts.length; i += 2) {
      const dist = Math.hypot(pts[i]!, pts[i + 1]! - cy);
      expect(dist).toBeLessThanOrEqual(r + 1e-9);
      expect(dist).toBeGreaterThanOrEqual(r - d - 1e-9);
    }
  });

  it('is d thick in the middle and sharp at the tips', () => {
    const b = boundsOf(pts);
    expect(b.maxY).toBeCloseTo(cy + r, 5);
    // The inner edge's lowest middle point is r - d below the centre.
    const inner = pts.slice(21 * 2);
    expect(Math.max(...inner.filter((_, k) => k % 2 === 1))).toBeCloseTo(cy + r - d, 5);
    // Outer and inner edges share the tips (no flat ends): 21 outer + 19 inner points.
    expect(pts.length).toBe((21 + 19) * 2);
  });
});

describe('bladePts', () => {
  it('has its cutting edge at the bottom and a back edge sagging between the tips', () => {
    const r = 30, cy = 5, a0 = 0.1 * Math.PI, a1 = 0.9 * Math.PI, sag = 6;
    const pts = bladePts(0, cy, r, a0, a1, sag);
    expect(finite(pts)).toBe(true);
    const b = boundsOf(pts);
    expect(b.maxY).toBeCloseTo(cy + r, 5);
    expect(b.minY).toBeCloseTo(cy + r * Math.sin(a0), 5);
    expect(b.maxX).toBeCloseTo(r * Math.cos(a0), 5);
    // The back edge dips (almost exactly) `sag` below the chord in the middle, never more.
    const chord = cy + r * Math.sin(a0);
    const backYs = pts.slice(29 * 2).filter((_, k) => k % 2 === 1);
    expect(backYs.length).toBeGreaterThan(3);
    expect(Math.max(...backYs)).toBeLessThanOrEqual(chord + sag + 1e-9);
    expect(Math.max(...backYs)).toBeGreaterThan(chord + sag * 0.95);
  });

  it('puts the axe collar on the blade back', () => {
    const { cy, r, a0, sag } = HZ_GEO.axe.blade;
    expect(axeBackY()).toBeCloseTo(cy + r * Math.sin(a0) + sag, 5);
    expect(axeBackY()).toBeLessThan(lowestPoint(axeBladePts(), 0).y);
  });
});

describe('crystalPts', () => {
  it('points straight up at angle 0 and leans toward +x for positive angles', () => {
    const up = crystalPts(0, 0, 0, 20, 8);
    expect(boundsOf(up).minY).toBeCloseTo(-20, 5);
    expect(up[4]).toBeCloseTo(0, 5);
    const lean = crystalPts(0, 0, Math.PI / 2, 20, 8);
    expect(lean[4]).toBeCloseTo(20, 5);
    expect(lean[5]).toBeCloseTo(0, 5);
  });
});

describe('fanAngles and starPts', () => {
  it('spreads angles symmetrically', () => {
    const a = fanAngles(5, 2);
    expect(a).toHaveLength(5);
    expect(a[0]).toBeCloseTo(-1);
    expect(a[2]).toBeCloseTo(0);
    expect(a[4]).toBeCloseTo(1);
    expect(fanAngles(1, 2)).toEqual([0]);
  });

  it('makes a star with 2n points, first straight up', () => {
    const s = starPts(6, 4, 2);
    expect(s).toHaveLength(24);
    expect(s[0]).toBeCloseTo(0);
    expect(s[1]).toBeCloseTo(-4);
  });

  it('fans the vent crystals with the tallest in the middle', () => {
    expect(VENT_CRYSTALS).toHaveLength(5);
    const lens = VENT_CRYSTALS.map((c) => c.len);
    expect(Math.max(...lens)).toBe(lens[2]);
  });
});

describe('pendulumKeys', () => {
  it('alternates sides, decays and comes to rest', () => {
    const k = pendulumKeys(-1, 0.7, 4);
    expect(k).toHaveLength(5);
    expect(k.at(-1)).toBe(0);
    for (let i = 0; i < 4; i++) {
      expect(Math.sign(k[i]!)).toBe(i % 2 === 0 ? 1 : -1);
      if (i > 0) expect(Math.abs(k[i]!)).toBeLessThan(Math.abs(k[i - 1]!));
    }
    expect(Math.abs(k[0]!)).toBeLessThan(1);
  });
});

describe('rotatePts and the frozen axe', () => {
  it('rotates clockwise on screen for positive angles (Pixi convention)', () => {
    const [x, y] = rotatePts([0, 10], Math.PI / 2);
    expect(x).toBeCloseTo(-10);
    expect(y).toBeCloseTo(0);
  });

  it('finds the blade bottom at rest, and a lower-left point when frozen', () => {
    const blade = axeBladePts();
    const rest = lowestPoint(blade, 0);
    expect(rest.x).toBeCloseTo(0, 5);
    expect(rest.y).toBeCloseTo(HZ_GEO.axe.blade.cy + HZ_GEO.axe.blade.r, 5);
    const a = frozenIcicleAnchor();
    expect(a.x).toBeLessThan(0);
    expect(a.y).toBeLessThan(rest.y);
    // The frozen blade still hangs above the floor.
    expect(HZ_GEO.axe.pivotY + a.y).toBeLessThan(-10);
  });

  it('keeps the swinging blade inside the cell at full pull-back', () => {
    const swung = rotatePts(axeBladePts(), -HZ_GEO.axe.pullBack);
    const b = boundsOf(swung);
    expect(b.maxX).toBeLessThan(75);
    expect(HZ_GEO.axe.pivotY + b.maxY).toBeLessThan(0);
  });
});

/** Graphics stand-in that records every coordinate a part draws. */
function recordingPen(): { pen: Pen; pts: number[] } {
  const pts: number[] = [];
  const g = {
    poly(p: number[]) {
      pts.push(...p);
      return g;
    },
    moveTo(x: number, y: number) {
      pts.push(x, y);
      return g;
    },
    lineTo(x: number, y: number) {
      pts.push(x, y);
      return g;
    },
    circle(x: number, y: number, r: number) {
      pts.push(x - r, y - r, x + r, y + r);
      return g;
    },
    fill: () => g,
    stroke: () => g,
  };
  return { pen: new Pen(g as unknown as Graphics, 0.8, () => 0.25), pts };
}

describe('pack A parts', () => {
  it('uses unique keys namespaced "hz."', () => {
    const keys = packAParts.map((p) => p.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of keys) expect(k).toMatch(/^hz\./);
  });

  for (const def of packAParts) {
    it(`${def.key} draws finite geometry inside the cell`, () => {
      const { pen, pts } = recordingPen();
      def.draw(pen);
      expect(pts.length).toBeGreaterThan(0);
      expect(finite(pts)).toBe(true);
      const b = boundsOf(pts);
      expect(b.minX).toBeGreaterThan(-80);
      expect(b.maxX).toBeLessThan(80);
      expect(b.minY).toBeGreaterThan(-115);
      expect(b.maxY).toBeLessThan(80);
    });
  }
});
