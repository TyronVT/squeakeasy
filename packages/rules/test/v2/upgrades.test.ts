// The v2 upgrade tracks (docs/PIVOT.md §2.7): options, never raw numbers. The mock, the web app and the
// contract all read these tables (apps/web/src/client/upgrades.parity.test.ts and the contract suite's
// "pure rules" test check them against this one).
import { describe, expect, it } from 'vitest';
import {
  budgetFor,
  CREW_UNLOCKS,
  crewAllowed,
  GUARD_UNLOCK_COST,
  KIND_UNLOCKS,
  PLACED_KINDS,
  RIG_BUDGET,
  UPGRADE_KEYS,
  UPGRADES,
  unlockedElements,
  unlockedKinds,
  whiskerCap,
  WHISKERS_MAX,
} from '../../src/v2';

describe('v2 upgrade tracks', () => {
  it('has the seven v2 keys in contract order; trap and hp are gone', () => {
    expect(UPGRADE_KEYS).toEqual(['cap', 'prod', 'slot', 'kinds', 'crew', 'budget', 'nose']);
    expect(UPGRADE_KEYS).not.toContain('trap');
    expect(UPGRADE_KEYS).not.toContain('hp');
  });

  it('kinds: spike + ember grate, then the axe, the frost vent, then guards', () => {
    expect(UPGRADES.kinds.max).toBe(3);
    expect(unlockedKinds(0)).toEqual(['spike', 'grate']);
    expect(unlockedKinds(1)).toEqual(['spike', 'grate', 'axe']);
    expect(unlockedKinds(2)).toEqual(['spike', 'grate', 'axe', 'vent']);
    expect([...unlockedKinds(UPGRADES.kinds.max)].sort()).toEqual([...PLACED_KINDS].sort());
    // Every piece is unlocked exactly once.
    expect(KIND_UNLOCKS.flat()).toHaveLength(PLACED_KINDS.length);
  });

  it('kinds: the level that unlocks guards costs GUARD_UNLOCK_COST (1,500 gold); the others keep 300 a level', () => {
    expect(GUARD_UNLOCK_COST).toBe(1500);
    const last = UPGRADES.kinds.max - 1;
    expect(KIND_UNLOCKS[last + 1]).toEqual(['guardEmber', 'guardIron', 'guardFrost']);
    expect(UPGRADES.kinds.cost(last)).toBe(1500);
    expect([0, 1, 2].map((l) => UPGRADES.kinds.cost(l))).toEqual([300, 600, 1500]);
    // Times keep the track's step.
    expect(UPGRADES.kinds.minutes(last)).toBe(270);
  });

  it('crew: plain + ember, then iron, then frost', () => {
    expect(UPGRADES.crew.max).toBe(2);
    expect(unlockedElements(0)).toEqual(['plain', 'ember']);
    expect(unlockedElements(1)).toEqual(['plain', 'ember', 'iron']);
    expect(unlockedElements(2)).toEqual(['plain', 'ember', 'iron', 'frost']);
    expect(CREW_UNLOCKS.flat()).toHaveLength(4);
    expect(crewAllowed(['iron', 'plain', 'plain'], 0)).toBe(false);
    expect(crewAllowed(['iron', 'plain', 'plain'], 1)).toBe(true);
  });

  it('budget: +1 rig point per level, three levels', () => {
    expect(UPGRADES.budget.max).toBe(3);
    for (let l = 0; l <= UPGRADES.budget.max; l++) expect(budgetFor(l)).toBe(RIG_BUDGET + l);
  });

  it('nose: +1 whisker per level, two levels (3 → 5)', () => {
    expect(UPGRADES.nose.max).toBe(2);
    expect(whiskerCap(0)).toBe(WHISKERS_MAX);
    expect(whiskerCap(UPGRADES.nose.max)).toBe(WHISKERS_MAX + 2);
  });

  it('every buyable level has a positive whole cost and time that never drop as the level rises', () => {
    for (const k of UPGRADE_KEYS) {
      const u = UPGRADES[k];
      for (let l = 0; l < u.max; l++) {
        expect(Number.isInteger(u.cost(l)) && u.cost(l) > 0, `${k} ${l} cost`).toBe(true);
        expect(Number.isInteger(u.minutes(l)) && u.minutes(l) > 0, `${k} ${l} minutes`).toBe(true);
        if (l > 0) {
          expect(u.cost(l), `${k} ${l} cost`).toBeGreaterThanOrEqual(u.cost(l - 1));
          expect(u.minutes(l), `${k} ${l} minutes`).toBeGreaterThanOrEqual(u.minutes(l - 1));
        }
      }
    }
  });
});
