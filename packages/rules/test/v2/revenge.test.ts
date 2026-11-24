import { describe, expect, it } from 'vitest';
import {
  RAID_ENERGY_COST,
  REVENGE_ENERGY_COST,
  REVENGE_TTL_MIN,
  addRevenge,
  issueRevenge,
  newestRevenge,
  raidEnergyCost,
  revengeExpiresAt,
  revengeMinutesLeft,
  revengeProblem,
  revengeStatus,
  revengeSuperseded,
  shuttersBlock,
  useRevenge,
  type RevengeToken,
} from '../../src/v2';

const raid = { id: 'raid-7', raider: 'whisk', defender: 'bramble', kind: 'rival' as const, at: 1000 };
const token = issueRevenge(raid) as RevengeToken;

describe('issueRevenge', () => {
  it('gives the defender of a rival raid a token against that raider', () => {
    expect(token).toEqual({ raidId: 'raid-7', holder: 'bramble', rival: 'whisk', issuedAt: 1000, usedAt: null });
  });

  it('camps and self-raids earn nothing', () => {
    expect(issueRevenge({ ...raid, kind: 'camp' })).toBeNull();
    expect(issueRevenge({ ...raid, defender: 'whisk' })).toBeNull();
  });

  it('a revenge raid earns no token back (the contract issues none either)', () => {
    expect(issueRevenge({ ...raid, revenge: true })).toBeNull();
    expect(issueRevenge({ ...raid, revenge: false })).toEqual(token);
  });

  it('works with any id type', () => {
    const t = issueRevenge({ id: 3n, raider: 1n, defender: 2n, kind: 'rival', at: 0 });
    expect(t?.holder).toBe(2n);
  });
});

describe('revenge window', () => {
  it(`lasts REVENGE_TTL_MIN (${REVENGE_TTL_MIN}) game minutes`, () => {
    expect(revengeExpiresAt(token)).toBe(1000 + REVENGE_TTL_MIN);
    expect(revengeStatus(token, 1000)).toBe('ready');
    expect(revengeStatus(token, 1000 + REVENGE_TTL_MIN - 1)).toBe('ready');
    expect(revengeStatus(token, 1000 + REVENGE_TTL_MIN)).toBe('expired');
    expect(revengeMinutesLeft(token, 1000 + 40)).toBe(REVENGE_TTL_MIN - 40);
    expect(revengeMinutesLeft(token, 1000 + REVENGE_TTL_MIN + 1)).toBe(0);
  });
});

describe('useRevenge', () => {
  it('the holder may use it once, on the rival only', () => {
    expect(revengeProblem(token, 'bramble', 'whisk', 1100)).toBeNull();
    const used = useRevenge(token, 'bramble', 'whisk', 1100);
    expect(used.usedAt).toBe(1100);
    expect(token.usedAt).toBeNull(); // not mutated
    expect(revengeStatus(used, 1101)).toBe('used');
    expect(revengeMinutesLeft(used, 1101)).toBe(0);
    expect(() => useRevenge(used, 'bramble', 'whisk', 1200)).toThrow(/already/);
  });

  it('refuses the wrong holder, the wrong target and a cold grudge', () => {
    expect(revengeProblem(token, 'whisk', 'bramble', 1100)).toMatch(/someone else/);
    expect(revengeProblem(token, 'bramble', 'pip', 1100)).toMatch(/raided you/);
    expect(() => useRevenge(token, 'bramble', 'whisk', 1000 + REVENGE_TTL_MIN)).toThrow(/cold/);
  });
});

describe('revenge raids', () => {
  it('cost no energy; ordinary raids cost one', () => {
    expect(REVENGE_ENERGY_COST).toBe(0);
    expect(raidEnergyCost(true)).toBe(0);
    expect(raidEnergyCost(false)).toBe(RAID_ENERGY_COST);
    expect(RAID_ENERGY_COST).toBe(1);
  });

  it('ignore shutters', () => {
    expect(shuttersBlock(2000, 1500, false)).toBe(true);
    expect(shuttersBlock(2000, 1500, true)).toBe(false);
    expect(shuttersBlock(2000, 2000, false)).toBe(false);
    expect(shuttersBlock(0, 1500, false)).toBe(false);
  });
});

describe('only the newest token per (defender, raider) pair counts', () => {
  const again = issueRevenge({ ...raid, id: 'raid-9', at: 1300 }) as RevengeToken;
  const other = issueRevenge({ ...raid, id: 'raid-8', raider: 'pip', at: 1200 }) as RevengeToken;
  const theirs = issueRevenge({ ...raid, id: 'raid-10', defender: 'pip', at: 1250 }) as RevengeToken;

  it('a newer raid by the same raider replaces the older token', () => {
    const tokens = [token, other, again];
    expect(revengeSuperseded(token, tokens)).toBe(true);
    expect(revengeSuperseded(again, tokens)).toBe(false);
    expect(newestRevenge(tokens)).toEqual([other, again]);
  });

  it('other raiders and other defenders keep their own tokens', () => {
    const tokens = [token, other, theirs];
    expect(newestRevenge(tokens)).toEqual(tokens);
    expect(revengeSuperseded(other, [other, again])).toBe(false);
  });

  it('a tie on the minute goes to the later token in the list (issue order)', () => {
    const tie = issueRevenge({ ...raid, id: 'raid-11', at: 1000 }) as RevengeToken;
    expect(newestRevenge([token, tie])).toEqual([tie]);
    expect(newestRevenge([tie, token])).toEqual([token]);
  });

  it('addRevenge drops the older token of the pair, and adds nothing for null', () => {
    expect(addRevenge([token, other], again)).toEqual([other, again]);
    expect(addRevenge([token], null)).toEqual([token]);
    expect(addRevenge([token], token)).toEqual([token]);
    // A revenge raid earns no token, so it replaces nothing.
    expect(addRevenge([token], issueRevenge({ ...raid, id: 'raid-12', at: 1400, revenge: true }))).toEqual([token]);
  });

  it('the superseded token is refused; the newer one works and its clock starts again', () => {
    const tokens = addRevenge([token], again);
    expect(revengeProblem(token, 'bramble', 'whisk', 1400, [token, again])).toMatch(/newer grudge/);
    expect(() => useRevenge(token, 'bramble', 'whisk', 1400, [token, again])).toThrow(/newer grudge/);
    expect(revengeProblem(again, 'bramble', 'whisk', 1000 + REVENGE_TTL_MIN, tokens)).toBeNull();
    // Without the list the check is skipped (older callers).
    expect(revengeProblem(token, 'bramble', 'whisk', 1400)).toBeNull();
  });

  it('checks in the contract order: holder and target, used, superseded, expired', () => {
    const used = useRevenge(token, 'bramble', 'whisk', 1100);
    expect(revengeProblem(used, 'bramble', 'whisk', 1400, [used, again])).toMatch(/already/);
    expect(revengeProblem(token, 'bramble', 'whisk', 1000 + REVENGE_TTL_MIN, [token, again])).toMatch(/newer grudge/);
    expect(revengeProblem(token, 'whisk', 'bramble', 1400, [token, again])).toMatch(/someone else/);
  });
});
