// Replay data model (SPEC §9.2). Pure: no Pixi, no GSAP.
import type { Lane, Layout, RaidOutcome, RevealKind, Route } from '@squeakeasy/rules';

/** Cosmetic trap art per fork (mirrors `TrapType` in art/Trap.ts; kept here so this module stays Pixi-free). */
export type ReplayTrapType = 'spike' | 'trapdoor' | 'boulder';

export interface ReplayInput {
  perspective: 'raider' | 'defender';
  route: Route;
  outcome: RaidOutcome;
  /** Defender perspective only: their own layout. Never set for the raider. */
  layout?: Layout;
  attackerName: string;
  defenderName: string;
  /** Cosmetic, length 6. */
  trapTypes: ReplayTrapType[];
}

export type BeatKind =
  // per fork column
  | 'enter'
  | 'forkPause'
  | 'commit'
  | 'step'
  | 'resolve'
  | 'down'
  // gate
  | 'gateEnter'
  | 'gatePush'
  | 'drumRoll'
  | 'gateStep'
  | 'vaultOpen'
  | 'emptyChamber'
  // end
  | 'outro';

export interface Beat {
  kind: BeatKind;
  /** Column 0..5 for forks, 6 for the gate, -1 for the outro. */
  col: number;
  /** Lane the squad commits to in this column (route[col]); 0 for the outro. */
  lane: Lane;
  /** Seconds from the start of the master timeline at 1x. */
  start: number;
  duration: number;
  /** HP before and after this column (after = before outside of `resolve`). */
  hpBefore: number;
  hpAfter: number;
  /** Gold gained in this beat (store slice on a safe resolve, vault loot on vaultOpen). */
  loot: number;
}

/** One cell the replay opens. Only walked cells in reached columns ever appear here. */
export interface PlannedReveal {
  col: number;
  lane: Lane;
  kind: RevealKind;
  /** Seconds from the start, at 1x: when the squad lands in the cell. */
  at: number;
}

export interface ReplayPlan {
  input: ReplayInput;
  beats: Beat[];
  reveals: PlannedReveal[];
  /** Label name → start time: col0..col5, gate (if reached), outro. */
  labels: Record<string, number>;
  /** Total length at 1x. */
  duration: number;
  /** Column where the squad went down, or null. */
  downAt: number | null;
  gateReached: boolean;
  /** Gold collected over the whole raid. */
  totalLoot: number;
}
