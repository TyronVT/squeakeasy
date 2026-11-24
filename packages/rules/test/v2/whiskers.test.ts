import { describe, expect, it } from 'vitest';
import {
  UPGRADES,
  WHISKERS_MAX,
  WHISKERS_PER_NOSE,
  WHISKER_REGEN_MIN,
  fullWhiskers,
  settleWhiskers,
  spendWhiskers,
  whiskerCap,
  whiskersAt,
} from '../../src/v2';

const R = WHISKER_REGEN_MIN;

describe('whiskerCap', () => {
  it('3 at nose 0, +1 per level, clamped to the track', () => {
    expect(whiskerCap()).toBe(WHISKERS_MAX);
    expect(whiskerCap(0)).toBe(3);
    expect(whiskerCap(1)).toBe(3 + WHISKERS_PER_NOSE);
    expect(whiskerCap(UPGRADES.nose.max)).toBe(5);
    expect(whiskerCap(9)).toBe(5);
    expect(whiskerCap(-1)).toBe(3);
  });
});

describe('whiskers regen', () => {
  it('full stays full, with no next whisker', () => {
    const s = fullWhiskers(100);
    expect(s).toEqual({ whiskers: 3, since: 100 });
    expect(whiskersAt(s, 100_000)).toEqual({ whiskers: 3, nextAt: null });
    expect(settleWhiskers(s, 100_000)).toBe(s);
  });

  it('one back every WHISKER_REGEN_MIN game minutes, up to the cap', () => {
    const s = { whiskers: 0, since: 1000 };
    expect(whiskersAt(s, 1000)).toEqual({ whiskers: 0, nextAt: 1000 + R });
    expect(whiskersAt(s, 1000 + R - 1)).toEqual({ whiskers: 0, nextAt: 1000 + R });
    expect(whiskersAt(s, 1000 + R)).toEqual({ whiskers: 1, nextAt: 1000 + 2 * R });
    expect(whiskersAt(s, 1000 + 2 * R + 5)).toEqual({ whiskers: 2, nextAt: 1000 + 3 * R });
    expect(whiskersAt(s, 1000 + 3 * R)).toEqual({ whiskers: 3, nextAt: null });
    expect(whiskersAt(s, 1000 + 99 * R)).toEqual({ whiskers: 3, nextAt: null });
    expect(whiskersAt(s, 1000 + 99 * R, whiskerCap(2))).toEqual({ whiskers: 5, nextAt: null });
  });

  it('a clock in the future gives nothing', () => {
    expect(whiskersAt({ whiskers: 1, since: 500 }, 400)).toEqual({ whiskers: 1, nextAt: 500 + R });
  });

  it('settling keeps the regen phase', () => {
    const s = settleWhiskers({ whiskers: 0, since: 0 }, R + 7);
    expect(s).toEqual({ whiskers: 1, since: R });
    expect(whiskersAt(s, 2 * R)).toEqual({ whiskers: 2, nextAt: 3 * R });
  });

  it('a nose upgrade lets a full set keep growing', () => {
    const s = { whiskers: 3, since: 0 };
    expect(whiskersAt(s, 10 * R, whiskerCap(0)).whiskers).toBe(3);
    // The clock was idle while full, so the first spend after the upgrade is what restarts it.
    const spent = spendWhiskers(s, 1, 50, whiskerCap(1));
    expect(spent).toEqual({ whiskers: 2, since: 0 });
  });
});

describe('spendWhiskers', () => {
  it('spending from full restarts the clock', () => {
    const s = spendWhiskers(fullWhiskers(0), 1, 5000);
    expect(s).toEqual({ whiskers: 2, since: 5000 });
    expect(whiskersAt(s, 5000 + R)).toEqual({ whiskers: 3, nextAt: null });
  });

  it('spending below full keeps the clock running', () => {
    const s = spendWhiskers({ whiskers: 2, since: 5000 }, 2, 5000 + 10);
    expect(s).toEqual({ whiskers: 0, since: 5000 });
  });

  it('settles before spending', () => {
    expect(spendWhiskers({ whiskers: 0, since: 0 }, 1, R)).toEqual({ whiskers: 0, since: R });
    // Regenerated back to full, so the spend restarts the clock at now.
    expect(spendWhiskers({ whiskers: 1, since: 0 }, 2, 2 * R + 3)).toEqual({ whiskers: 1, since: 2 * R + 3 });
  });

  it('refuses to go below zero or spend nothing', () => {
    expect(() => spendWhiskers({ whiskers: 1, since: 0 }, 2, 10)).toThrow(/whiskers/);
    expect(() => spendWhiskers(fullWhiskers(0), 0, 10)).toThrow(RangeError);
    expect(() => spendWhiskers(fullWhiskers(0), 1.5, 10)).toThrow(RangeError);
  });
});
