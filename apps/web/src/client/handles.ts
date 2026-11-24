// Pure helpers for the packed-bits panel and the (fake) ciphertext handle chip (SPEC §9.3).
import { COLUMNS, FORKS, unpackColumns, type Lane } from '@squeakeasy/rules';
import { kindCode, unpackLayout, type PieceKind } from '@squeakeasy/rules/v2';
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

// ---------------------------------------------------------------------------------------------
// v2 layout register (PIVOT §3.1): an euint32, 5 bits per fork (2 lane + 3 kind), vault at 30–31.
// ---------------------------------------------------------------------------------------------

/** Bits used by a packed v2 layout: all 32 of the euint32. */
export const LAYOUT_BITS_V2 = 32;

export interface BitGroupV2 {
  /** "F1".."F6", or "Back door" for the gate. */
  label: string;
  short: string;
  col: number;
  lane: Lane;
  /** Forks: the piece (its 3-bit kind code is in `bits`). Null for the back door. */
  kind: PieceKind | null;
  /** Lowest bit index of this group in the euint32. */
  shift: number;
  /** As read in binary, most significant first: [kind×3, lane×2] for a fork, [lane×2] for the door. */
  bits: (0 | 1)[];
}

const bitsOf = (v: number, n: number): (0 | 1)[] => Array.from({ length: n }, (_, i) => ((v >> (n - 1 - i)) & 1) as 0 | 1);

/** A packed v2 layout split per column, F1 first (bits 0–4) to the back door (bits 30–31). */
export function layoutBitGroups(packed: number): BitGroupV2[] {
  const l = unpackLayout(packed);
  const forks = l.forks.map((f, col) => ({
    label: `F${col + 1}`,
    short: `F${col + 1}`,
    col,
    lane: f.lane,
    kind: f.kind,
    shift: col * 5,
    bits: bitsOf((kindCode(f.kind) << 2) | f.lane, 5),
  }));
  return [...forks, { label: 'Back door', short: 'Door', col: FORKS, lane: l.vault, kind: null, shift: 30, bits: bitsOf(l.vault, 2) }];
}

/** `0x` + 8 hex digits (the 32-bit register). */
export function hex32(packed: number): string {
  return `0x${(packed >>> 0).toString(16).padStart(8, '0')}`;
}

/** The packed value as 32 binary digits, most significant first. */
export function binary32(packed: number): string {
  return (packed >>> 0).toString(2).padStart(32, '0');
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
