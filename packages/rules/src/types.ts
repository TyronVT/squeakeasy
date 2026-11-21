export type Lane = 0 | 1 | 2 | 3;
/** Length 7: trap lane per fork [0..5], vault lane at the gate [6]. */
export type Layout = Lane[];
/** Length 7: raider's lane per column. */
export type Route = Lane[];

export type Stars = 0 | 1 | 2 | 3;
export type TargetKind = 'rival' | 'camp';

/** What the chain lets the raider and defender decrypt after a raid. */
export interface RaidOutcome {
  hpStart: number;
  /** Length 6, saturating (never below 0). */
  hpAfter: number[];
  trapDamage: number;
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
