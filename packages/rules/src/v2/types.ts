// Rules v2, "Crews & Kinds" (docs/PIVOT.md §2–3). Lives beside v1 until the P1 gate passes.
import type { Lane, Stars, TargetKind } from '../types';

export type { Lane, Stars, TargetKind };

/** A crew mouse's element, or a hazard's. Index in `ELEMENTS` is the 2-bit code. */
export type Element = 'plain' | 'ember' | 'iron' | 'frost';
export type HazardElement = Exclude<Element, 'plain'>;

/** What a fork holds. `empty` is a bare fork. */
export type PieceKind = 'empty' | 'spike' | 'grate' | 'axe' | 'vent' | 'guardEmber' | 'guardIron' | 'guardFrost';
/** Every kind except `empty`: the pieces a manifest counts. */
export type PlacedKind = Exclude<PieceKind, 'empty'>;

/** One fork of a layout. For `empty` the lane is ignored (packs as given, 0 by convention). */
export interface ForkPiece {
  kind: PieceKind;
  lane: Lane;
}

export interface Layout {
  /** Length 6, one piece per fork F1..F6. */
  forks: ForkPiece[];
  /** Back-door lane at the gate. */
  vault: Lane;
}

/** Length 7: raider's lane per column (6 forks + the gate). Same as v1. */
export type Route = Lane[];

/** Three mice. Mouse i leads forks i and i + 3. */
export type Crew = readonly [Element, Element, Element];

/** Public count of each piece kind in a sealed layout. */
export type Manifest = Record<PlacedKind, number>;

/** What happened at a fork, as the raider sees it. Packed 2 bits per fork: 0 clear, 1 hit, 2 weak, 3 countered. */
export type ForkEvent = 'clear' | 'hit' | 'weak' | 'countered';

/** How the lead mouse meets a hazard. */
export type Matchup = 'normal' | 'weak' | 'counter';

/** What the chain lets the raider and defender decrypt after a v2 raid. */
export interface RaidOutcome {
  hpStart: number;
  /** Length 6, saturating (never below 0). */
  hpAfter: number[];
  /** Length 6. `clear` for every fork after the crew fell. */
  forkEvents: ForkEvent[];
  /** floor(defenderStore / 8) at raid time. */
  storeSlice: number;
  storeLoot: number;
  vaulted: boolean;
  vaultLoot: number;
  /** Public. */
  stars: Stars;
  /** From the raider's perspective. */
  trophyDelta: number;
}

/**
 * A sniff: a yes/no question about a sealed burrow. The question is public; only the asker decrypts the answer.
 * - `element`: is there any piece (hazard or guard) of `element` in forks `from..to` (0-based, inclusive)?
 * - `vaultUpper`: is the vault in lane 0 or 1?
 */
export type SniffQuestion =
  | { family: 'element'; element: HazardElement; from: number; to: number }
  | { family: 'vaultUpper' };

/** Every tunable the rules read. The simulation swaps these to test balance. */
export interface RulesConfig {
  crewHp: number;
  /** Damage of a spike or an element hazard on a normal hit. */
  pieceDamage: number;
  /** Damage of a guard mouse on a normal hit. */
  guardDamage: number;
  /** Damage multiplier when the hazard beats the lead mouse. */
  weakMultiplier: number;
  /** Rig points per piece kind. */
  cost: Record<PlacedKind, number>;
  /** Rig points per layout at `budget` level 0. */
  baseBudget: number;
  /**
   * When true, a fork pays its pantry slice only if the crew passes it clean or counters it: a hit
   * ("a spooked mouse drops the sack") costs that fork's slice even if the crew survives.
   */
  hitDropsSlice: boolean;
}
