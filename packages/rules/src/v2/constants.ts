// Rules v2 constants (docs/PIVOT.md §2). These are the rules of the last simulation round
// (docs/balance/report.md, round 5): damage 50, guards 35, budget 12, a hit costs that fork's pantry
// slice, the vault sniff costs 2 whiskers (all from round 4), and a vaulted raid takes a quarter of the
// vault (round 5, P6). PIVOT §2's starting values were damage 40, guards 30, budget 10, hits keep their
// slice, every sniff costs 1, half the vault.
import type { Element, HazardElement, PieceKind, PlacedKind, RulesConfig } from './types';

export { COLUMNS, FORKS, GATE, LANES, STORE_SLICE_DIV, TROPHY } from '../constants';

/** Element by 2-bit code: 0 plain, 1 ember, 2 iron, 3 frost. */
export const ELEMENTS = ['plain', 'ember', 'iron', 'frost'] as const satisfies readonly Element[];
export const HAZARD_ELEMENTS = ['ember', 'iron', 'frost'] as const satisfies readonly HazardElement[];

/** Each element beats exactly one other: Frost beats Iron, Ember beats Frost, Iron beats Ember. */
export const BEATS: Record<HazardElement, HazardElement> = { frost: 'iron', ember: 'frost', iron: 'ember' };

export const PLACED_KINDS = [
  'spike',
  'grate',
  'axe',
  'vent',
  'guardEmber',
  'guardIron',
  'guardFrost',
] as const satisfies readonly PlacedKind[];
export const PIECE_KINDS = ['empty', ...PLACED_KINDS] as const satisfies readonly PieceKind[];

export interface PieceInfo {
  element: Element;
  guard: boolean;
  name: string;
}

export const PIECES: Record<PlacedKind, PieceInfo> = {
  spike: { element: 'plain', guard: false, name: 'Spike' },
  grate: { element: 'ember', guard: false, name: 'Ember grate' },
  axe: { element: 'iron', guard: false, name: 'Swinging axe' },
  vent: { element: 'frost', guard: false, name: 'Frost vent' },
  guardEmber: { element: 'ember', guard: true, name: 'Ember guard' },
  guardIron: { element: 'iron', guard: true, name: 'Iron guard' },
  guardFrost: { element: 'frost', guard: true, name: 'Frost guard' },
};

/** Crew HP is a constant in v2: no upgrade raises it. */
export const CREW_HP = 100;
export const PIECE_DAMAGE = 50;
export const GUARD_DAMAGE = 35;
export const WEAK_MULTIPLIER = 2;
/** Rig points per layout before the `budget` upgrade. */
export const RIG_BUDGET = 12;
/** +1 rig point per `budget` level. */
export const BUDGET_PER_LEVEL = 1;

/**
 * A vaulted raid takes floor(vault / VAULT_LOOT_DIV). v1 takes half (`../constants`); v2 takes a quarter
 * since P6's balance re-run (round 5): the repeat-raid snowball and the vault rate after sniffing were
 * mostly the vault's weight. A power of two, so the contract keeps a shift.
 */
export const VAULT_LOOT_DIV = 4;

export const PIECE_COST: Record<PlacedKind, number> = {
  spike: 1,
  grate: 2,
  axe: 2,
  vent: 2,
  guardEmber: 3,
  guardIron: 3,
  guardFrost: 3,
};

export const DEFAULT_RULES: Readonly<RulesConfig> = Object.freeze({
  crewHp: CREW_HP,
  pieceDamage: PIECE_DAMAGE,
  guardDamage: GUARD_DAMAGE,
  weakMultiplier: WEAK_MULTIPLIER,
  cost: PIECE_COST,
  baseBudget: RIG_BUDGET,
  hitDropsSlice: true,
  vaultLootDiv: VAULT_LOOT_DIV,
});

/** Sniff currency: whiskers, a public counter. Cap before the `nose` upgrade. */
export const WHISKERS_MAX = 3;
/** +1 whisker cap per `nose` level. */
export const WHISKERS_PER_NOSE = 1;
/** One whisker back every this many game minutes (the balance sim does not model regen; kept in P6). */
export const WHISKER_REGEN_MIN = 240;
/** Whiskers a scout costs. */
export const WHISKERS_PER_SNIFF = 1;
/** The vault question costs both of a seal's sniffs, so a raider picks the vault or two scouts (PIVOT §2.9). */
export const WHISKERS_PER_VAULT_SNIFF = 2;
/**
 * Sniffs per target per seal, counted in whiskers' worth: one raider may spend at most this many whiskers
 * on one target's current seal (two scouts, or the vault question). A re-seal starts the count again.
 */
export const SNIFFS_PER_SEAL = 2;
/** Forks a scout walks. */
export const SCOUT_FORKS = 3;
/** Where a scout may start (0-based fork): F1–F3 or F4–F6. */
export const SCOUT_STARTS = [0, 3] as const;
/** The two lanes the `vaultUpper` sniff asks about. */
export const UPPER_LANES = [0, 1] as const;

/** A revenge token lasts this many game minutes and is single-use. */
export const REVENGE_TTL_MIN = 1440;
/** Energy a raid costs (as in v1 and the contract). */
export const RAID_ENERGY_COST = 1;
/** Energy a revenge raid costs: none. It also ignores the rival's shutters. */
export const REVENGE_ENERGY_COST = 0;

/** Pieces unlocked at each `kinds` level (cumulative). */
export const KIND_UNLOCKS: readonly (readonly PlacedKind[])[] = [
  ['spike', 'grate'],
  ['axe'],
  ['vent'],
  ['guardEmber', 'guardIron', 'guardFrost'],
];
/** Crew elements unlocked at each `crew` level (cumulative). */
export const CREW_UNLOCKS: readonly (readonly Element[])[] = [['plain', 'ember'], ['iron'], ['frost']];

/**
 * Gold for the `kinds` level that unlocks guards (its last one, level index `UPGRADES.kinds.max - 1`): guards are
 * the strongest unlock, so they cost more than the track's 300-per-level step (owner's call, P7 open question 5).
 */
export const GUARD_UNLOCK_COST = 1500;

/**
 * v2 upgrade tracks (PIVOT §2.7). `trap` and `hp` are gone: damage and HP are constants.
 * The new tracks reuse the gold tracks' per-level steps, except the guards level of `kinds`
 * (`GUARD_UNLOCK_COST`). The balance sim does not model upgrades, so P6 kept the other costs and the times
 * untuned; the contract (`upgradeCost`, `upgradeMinutes`) and the mock match them.
 */
export const UPGRADES = {
  cap: { name: 'Pantry size', max: 4, cost: (l: number) => 200 * (l + 1), minutes: (l: number) => 90 * (l + 1) },
  prod: { name: 'Gold mine', max: 4, cost: (l: number) => 300 * (l + 1), minutes: (l: number) => 120 * (l + 1) },
  slot: { name: 'Fourth layout slot', max: 1, cost: () => 800, minutes: () => 180 },
  kinds: {
    name: 'Trap kinds',
    max: KIND_UNLOCKS.length - 1,
    cost: (l: number) => (l === KIND_UNLOCKS.length - 2 ? GUARD_UNLOCK_COST : 300 * (l + 1)),
    minutes: (l: number) => 90 * (l + 1),
  },
  crew: { name: 'Crew elements', max: CREW_UNLOCKS.length - 1, cost: (l: number) => 300 * (l + 1), minutes: (l: number) => 90 * (l + 1) },
  budget: { name: 'Rig budget', max: 3, cost: (l: number) => 250 * (l + 1), minutes: (l: number) => 60 * (l + 1) },
  nose: { name: 'Keen nose', max: 2, cost: (l: number) => 250 * (l + 1), minutes: (l: number) => 60 * (l + 1) },
} as const;
export type UpgradeKey = keyof typeof UPGRADES;
export const UPGRADE_KEYS = Object.keys(UPGRADES) as UpgradeKey[];
