import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, covers, leadAt, matchup, type Element, type PieceKind } from '../../src/v2';
import { C, P, PLAIN, R, bare, lay, only, T, raid } from './helpers';

const walk1 = R(1, 1, 1, 1, 1, 1, 3);

describe('matchup (Frost > Iron, Ember > Frost, Iron > Ember)', () => {
  it.each<[Element, Element, string]>([
    ['frost', 'iron', 'counter'],
    ['ember', 'frost', 'counter'],
    ['iron', 'ember', 'counter'],
    ['iron', 'frost', 'weak'],
    ['frost', 'ember', 'weak'],
    ['ember', 'iron', 'weak'],
    ['ember', 'ember', 'normal'],
    ['plain', 'ember', 'normal'],
    ['ember', 'plain', 'normal'],
    ['plain', 'plain', 'normal'],
  ])('%s lead vs %s hazard: %s', (lead, hazard, m) => {
    expect(matchup(lead, hazard)).toBe(m);
  });
});

describe('covers', () => {
  it('a hazard covers its own lane only', () => {
    expect([0, 1, 2, 3].map((l) => covers(P('grate', 2), l as 0))).toEqual([false, false, true, false]);
  });
  it('a guard patrols its lane and the next one', () => {
    expect([0, 1, 2, 3].map((l) => covers(P('guardIron', 1), l as 0))).toEqual([false, true, true, false]);
  });
  it('a guard on lane 3 wraps to lane 0', () => {
    expect([0, 1, 2, 3].map((l) => covers(P('guardFrost', 3), l as 0))).toEqual([true, false, false, true]);
  });
  it('empty covers nothing, whatever its lane', () => {
    expect([0, 1, 2, 3].some((l) => covers(P('empty', 1), l as 0))).toBe(false);
  });
});

describe('leadAt', () => {
  it('mouse 1 leads F1 and F4, mouse 2 F2 and F5, mouse 3 F3 and F6', () => {
    const crew = C('ember', 'iron', 'frost');
    expect([0, 1, 2, 3, 4, 5].map((j) => leadAt(crew, j))).toEqual(['ember', 'iron', 'frost', 'ember', 'iron', 'frost']);
  });
});

describe('resolveRaid v2', () => {
  it('bare burrow, right back door: full HP, all slices, half the vault, 3 stars', () => {
    const o = raid(walk1, PLAIN, bare(3), 1600, 901);
    expect(o.hpStart).toBe(T.crewHp);
    expect(o.hpAfter).toEqual([100, 100, 100, 100, 100, 100]);
    expect(o.forkEvents).toEqual(['clear', 'clear', 'clear', 'clear', 'clear', 'clear']);
    expect(o.storeSlice).toBe(200);
    expect(o.storeLoot).toBe(1200);
    expect(o.vaulted).toBe(true);
    expect(o.vaultLoot).toBe(450);
    expect(o.stars).toBe(3);
    expect(o.trophyDelta).toBe(30);
  });

  it('shipped rules take a quarter of the vault (P6), rounded down', () => {
    const o = raid(walk1, PLAIN, bare(3), 1600, 901, 'rival', DEFAULT_RULES);
    expect(DEFAULT_RULES.vaultLootDiv).toBe(4);
    expect(o.vaulted).toBe(true);
    expect(o.vaultLoot).toBe(225);
  });

  it('wrong back door: no vault, 2 stars', () => {
    const o = raid(R(1, 1, 1, 1, 1, 1, 2), PLAIN, bare(3), 1600, 900);
    expect(o.vaulted).toBe(false);
    expect(o.vaultLoot).toBe(0);
    expect(o.stars).toBe(2);
  });

  it('a piece on another lane is a clear fork', () => {
    const o = raid(walk1, PLAIN, only(0, P('spike', 0)), 0, 0);
    expect(o.forkEvents[0]).toBe('clear');
    expect(o.hpAfter[0]).toBe(100);
  });

  it.each<PieceKind>(['spike', 'grate', 'axe', 'vent'])('a plain lead takes a normal hit from %s', (kind) => {
    const o = raid(walk1, PLAIN, only(0, P(kind, 1)), 0, 0);
    expect(o.forkEvents[0]).toBe('hit');
    expect(o.hpAfter[0]).toBe(60);
  });

  it('a spike cannot be countered and is never weak', () => {
    for (const e of ['ember', 'iron', 'frost'] as const) {
      const o = raid(walk1, C(e, e, e), only(0, P('spike', 1)), 0, 0);
      expect(o.forkEvents[0]).toBe('hit');
      expect(o.hpAfter[0]).toBe(60);
    }
  });

  it('a countering lead takes no damage and the fork reads countered', () => {
    const o = raid(walk1, C('frost', 'plain', 'plain'), only(0, P('axe', 1)), 800, 0);
    expect(o.forkEvents[0]).toBe('countered');
    expect(o.hpAfter[0]).toBe(100);
    expect(o.storeLoot).toBe(600);
  });

  it('a weak lead takes double damage', () => {
    const o = raid(walk1, C('iron', 'plain', 'plain'), only(0, P('vent', 1)), 0, 0);
    expect(o.forkEvents[0]).toBe('weak');
    expect(o.hpAfter[0]).toBe(20);
  });

  it('the same element is a normal hit', () => {
    const o = raid(walk1, C('ember', 'plain', 'plain'), only(0, P('grate', 1)), 0, 0);
    expect(o.forkEvents[0]).toBe('hit');
  });

  it('a guard hits for its own damage on either lane it patrols', () => {
    for (const lane of [0, 1] as const) {
      const o = raid(walk1, PLAIN, only(2, P('guardEmber', lane)), 0, 0);
      expect(o.forkEvents[2]).toBe('hit');
      expect(o.hpAfter[2]).toBe(100 - T.guardDamage);
    }
    expect(raid(walk1, PLAIN, only(2, P('guardEmber', 2)), 0, 0).forkEvents[2]).toBe('clear');
  });

  it('guards follow the element triangle: weak doubles, counter clears', () => {
    const weak = raid(walk1, C('plain', 'frost', 'plain'), only(1, P('guardEmber', 0)), 0, 0);
    expect(weak.forkEvents[1]).toBe('weak');
    expect(weak.hpAfter[1]).toBe(100 - 2 * T.guardDamage);
    const counter = raid(walk1, C('plain', 'iron', 'plain'), only(1, P('guardEmber', 0)), 0, 0);
    expect(counter.forkEvents[1]).toBe('countered');
    expect(counter.hpAfter[1]).toBe(100);
  });

  it('the lead rotates: the element that meets F4 is mouse 1', () => {
    const l = only(3, P('grate', 1));
    expect(raid(walk1, C('iron', 'frost', 'frost'), l, 0, 0).forkEvents[3]).toBe('countered');
    expect(raid(walk1, C('frost', 'iron', 'iron'), l, 0, 0).forkEvents[3]).toBe('weak');
  });

  it('a downed crew: HP saturates, later forks read clear, no more loot, no vault', () => {
    const l = lay([P('spike', 1), P('vent', 1), P('spike', 1), P('spike', 1), P('spike', 1), P('empty')], 1);
    const o = raid(R(1, 1, 1, 1, 1, 1, 1), C('plain', 'iron', 'plain'), l, 800, 1000);
    expect(o.hpAfter).toEqual([60, 0, 0, 0, 0, 0]);
    expect(o.forkEvents).toEqual(['hit', 'weak', 'clear', 'clear', 'clear', 'clear']);
    expect(o.storeLoot).toBe(100);
    expect(o.vaulted).toBe(false);
    expect(o.stars).toBe(0);
    expect(o.trophyDelta).toBe(-5);
  });

  it('stars: 1 star for 3–5 forks survived', () => {
    const l = lay([P('empty'), P('empty'), P('spike', 1), P('spike', 1), P('spike', 1), P('empty')]);
    const o = raid(walk1, PLAIN, l, 0, 0);
    expect(o.hpAfter).toEqual([100, 100, 60, 20, 0, 0]);
    expect(o.stars).toBe(1);
  });

  it('hitDropsSlice: a hit costs that fork\'s slice; clear and countered forks still pay', () => {
    const l = lay([P('spike', 1), P('axe', 1), P('empty'), P('empty'), P('empty'), P('empty')]);
    const crew = C('plain', 'frost', 'plain');
    const off = raid(walk1, crew, l, 800, 0);
    expect(off.forkEvents.slice(0, 2)).toEqual(['hit', 'countered']);
    expect(off.storeLoot).toBe(600);
    const on = raid(walk1, crew, l, 800, 0, 'rival', { ...T, hitDropsSlice: true });
    expect(on.hpAfter).toEqual(off.hpAfter);
    expect(on.storeLoot).toBe(500);
    expect(on.stars).toBe(off.stars);
  });

  it('camps give 2 trophies per star', () => {
    expect(raid(walk1, PLAIN, bare(3), 0, 0, 'camp').trophyDelta).toBe(6);
  });

  it('respects a custom config', () => {
    const cfg = { ...T, crewHp: 50, pieceDamage: 10, weakMultiplier: 3 };
    const o = raid(walk1, C('iron', 'plain', 'plain'), only(0, P('vent', 1)), 0, 0, 'rival', cfg);
    expect(o.hpStart).toBe(50);
    expect(o.hpAfter[0]).toBe(20);
  });

  it('rejects malformed input', () => {
    expect(() => raid(R(1, 1, 1), PLAIN, bare(), 0, 0)).toThrow(RangeError);
    expect(() => raid(walk1, ['plain', 'plain'] as never, bare(), 0, 0)).toThrow(RangeError);
    expect(() => raid(walk1, C('plain', 'plain', 'mud' as never), bare(), 0, 0)).toThrow(RangeError);
    expect(() => raid(walk1, PLAIN, { forks: [], vault: 0 }, 0, 0)).toThrow(RangeError);
    expect(() => raid(walk1, PLAIN, only(0, P('boulder' as never)), 0, 0)).toThrow(RangeError);
    expect(() => raid(walk1, PLAIN, bare(), -1, 0)).toThrow(RangeError);
  });
});
