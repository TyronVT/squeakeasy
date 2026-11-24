import { describe, expect, it } from 'vitest';
import { emptyManifest, PLACED_KINDS } from '@squeakeasy/rules/v2';
import {
  budgetLabel,
  canSpend,
  elementLockReason,
  laneLabel,
  leadsLabel,
  leadsSpoken,
  manifestEntries,
  manifestSummary,
  pieceLockReason,
  spanLabel,
  spanSpoken,
  splitPips,
  whiskerLabel,
  whiskerStrands,
} from './logic';

describe('splitPips', () => {
  it('puts used, then pending, then free', () => {
    const s = splitPips(7, 12, 2);
    expect(s.pips).toEqual([...Array(7).fill('used'), 'pending', 'pending', 'free', 'free', 'free']);
    expect(s).toMatchObject({ used: 7, pending: 2, free: 3, over: 0 });
  });

  it('always has total pips while it fits', () => {
    for (let t = 0; t <= 15; t++)
      for (let u = 0; u <= t; u++)
        for (let p = 0; p <= t - u; p++) expect(splitPips(u, t, p).pips).toHaveLength(t);
  });

  it('shows an overspend past the strip instead of hiding it', () => {
    const s = splitPips(11, 12, 3);
    expect(s.pips.slice(0, 11).every((k) => k === 'used')).toBe(true);
    expect(s.pips[11]).toBe('pending');
    expect(s.pips.slice(12)).toEqual(['over', 'over']);
    expect(s.over).toBe(2);
  });

  it('clamps junk input', () => {
    expect(splitPips(-3, 4, Number.NaN).pips).toEqual(['free', 'free', 'free', 'free']);
    expect(splitPips(2.9, 3).pips).toEqual(['used', 'used', 'free']);
  });
});

describe('budgetLabel', () => {
  it('reads "Budget 7 of 12"', () => {
    expect(budgetLabel(7, 12)).toBe('Budget 7 of 12');
  });
  it('mentions the preview and the overspend', () => {
    expect(budgetLabel(7, 12, 2)).toBe('Budget 7 of 12, this piece adds 2');
    expect(budgetLabel(11, 12, 3)).toBe('Budget 11 of 12, this piece adds 3, 2 over');
  });
});

describe('whiskers', () => {
  it('takes the spend preview off the right end', () => {
    expect(whiskerStrands(3, 3, 1)).toEqual(['have', 'have', 'spend']);
    expect(whiskerStrands(2, 3, 2)).toEqual(['spend', 'spend', 'empty']);
    expect(whiskerStrands(3, 3)).toEqual(['have', 'have', 'have']);
  });

  it('marks what the question needs but you do not have', () => {
    expect(whiskerStrands(1, 3, 2)).toEqual(['spend', 'short', 'empty']);
    expect(whiskerStrands(0, 3, 2)).toEqual(['short', 'short', 'empty']);
    expect(canSpend(1, 2)).toBe(false);
    expect(canSpend(2, 2)).toBe(true);
  });

  it('labels the counter', () => {
    expect(whiskerLabel(2, 3)).toBe('Whiskers 2 of 3');
    expect(whiskerLabel(3, 3, 1)).toBe('Whiskers 3 of 3, this question uses 1');
    expect(whiskerLabel(1, 3, 2)).toBe('Whiskers 1 of 3, this question needs 2: not enough yet');
    expect(whiskerLabel(9, 3)).toBe('Whiskers 3 of 3');
  });
});

describe('crew and scout labels', () => {
  it('mouse i leads forks i and i + 3', () => {
    expect(leadsLabel(0)).toBe('leads F1 & F4');
    expect(leadsLabel(1)).toBe('leads F2 & F5');
    expect(leadsLabel(2)).toBe('leads F3 & F6');
    expect(leadsSpoken(2)).toBe('leads forks 3 and 6');
  });

  it('scout halves and lanes', () => {
    expect(spanLabel(0)).toBe('F1–F3');
    expect(spanLabel(3)).toBe('F4–F6');
    expect(spanSpoken(3)).toBe('forks 4 to 6');
    expect(laneLabel(0)).toBe('Lane 1');
    expect(laneLabel(3)).toBe('Lane 4');
  });
});

describe('manifest', () => {
  it('lists non-zero kinds in rules order', () => {
    const m = { ...emptyManifest(), guardFrost: 1, spike: 2, axe: 1 };
    expect(manifestEntries(m)).toEqual([
      { kind: 'spike', count: 2 },
      { kind: 'axe', count: 1 },
      { kind: 'guardFrost', count: 1 },
    ]);
    expect(manifestSummary(m)).toBe('4 pieces: 2 × Spike, 1 × Swinging axe, 1 × Frost guard');
  });

  it('says so when nothing is rigged', () => {
    expect(manifestEntries(emptyManifest())).toEqual([]);
    expect(manifestSummary(emptyManifest())).toBe('Nothing rigged');
  });
});

describe('lock reasons', () => {
  it('names the upgrade level a piece comes with', () => {
    expect(pieceLockReason('axe')).toBe('Not yet: comes with Trap kinds level 2.');
    expect(pieceLockReason('guardIron')).toBe('Not yet: comes with Trap kinds level 4.');
    expect(pieceLockReason('spike')).toBe('Not yet.');
    for (const k of PLACED_KINDS) expect(pieceLockReason(k)).toMatch(/^Not yet/);
  });

  it('names the upgrade level an element comes with', () => {
    expect(elementLockReason('frost')).toBe('Not yet: Frost mice join with Crew elements level 3.');
    expect(elementLockReason('plain')).toBe('Not yet.');
  });
});
