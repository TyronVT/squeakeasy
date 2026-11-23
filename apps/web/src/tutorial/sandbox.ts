// The tutorial's practice world. It never touches the GameClient: no wallet, no transactions, the
// same in mock and chain mode. Outcomes still come from the real rules (`resolveRaid`), exactly
// like the replay scenarios, so the tutorial shows how the game really plays. Pure: no React, no Pixi.
import {
  COLUMNS,
  defenderTrophyDelta,
  FORKS,
  GATE,
  LANES,
  resolveRaid,
  SHIELD_MIN,
  SQUAD_HP,
  TRAP_DMG,
  UPGRADES,
  type Lane,
  type Layout,
  type RaidOutcome,
  type Route,
} from '@squeakeasy/rules';
import type { DefenseReport, RaidResult } from '@/client/GameClient';

/** The sleeping rival. Cosmetic id (trap art), display name, and their hidden layout. */
export const RIVAL = {
  id: 'tutorial:nyx',
  name: 'Nyx',
  /** Traps per fork F1..F6, then the vault's back door. Fixed: the tutorial is the same for everyone. */
  layout: [1, 3, 0, 2, 1, 3, 2] as Layout,
  store: 1600,
  vault: 900,
} as const;

/** Your crew and the rival's crew are both fresh: level 1 HP, level 1 traps. */
export const CREW_HP = SQUAD_HP[0];
export const TRAP_DAMAGE = TRAP_DMG[0];

/** The new player's starting gold (matches a freshly registered burrow). */
export const START = { store: 600, vault: 400, trophies: 0 } as const;

/** The upgrade the tutorial buys: trap damage, level 1 → 2. */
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
  const outcome = resolveRaid(route, RIVAL.layout, CREW_HP, TRAP_DAMAGE, RIVAL.store, RIVAL.vault, 'rival');
  const loot = outcome.storeLoot + outcome.vaultLoot;
  return { route, outcome, handles: {}, toStore: loot, toVault: 0 };
}

/**
 * Nyx's counter-raid while you sleep: walks straight into your first three traps (so the defense
 * replay shows your traps working and Nyx going down at F3), and would have picked the wrong
 * back door. Columns after F3 are never reached, so their lanes don't matter.
 */
export function counterRoute(layout: Layout): Route {
  const route = layout.map((lane, col) => {
    if (col === GATE) return ((lane + 1) % LANES) as Lane;
    if (col < 3) return lane;
    return ((lane + 2) % LANES) as Lane;
  });
  return route;
}

/** The defense report for Nyx's counter-raid on `layout`, with your pantry and vault at that moment. */
export function counterRaid(layout: Layout, store: number, vault: number, at: number): DefenseReport {
  const route = counterRoute(layout);
  const outcome: RaidOutcome = resolveRaid(route, layout, CREW_HP, TRAP_DAMAGE, store, vault, 'rival');
  return {
    attacker: RIVAL.name,
    route,
    layout,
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

/** The full layout, or null while a column is still empty. */
export function completeDraft(draft: Draft): Layout | null {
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
