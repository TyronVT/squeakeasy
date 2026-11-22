import { describe, expect, it } from 'vitest';
import { checkBurrowName, hasCap, nameBytes, shortAddress } from './format';

describe('shortAddress', () => {
  it('keeps the 0x + 4 and the last 4', () => {
    expect(shortAddress('0x70997970C51812dc3A010C7d01b50e0d17dc79C8')).toBe('0x7099…79C8');
  });
  it('leaves short strings and empties alone', () => {
    expect(shortAddress('0x1234')).toBe('0x1234');
    expect(shortAddress(undefined)).toBe('');
  });
});

describe('checkBurrowName', () => {
  it('trims and accepts 1–24 characters', () => {
    expect(checkBurrowName('  nyx.base ')).toEqual({ ok: true, name: 'nyx.base' });
    expect(checkBurrowName('a')).toEqual({ ok: true, name: 'a' });
    expect(checkBurrowName('x'.repeat(24))).toEqual({ ok: true, name: 'x'.repeat(24) });
  });
  it('rejects empty and whitespace-only names', () => {
    expect(checkBurrowName('')).toMatchObject({ ok: false });
    expect(checkBurrowName('    ')).toMatchObject({ ok: false });
  });
  it('rejects more than 24 characters', () => {
    expect(checkBurrowName('x'.repeat(25))).toMatchObject({ ok: false, error: expect.stringContaining('24') });
  });
  it('measures UTF-8 bytes like the contract', () => {
    expect(nameBytes('é')).toBe(2);
    // 12 × "é" = 24 bytes: fine; 13 = 26 bytes: too long though only 13 characters.
    expect(checkBurrowName('é'.repeat(12))).toMatchObject({ ok: true });
    expect(checkBurrowName('é'.repeat(13))).toMatchObject({ ok: false });
  });
});

describe('hasCap', () => {
  it('is true only for methods the client actually has', () => {
    const client = { advanceTime: async () => undefined, sleep: undefined, simulateIncomingRaid: undefined, reset: undefined };
    expect(hasCap(client, 'advanceTime')).toBe(true);
    expect(hasCap(client, 'sleep')).toBe(false);
    expect(hasCap({}, 'reset')).toBe(false);
  });
});
