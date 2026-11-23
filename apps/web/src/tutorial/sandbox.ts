// The tutorial's practice world. It never touches the GameClient: no wallet, no transactions, the
// same in mock and chain mode. Outcomes still come from the real rules (`resolveRaid`), exactly
// like the replay scenarios, so the tutorial shows how the game really plays. Pure: no React, no Pixi.
// P4: on rules v2 with the smallest change (every trap is a spike, both crews are plain). The
// tutorial's v2 chapters (manifest, crew, budget) come in P6.
import { COLUMNS, defenderTrophyDelta, SHIELD_MIN, TRAP_DMG, UPGRADES } from '@squeakeasy/rules';
import {
  CREW_HP as RULES_CREW_HP,
  DEFAULT_RULES,
  FORKS,
  GATE,
  LANES,
  manifestOf,
  PIECE_DAMAGE,
  resolveRaid,
  type Lane,
  type RaidOutcome,
  type Route,
} from '@squeakeasy/rules/v2';
import { PLAIN_CREW, type DefenseReport, type RaidResult } from '@/client/GameClient';
import { layoutFromLanes } from '@/client/layouts';

/** The sleeping rival. Cosmetic id (trap art), display name, and their hidden layout. */
export const RIVAL = {
  id: 'tutorial:nyx',
  name: 'Nyx',
  /** Spike lane per fork F1..F6, then the vault's back door. Fixed: the tutorial is the same for everyone. */
  lanes: [1, 3, 0, 2, 1, 3, 2] as Lane[],
  store: 1600,
  vault: 900,
} as const;

/** Nyx's sealed layout as the rules see it: a spike on every fork. */
export const RIVAL_LAYOUT = layoutFromLanes(RIVAL.lanes);

/** Crew HP and spike damage are rules constants in v2. */
export const CREW_HP = RULES_CREW_HP;
export const TRAP_DAMAGE = PIECE_DAMAGE;

/** The new player's starting gold (matches a freshly registered burrow). */
export const START = { store: 600, vault: 400, trophies: 0 } as const;

/**
 * The upgrade the tutorial buys: trap damage, level 1 → 2. v1 numbers, practice only: v2 removed
 * this track, and P6 replaces it with a v2 one.
 */
export const TUTORIAL_UPGRADE = {
  key: 'trap' as const,
  name: UPGRADES.trap.name,
  cost: UPGRADES.trap.cost(0),
  minutes: UPGRADES.trap.minutes(0),
  from: TRAP_DMG[0],
  to: TRAP_DMG[1],
};

/** Shutters after a defense (SPEC §1.1): the burrow can't be raided again for this long. */
export const SHUTTER_MINUTES = SHIELD_MIN;

/** The player's raid on Nyx: the real rules on Nyx's fixed layout. */
export function raidNyx(route: Route): RaidResult {
  const outcome = resolveRaid(route, PLAIN_CREW, RIVAL_LAYOUT, RIVAL.store, RIVAL.vault, 'rival', DEFAULT_RULES);
  const loot = outcome.storeLoot + outcome.vaultLoot;
  return { route, crew: PLAIN_CREW, outcome, handles: {}, toStore: loot, toVault: 0 };
}

/**
 * Nyx's counter-raid while you sleep: walks straight into your first traps (so the defense replay
 * shows your traps working; at 50 damage a spike, Nyx goes down at F2), and would have picked the
 * wrong back door. Columns after F3 are never reached, so their lanes don't matter.
 */
export function counterRoute(lanes: readonly Lane[]): Route {
  const route = lanes.map((lane, col) => {
    if (col === GATE) return ((lane + 1) % LANES) as Lane;
    if (col < 3) return lane;
    return ((lane + 2) % LANES) as Lane;
  });
  return route;
}

/** The defense report for Nyx's counter-raid on your `lanes` (spikes), with your pantry and vault at that moment. */
export function counterRaid(lanes: readonly Lane[], store: number, vault: number, at: number): DefenseReport {
  const route = counterRoute(lanes);
  const layout = layoutFromLanes(lanes);
  const outcome: RaidOutcome = resolveRaid(route, PLAIN_CREW, layout, store, vault, 'rival', DEFAULT_RULES);
  return {
    attacker: RIVAL.name,
    route,
    crew: PLAIN_CREW,
    layout,
    manifest: manifestOf(layout),
    slot: 0,
    autoFilled: false,
    outcome,
    at,
    trophyDelta: defenderTrophyDelta(outcome.stars),
  };
}

/** A layout being rigged: one lane per column, or null where nothing is placed yet. */
export type Draft = (Lane | null)[];

export const EMPTY_DRAFT: Draft = Array.from({ length: COLUMNS }, () => null);

export function placed(draft: Draft, forksOnly = false): number {
  return draft.filter((l, col) => l !== null && (!forksOnly || col < FORKS)).length;
}

/** The full set of lanes, or null while a column is still empty. */
export function completeDraft(draft: Draft): Lane[] | null {
  return draft.every((l): l is Lane => l !== null) ? [...draft] : null;
}

/** Fill the empty forks with random lanes (keeps what the player placed; the vault stays theirs to hide). */
export function fillForks(draft: Draft, rand: () => number = Math.random): Draft {
  return draft.map((l, col) => (l !== null || col === GATE ? l : (Math.floor(rand() * LANES) as Lane)));
}

/** First column still empty, forks before the back door; null when all are placed. */
export function nextEmpty(draft: Draft): number | null {
  const i = draft.findIndex((l) => l === null);
  return i < 0 ? null : i;
}

/** A clean route-pick helper: first column the player hasn't picked yet. */
export const nextUnpicked = nextEmpty;

/** "4h", "1h 30m". */
export function hoursLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}
