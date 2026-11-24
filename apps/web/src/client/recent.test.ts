import { describe, expect, it } from 'vitest';
import { SNIFFED_KEEP, SNIFFED_KEEP_MIN } from './GameClient';
import { newestRevengeEntries, newestRevengeFirst, recentSniffs } from './recent';

const entry = (raidId: string, rivalId: string, issuedAt: number) => ({ raidId, rivalId, issuedAt, usedAt: null });

describe('newestRevengeEntries (rules v2 newestRevenge on a newest-first list)', () => {
  it('keeps the newest token per rival, in order', () => {
    const list = [entry('r5', 'p1', 50), entry('r4', 'p2', 40), entry('r3', 'p1', 30), entry('r2', 'p3', 20), entry('r1', 'p2', 10)];
    expect(newestRevengeEntries(list).map((t) => t.raidId)).toEqual(['r5', 'r4', 'r2']);
  });

  it('goes by issue time, then breaks a tie by list order (the first one is the newest)', () => {
    expect(newestRevengeEntries([entry('r1', 'p1', 10), entry('r2', 'p1', 20)]).map((t) => t.raidId)).toEqual(['r2']);
    expect(newestRevengeEntries([entry('r9', 'p1', 30), entry('r8', 'p1', 30)]).map((t) => t.raidId)).toEqual(['r9']);
  });

  it('matches addresses whatever their case', () => {
    const list = [entry('9', '0xAbC0000000000000000000000000000000000001', 9), entry('7', '0xabc0000000000000000000000000000000000001', 7)];
    expect(newestRevengeEntries(list).map((t) => t.raidId)).toEqual(['9']);
  });

  it('is empty for an empty list', () => {
    expect(newestRevengeEntries([])).toEqual([]);
  });
});

describe('newestRevengeFirst', () => {
  it('works on raw rules tokens kept newest first', () => {
    const tok = (raidId: string, rival: string, issuedAt: number) => ({ raidId, holder: 'me', rival, issuedAt, usedAt: null });
    const list = [tok('r3', 'p1', 30), tok('r2', 'p2', 20), tok('r1', 'p1', 10)];
    expect(newestRevengeFirst(list, (t) => t).map((t) => t.raidId)).toEqual(['r3', 'r2']);
  });
});

describe('recentSniffs', () => {
  it('drops sniffs a day old or older and keeps the newest few', () => {
    const now = 10_000;
    const list = Array.from({ length: 9 }, (_, i) => ({ at: now - i * 10 }));
    expect(recentSniffs(list, now)).toHaveLength(SNIFFED_KEEP);
    expect(recentSniffs(list, now)[0]!.at).toBe(now);
    expect(recentSniffs([{ at: now - SNIFFED_KEEP_MIN + 1 }, { at: now - SNIFFED_KEEP_MIN }], now)).toEqual([{ at: now - SNIFFED_KEEP_MIN + 1 }]);
  });

  it('takes a custom window and cap', () => {
    expect(recentSniffs([{ at: 95 }, { at: 90 }, { at: 80 }], 100, 15, 1)).toEqual([{ at: 95 }]);
    expect(recentSniffs([{ at: 95 }], 100, 15, 0)).toEqual([]);
  });
});
