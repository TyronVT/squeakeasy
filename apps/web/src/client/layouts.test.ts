import { describe, expect, it } from 'vitest';
import { budgetOf, layoutMatches, manifestOf, manifestProblem, PLACED_KINDS, unlockedKinds, type Lane } from '@squeakeasy/rules/v2';
import { lanesOf, LAYOUT_STYLES, layoutFromLanes, manifestText, randomRig, sameLayout, withLanes } from './layouts';

/** Seeded mulberry32. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('v2 layout helpers', () => {
  it('converts lanes to spikes and back, keeping kinds on a lane change', () => {
    const lanes = [0, 1, 2, 3, 0, 1, 2] as Lane[];
    const l = layoutFromLanes(lanes);
    expect(l.forks.every((f) => f.kind === 'spike')).toBe(true);
    expect(lanesOf(l)).toEqual(lanes);
    const mixed = layoutFromLanes(lanes, ['empty', 'grate', 'axe', 'vent', 'guardIron', 'spike']);
    expect(mixed.forks[0]).toEqual({ kind: 'empty', lane: 0 });
    const moved = withLanes(mixed, [3, 3, 3, 3, 3, 3, 0] as Lane[]);
    expect(moved.forks.map((f) => f.kind)).toEqual(mixed.forks.map((f) => f.kind));
    expect(moved.vault).toBe(0);
    expect(sameLayout(mixed, mixed)).toBe(true);
    expect(sameLayout(mixed, moved)).toBe(false);
  });

  it('random rigs are always valid at their levels and budget, in every style', () => {
    const r = rng(7);
    for (const style of LAYOUT_STYLES) {
      for (let kinds = 0; kinds <= 3; kinds++) {
        for (const budget of [4, 8, 12, 15]) {
          for (let i = 0; i < 50; i++) {
            const { layout, manifest } = randomRig(r, { kinds, budget: 0 }, style, budget);
            expect(layoutMatches(layout, manifest)).toBe(true);
            expect(budgetOf(manifest)).toBeLessThanOrEqual(budget);
            const allowed = unlockedKinds(kinds);
            for (const k of PLACED_KINDS) if (manifest[k] > 0) expect(allowed).toContain(k);
            if (budget <= 12) expect(manifestProblem(manifest, { kinds, budget: 0 })).toBeNull();
          }
        }
      }
    }
  });

  it('the guards style places guards once they are unlocked', () => {
    const r = rng(11);
    const { manifest } = randomRig(r, { kinds: 3, budget: 0 }, 'guards');
    expect(manifest.guardEmber + manifest.guardIron + manifest.guardFrost).toBeGreaterThan(0);
  });

  it('writes a short public manifest line', () => {
    const l = layoutFromLanes([0, 1, 2, 3, 0, 1, 2] as Lane[], ['spike', 'spike', 'grate', 'empty', 'empty', 'empty']);
    expect(manifestText(manifestOf(l))).toBe('2 spike, 1 grate · 4 pts');
  });
});
