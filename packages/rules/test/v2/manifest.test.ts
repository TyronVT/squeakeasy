import { describe, expect, it } from 'vitest';
import {
  budgetFor,
  budgetOf,
  crewAllowed,
  effectiveLayout,
  emptyManifest,
  layoutMatches,
  manifestOf,
  manifestProblem,
  unlockedElements,
  unlockedKinds,
} from '../../src/v2';
import { C, P, PLAIN, R, lay, T, raid } from './helpers';

const rigged = lay([P('spike', 0), P('grate', 1), P('grate', 2), P('guardFrost', 3), P('empty'), P('axe', 0)], 2);
const m = { ...emptyManifest(), spike: 1, grate: 2, guardFrost: 1, axe: 1 };

describe('manifest', () => {
  it('counts each piece kind', () => {
    expect(manifestOf(rigged)).toEqual(m);
    expect(layoutMatches(rigged, m)).toBe(true);
  });

  it('budget: spike 1, element hazards 2, guards 3', () => {
    expect(budgetOf(m, T)).toBe(1 + 4 + 3 + 2);
    expect(budgetFor(0, T)).toBe(10);
    expect(budgetFor(3, T)).toBe(13);
  });

  it('plaintext checks: forks, budget, unlocks', () => {
    const levels = { kinds: 3, budget: 0 };
    expect(manifestProblem(m, levels, T)).toBeNull();
    expect(manifestProblem({ ...m, spike: 2 }, levels, T)).toMatch(/budget/);
    expect(manifestProblem({ ...m, spike: 2 }, { kinds: 3, budget: 1 }, T)).toBeNull();
    expect(manifestProblem({ ...emptyManifest(), spike: 7 }, levels, T)).toMatch(/forks/);
    expect(manifestProblem(m, { kinds: 1, budget: 0 }, T)).toMatch(/locked/);
    expect(manifestProblem({ ...emptyManifest(), spike: -1 }, levels, T)).toMatch(/whole/);
  });

  it('unlocks are cumulative', () => {
    expect(unlockedKinds(0)).toEqual(['spike', 'grate']);
    expect(unlockedKinds(2)).toEqual(['spike', 'grate', 'axe', 'vent']);
    expect(unlockedKinds(3)).toHaveLength(7);
    expect(unlockedElements(0)).toEqual(['plain', 'ember']);
    expect(crewAllowed(C('plain', 'ember', 'ember'), 0)).toBe(true);
    expect(crewAllowed(C('plain', 'ember', 'frost'), 1)).toBe(false);
    expect(crewAllowed(C('plain', 'ember', 'frost'), 2)).toBe(true);
  });

  it('a layout that does not match its manifest defends nothing (vault lane kept)', () => {
    const lie = { ...m, spike: 0, grate: 3 };
    expect(layoutMatches(rigged, lie)).toBe(false);
    const eff = effectiveLayout(rigged, lie);
    expect(eff.forks.every((f) => f.kind === 'empty')).toBe(true);
    expect(eff.vault).toBe(2);
    const o = raid(R(0, 1, 2, 3, 0, 0, 2), PLAIN, eff, 800, 800);
    expect(o.stars).toBe(3);
    expect(effectiveLayout(rigged, m)).toBe(rigged);
  });
});
