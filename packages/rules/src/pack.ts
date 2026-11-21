import { COLUMNS, LANES } from './constants';
import { isLane } from './resolveRaid';
import type { Lane } from './types';

/**
 * Pack a layout or route into the `euint16` the contract takes (SPEC §12): 7 × 2 bits,
 * fork j at bits 2j..2j+1, the gate at bits 12–13.
 */
export function packColumns(cols: readonly Lane[]): number {
  if (cols.length !== COLUMNS || !cols.every(isLane)) {
    throw new RangeError(`expected ${COLUMNS} lanes in 0..${LANES - 1}`);
  }
  return cols.reduce<number>((acc, lane, j) => acc | (lane << (2 * j)), 0);
}

/** Inverse of `packColumns`. Bits above 13 must be zero. */
export function unpackColumns(packed: number): Lane[] {
  if (!Number.isInteger(packed) || packed < 0 || packed >= 1 << (2 * COLUMNS)) {
    throw new RangeError(`packed value must be an integer in 0..${(1 << (2 * COLUMNS)) - 1}`);
  }
  return Array.from({ length: COLUMNS }, (_, j) => ((packed >> (2 * j)) & 3) as Lane);
}
