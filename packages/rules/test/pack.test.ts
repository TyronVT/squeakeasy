import { describe, expect, it } from 'vitest';
import { leagueFor, packColumns, unpackColumns, UPGRADES, type Lane } from '../src';

describe('packColumns', () => {
  it('puts fork j at bits 2j..2j+1 and the gate at bits 12-13', () => {
    expect(packColumns([1, 0, 0, 0, 0, 0, 0])).toBe(0b01);
    expect(packColumns([0, 0, 0, 0, 0, 0, 3])).toBe(0b11 << 12);
    expect(packColumns([3, 2, 1, 0, 3, 2, 1])).toBe(3 | (2 << 2) | (1 << 4) | (0 << 6) | (3 << 8) | (2 << 10) | (1 << 12));
  });

  it('round-trips every layout', () => {
    for (let n = 0; n < 1 << 14; n++) expect(packColumns(unpackColumns(n))).toBe(n);
  });

  it('fits in 14 bits (a euint16)', () => {
    expect(packColumns([3, 3, 3, 3, 3, 3, 3] as Lane[])).toBe((1 << 14) - 1);
  });

  it('rejects bad input', () => {
    expect(() => packColumns([0, 0, 0] as Lane[])).toThrow(RangeError);
    expect(() => packColumns([0, 0, 0, 0, 0, 0, 4 as Lane])).toThrow(RangeError);
    expect(() => unpackColumns(1 << 14)).toThrow(RangeError);
    expect(() => unpackColumns(-1)).toThrow(RangeError);
  });
});

describe('tables', () => {
  it('league thresholds match the prototype', () => {
    expect([0, 149, 150, 299, 300, 499, 500].map(leagueFor)).toEqual(['Bronze', 'Bronze', 'Silver', 'Silver', 'Gold', 'Gold', 'Crystal']);
  });
  it('upgrade costs and times match the prototype', () => {
    expect(UPGRADES.trap.cost(0)).toBe(250);
    expect(UPGRADES.cap.minutes(2)).toBe(270);
    expect(UPGRADES.prod.cost(3)).toBe(1200);
    expect(UPGRADES.slot.cost()).toBe(800);
  });
});
