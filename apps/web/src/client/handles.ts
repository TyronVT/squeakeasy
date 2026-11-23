// Pure helpers for the packed-bits panel and the (fake) ciphertext handle chip (SPEC §9.3).
import { COLUMNS, FORKS, unpackColumns, type Lane } from '@squeakeasy/rules';
import { hashSeed, rng } from '@/art/rng';

/** Bits used by a packed layout: 7 columns × 2 bits (an euint16 with 2 spare bits on top). */
export const PACKED_BITS = COLUMNS * 2;

export interface BitGroup {
  /** "F1".."F6", or "Back door" for the gate (SPEC §1.1). */
  label: string;
  /** Short label for narrow screens: "F1".."F6", "Door". */
  short: string;
  col: number;
  lane: Lane;
  /** Lowest bit index of this column in the euint16. */
  shift: number;
  /** [high bit, low bit], as read in binary. */
  bits: [0 | 1, 0 | 1];
}

/** The packed value split per column, F1 first (bits 0–1) to the back door (bits 12–13). */
export function bitGroups(packed: number): BitGroup[] {
  return unpackColumns(packed).map((lane, col) => {
    const gate = col >= FORKS;
    return {
      label: gate ? 'Back door' : `F${col + 1}`,
      short: gate ? 'Door' : `F${col + 1}`,
      col,
      lane,
      shift: col * 2,
      bits: [((lane >> 1) & 1) as 0 | 1, (lane & 1) as 0 | 1],
    };
  });
}

/** `0x` + 4 hex digits (the 16-bit register). */
export function hex16(packed: number): string {
  return `0x${(packed & 0xffff).toString(16).padStart(4, '0')}`;
}

/** The packed value as 16 binary digits, most significant first (2 spare bits, then 14 used). */
export function binary16(packed: number): string {
  return (packed & 0xffff).toString(2).padStart(16, '0');
}

/**
 * A deterministic stand-in for the ciphertext handle the chain returns (32 bytes, hex). Fake:
 * the real handle comes from the FHE coprocessor in M8. The same value and kind always give the same handle.
 * `kind` namespaces values of different meaning ("store", "route", "loot"…).
 */
export function fakeHandle(value: number | string, kind = ''): string {
  const r = rng(hashSeed(kind ? `squeakeasy:handle:${kind}:${value}` : `squeakeasy:handle:${value}`));
  let out = '0x';
  for (let i = 0; i < 32; i++) out += Math.floor(r() * 256).toString(16).padStart(2, '0');
  return out;
}

/** Short form for the chip: `0x7f3a…c1` (first two bytes, last byte). */
export function shortHandle(handle: string): string {
  const h = handle.startsWith('0x') ? handle.slice(2) : handle;
  if (h.length <= 6) return `0x${h}`;
  return `0x${h.slice(0, 4)}…${h.slice(-2)}`;
}
