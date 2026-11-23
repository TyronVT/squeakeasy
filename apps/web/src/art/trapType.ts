// Cosmetic v1 trap type per fork (SPEC §7.4). Pure (no Pixi), so data code such as the replay
// inputs can pick trap art without loading the renderer. `Trap.ts` re-exports these.
import { hashSeed } from './rng';

export type TrapType = 'spike' | 'trapdoor' | 'boulder';

export const TRAP_TYPES: readonly TrapType[] = ['spike', 'trapdoor', 'boulder'];

/** Cosmetic trap type per fork, deterministic in (defenderId, forkIndex) (SPEC §7.4). */
export function trapTypeFor(defenderId: string, forkIndex: number): TrapType {
  return TRAP_TYPES[hashSeed(`${defenderId}#${forkIndex}`) % TRAP_TYPES.length]!;
}
