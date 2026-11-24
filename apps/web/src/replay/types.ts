// Replay data model (SPEC §9.2). Pure: no Pixi, no GSAP.
// v2 since P4 (PIVOT §3.2–3.3): the outcome carries fork events, the input carries the crew, and the
// defender's layout carries piece kinds. Everything a beat shows comes from `outcome` (and, for the
// defender only, `layout`): the replay never recomputes a raid.
import type { Crew, ForkEvent, Lane, Layout, Manifest, RaidOutcome, RevealKind, Route } from '@squeakeasy/rules/v2';
import type { ForkLook } from './looks';

export type { CellShow, ForkLook, ResolveStyle } from './looks';

/** Cosmetic trap art per fork (mirrors `TrapType` in art/Trap.ts; kept here so this module stays Pixi-free). */
export type ReplayTrapType = 'spike' | 'trapdoor' | 'boulder';

/**
 * Shared contract (P4): pages build this (see `inputs.ts`) and only ever add optional fields.
 */
export interface ReplayInput {
  perspective: 'raider' | 'defender';
  route: Route;
  /** The raiding crew, lead order: mouse i leads forks i and i + 3. Both sides may see it. */
  crew: Crew;
  /** v2 outcome: hpAfter and forkEvents per fork (events are `clear` after the crew fell). */
  outcome: RaidOutcome;
  /** Defender perspective only: their own layout (piece kinds and lanes). Never set for the raider. */
  layout?: Layout;
  /** The target's public manifest, when known (both perspectives may show it). */
  manifest?: Manifest;
  attackerName: string;
  defenderName: string;
  /** Cosmetic v1 trap art per fork, length 6. Optional: v2 art comes from events and the layout. */
  trapTypes?: ReplayTrapType[];
  /** Defender perspective: their own trophy change, as the client reported it (`DefenseReport.trophyDelta`). */
  defenderTrophyDelta?: number;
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
  /** Gold gained in this beat (store slice on a clean or countered resolve, vault loot on vaultOpen). */
  loot: number;
  /** `resolve` beats: what happened at this fork (rules v2 `eventAt`). Null on every other beat. */
  event: ForkEvent | null;
  /**
   * `resolve` beats (P4 replay v2): how the fork plays (clear, counter, hit, weak hit, guard fight),
   * the lead mouse, and what the raider's stage may draw there. See `looks.ts`. Unset on other beats.
   */
  look?: ForkLook;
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
