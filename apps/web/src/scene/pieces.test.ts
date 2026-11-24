import { describe, expect, it } from 'vitest';
import { covers, type Lane } from '@squeakeasy/rules/v2';
import { computeLayout, floorPoint } from './layout';
import { guardLanes, isGuardKind, pieceAnchor } from './pieces';

describe('scene pieces', () => {
  it('guard lanes match the rules', () => {
    for (const lane of [0, 1, 2, 3] as Lane[]) {
      const lanes = guardLanes(lane);
      for (const l of [0, 1, 2, 3] as Lane[]) expect(lanes.includes(l)).toBe(covers({ kind: 'guardIron', lane }, l));
    }
    expect(isGuardKind('guardFrost')).toBe(true);
    expect(isGuardKind('axe')).toBe(false);
  });

  it('hazards stand on their lane, guards between their two lanes, a wrapping guard on its own', () => {
    for (const [w, h] of [
      [1280, 800],
      [390, 800],
    ] as const) {
      const layout = computeLayout(w, h);
      expect(pieceAnchor(layout, 2, { kind: 'vent', lane: 1 })).toEqual({ ...floorPoint(layout, 2, 1), wraps: false });
      const g = pieceAnchor(layout, 2, { kind: 'guardEmber', lane: 1 });
      const a = floorPoint(layout, 2, 1);
      const b = floorPoint(layout, 2, 2);
      expect(g).toEqual({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, wraps: false });
      expect(pieceAnchor(layout, 2, { kind: 'guardEmber', lane: 3 })).toEqual({ ...floorPoint(layout, 2, 3), wraps: true });
    }
  });
});
