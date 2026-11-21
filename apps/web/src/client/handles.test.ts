import { describe, expect, it } from 'vitest';
import { packColumns, type Lane } from '@squeakeasy/rules';
import { binary16, bitGroups, fakeHandle, hex16, PACKED_BITS, shortHandle } from './handles';

const LAYOUT: Lane[] = [1, 3, 0, 2, 2, 0, 1];

describe('packed bits', () => {
  it('groups 14 bits per column, F1 at bits 0–1 and the back door at 12–13', () => {
    const packed = packColumns(LAYOUT);
    const groups = bitGroups(packed);
    expect(PACKED_BITS).toBe(14);
    expect(groups.map((g) => g.label)).toEqual(['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'Back door']);
    expect(groups.map((g) => g.lane)).toEqual(LAYOUT);
    groups.forEach((g, j) => {
      expect(g.shift).toBe(2 * j);
      expect(g.bits[0] * 2 + g.bits[1]).toBe(LAYOUT[j]);
      expect((packed >> g.shift) & 3).toBe(LAYOUT[j]);
    });
  });

  it('formats hex and binary as a 16-bit register', () => {
    const packed = packColumns(LAYOUT);
    expect(hex16(packed)).toBe(`0x${packed.toString(16).padStart(4, '0')}`);
    expect(binary16(packed)).toHaveLength(16);
    expect(binary16(packed).slice(0, 2)).toBe('00');
    expect(parseInt(binary16(packed), 2)).toBe(packed);
    expect(hex16(0)).toBe('0x0000');
  });
});

describe('handle chip', () => {
  it('is a deterministic 32-byte hex handle per packed value', () => {
    const h = fakeHandle(1234);
    expect(h).toMatch(/^0x[0-9a-f]{64}$/);
    expect(fakeHandle(1234)).toBe(h);
    expect(fakeHandle(1235)).not.toBe(h);
  });

  it('shortens like 0x7f3a…c1', () => {
    expect(shortHandle('0x7f3a00112233c1')).toBe('0x7f3a…c1');
    expect(shortHandle(fakeHandle(9))).toMatch(/^0x[0-9a-f]{4}…[0-9a-f]{2}$/);
    expect(shortHandle('0xabc')).toBe('0xabc');
  });
});
