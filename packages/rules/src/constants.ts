// Placeholder balancing numbers (SPEC §4). Keep every tunable here.

/** Forks F1..F6 occupy columns 0..5; the gate (back door) is column 6. */
export const FORKS = 6;
export const GATE = FORKS;
/** Columns in a layout or route: 6 forks + the gate. */
export const COLUMNS = FORKS + 1;
export const LANES = 4;

/** Trap damage by defender trap level (index = level - 1). */
export const TRAP_DMG = [40, 50, 60, 70, 80] as const;
/** Crew HP by raider squad level (index = level - 1). */
export const SQUAD_HP = [100, 120, 140, 160, 180] as const;
/** Pantry cap by store level. */
export const STORE_CAP = [2000, 3000, 4500, 6500, 9000] as const;
export const PRODUCTION_PER_HOUR = [120, 160, 210, 270, 340] as const;

export const ENERGY_MAX = 5;
export const ENERGY_REGEN_MIN = 120;
export const SHIELD_MIN = 240;
export const RERIG_FEE = 50;
/** Layout slots before the +1 slot upgrade. */
export const BASE_DECK = 3;

/** Pantry slice per survived fork: floor(store / STORE_SLICE_DIV). */
export const STORE_SLICE_DIV = 8;
/** Vault loot on a successful vault hit: floor(vault / VAULT_LOOT_DIV). */
export const VAULT_LOOT_DIV = 2;

/** Trophy deltas (raider perspective unless noted). */
export const TROPHY = {
  rivalPerStar: 10,
  rivalZeroStars: -5,
  campPerStar: 2,
  /** Defender perspective, vs a rival raid. */
  defendPerStar: -8,
  defendZeroStars: 6,
} as const;

/** Upgrade tracks (prototype values). `max` is the highest level index; cost in gold, time in game minutes. */
export const UPGRADES = {
  trap: { name: 'Trap damage', max: 4, cost: (l: number) => 250 * (l + 1), minutes: (l: number) => 60 * (l + 1) },
  hp: { name: 'Crew HP', max: 4, cost: (l: number) => 250 * (l + 1), minutes: (l: number) => 60 * (l + 1) },
  cap: { name: 'Pantry size', max: 4, cost: (l: number) => 200 * (l + 1), minutes: (l: number) => 90 * (l + 1) },
  prod: { name: 'Gold mine', max: 4, cost: (l: number) => 300 * (l + 1), minutes: (l: number) => 120 * (l + 1) },
  slot: { name: 'Fourth layout slot', max: 1, cost: () => 800, minutes: () => 180 },
} as const;
export type UpgradeKey = keyof typeof UPGRADES;
export const UPGRADE_KEYS = Object.keys(UPGRADES) as UpgradeKey[];

/** Matchmaking: targets within ± this many trophies. */
export const TROPHY_BAND = 150;
/** Rival pantries refill this much per game hour, up to the cap below (prototype). */
export const RIVAL_PRODUCTION_PER_HOUR = 80;
export const RIVAL_STORE_CAP = 2600;
/** Chance a raided rival re-rigs the slot that defended (prototype). */
export const RIVAL_RERIG_CHANCE = 0.5;
/** Crew HP of the mock attackers who raid you while you sleep (prototype). */
export const INCOMING_RAIDER_HP = 140;
/** Sleep 8h = 3 h, then an incoming raid attempt, then 5 h (prototype). */
export const SLEEP_SPLIT = [180, 300] as const;
export const DAY_MIN = 1440;

/** League by trophies (prototype thresholds). */
export function leagueFor(trophies: number): 'Bronze' | 'Silver' | 'Gold' | 'Crystal' {
  return trophies < 150 ? 'Bronze' : trophies < 300 ? 'Silver' : trophies < 500 ? 'Gold' : 'Crystal';
}
