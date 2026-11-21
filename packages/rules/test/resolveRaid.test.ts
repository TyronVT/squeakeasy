import { describe, expect, it } from 'vitest';
import {
  defenderTrophyDelta,
  raiderTrophyDelta,
  resolveRaid,
  starsFor,
  type Lane,
  type Layout,
  type Route,
} from '../src';

const L = (...l: Lane[]): Layout => l;
// Layout: traps in lane 0 at every fork, vault in lane 3.
const layout = L(0, 0, 0, 0, 0, 0, 3);
const clean: Route = L(1, 1, 1, 1, 1, 1, 3);

describe('resolveRaid', () => {
  it('clean run into the vault: full HP, all slices, half the vault, 3 stars', () => {
    const o = resolveRaid(clean, layout, 100, 40, 1600, 901);
    expect(o.hpAfter).toEqual([100, 100, 100, 100, 100, 100]);
    expect(o.storeSlice).toBe(200);
    expect(o.storeLoot).toBe(1200);
    expect(o.vaulted).toBe(true);
    expect(o.vaultLoot).toBe(450);
    expect(o.stars).toBe(3);
    expect(o.trophyDelta).toBe(30);
  });

  it('wrong gate lane: no vault, 2 stars when all forks survived', () => {
    const o = resolveRaid(L(1, 1, 1, 1, 1, 1, 2), layout, 100, 40, 1600, 900);
    expect(o.vaulted).toBe(false);
    expect(o.vaultLoot).toBe(0);
    expect(o.stars).toBe(2);
    expect(o.trophyDelta).toBe(20);
  });

  it('trap hits subtract damage and the crew still loots forks it survives', () => {
    const o = resolveRaid(L(0, 1, 0, 1, 1, 1, 3), layout, 100, 40, 800, 0);
    expect(o.hpAfter).toEqual([60, 60, 20, 20, 20, 20]);
    expect(o.storeLoot).toBe(600);
    expect(o.vaulted).toBe(true);
    expect(o.vaultLoot).toBe(0);
  });

  it('HP saturates at 0 and stays there; no loot after falling', () => {
    const o = resolveRaid(L(1, 0, 0, 0, 0, 0, 3), layout, 100, 60, 800, 1000);
    expect(o.hpAfter).toEqual([100, 40, 0, 0, 0, 0]);
    expect(o.hpAfter.every((h) => h >= 0)).toBe(true);
    expect(o.storeLoot).toBe(200);
    expect(o.vaulted).toBe(false);
    expect(o.stars).toBe(0);
    expect(o.trophyDelta).toBe(-5);
  });

  it('exact lethal damage counts as down (hp must be > 0)', () => {
    const o = resolveRaid(L(0, 1, 1, 1, 1, 1, 3), layout, 40, 40, 800, 1000);
    expect(o.hpAfter[0]).toBe(0);
    expect(o.storeLoot).toBe(0);
    expect(o.vaulted).toBe(false);
  });

  it('1 star when 3..5 forks survived', () => {
    const o = resolveRaid(L(1, 1, 0, 0, 0, 1, 3), layout, 100, 40, 0, 0);
    expect(o.hpAfter).toEqual([100, 100, 60, 20, 0, 0]);
    expect(o.stars).toBe(1);
  });

  it('camp trophies are 2 per star, never negative', () => {
    expect(resolveRaid(clean, layout, 100, 40, 0, 0, 'camp').trophyDelta).toBe(6);
    expect(resolveRaid(L(0, 0, 0, 0, 0, 0, 3), layout, 100, 40, 0, 0, 'camp').trophyDelta).toBe(0);
  });

  it('floors the store slice', () => {
    expect(resolveRaid(clean, layout, 100, 40, 15, 0).storeSlice).toBe(1);
  });

  it('rejects malformed routes, layouts and amounts', () => {
    expect(() => resolveRaid(L(1, 1, 1), layout, 100, 40, 0, 0)).toThrow(RangeError);
    expect(() => resolveRaid(clean, [0, 0, 0, 0, 0, 0, 4] as unknown as Layout, 100, 40, 0, 0)).toThrow(
      RangeError,
    );
    expect(() => resolveRaid(clean, layout, -1, 40, 0, 0)).toThrow(RangeError);
    expect(() => resolveRaid(clean, layout, 100, 40, 1.5, 0)).toThrow(RangeError);
  });
});

describe('stars table', () => {
  it.each([
    [true, 0, 3],
    [true, 6, 3],
    [false, 6, 2],
    [false, 5, 1],
    [false, 3, 1],
    [false, 2, 0],
    [false, 0, 0],
  ] as const)('vaulted=%s forksSurvived=%i -> %i stars', (vaulted, forks, stars) => {
    expect(starsFor(vaulted, forks)).toBe(stars);
  });
});

describe('trophy deltas', () => {
  it('rival: +10/star, -5 on zero', () => {
    expect([0, 1, 2, 3].map((s) => raiderTrophyDelta(s as 0 | 1 | 2 | 3, 'rival'))).toEqual([-5, 10, 20, 30]);
  });
  it('defender: -8/star, +6 on zero', () => {
    expect([0, 1, 2, 3].map((s) => defenderTrophyDelta(s as 0 | 1 | 2 | 3))).toEqual([6, -8, -16, -24]);
  });
});
