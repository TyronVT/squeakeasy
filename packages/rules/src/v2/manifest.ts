import { FORKS } from '../constants';
import { CREW_UNLOCKS, DEFAULT_RULES, KIND_UNLOCKS, PLACED_KINDS, BUDGET_PER_LEVEL } from './constants';
import type { Crew, Element, ForkPiece, Layout, Manifest, PlacedKind, RulesConfig } from './types';

export function emptyManifest(): Manifest {
  return { spike: 0, grate: 0, axe: 0, vent: 0, guardEmber: 0, guardIron: 0, guardFrost: 0 };
}

/** Count of each piece kind in a layout. */
export function manifestOf(layout: Layout): Manifest {
  const m = emptyManifest();
  for (const f of layout.forks) if (f.kind !== 'empty') m[f.kind]++;
  return m;
}

export function manifestsEqual(a: Manifest, b: Manifest): boolean {
  return PLACED_KINDS.every((k) => a[k] === b[k]);
}

/** Pieces in a manifest. */
export function pieceCount(m: Manifest): number {
  return PLACED_KINDS.reduce((n, k) => n + m[k], 0);
}

/** Rig points a manifest spends. Checked in plaintext by the contract. */
export function budgetOf(m: Manifest, cfg: RulesConfig = DEFAULT_RULES): number {
  return PLACED_KINDS.reduce((n, k) => n + m[k] * cfg.cost[k], 0);
}

/** Rig points available at a `budget` upgrade level. */
export function budgetFor(budgetLevel: number, cfg: RulesConfig = DEFAULT_RULES): number {
  return cfg.baseBudget + BUDGET_PER_LEVEL * budgetLevel;
}

/** Pieces a defender may place at a `kinds` level. */
export function unlockedKinds(kindsLevel: number): PlacedKind[] {
  return KIND_UNLOCKS.slice(0, kindsLevel + 1).flat();
}

/** Crew elements a raider may pick at a `crew` level. */
export function unlockedElements(crewLevel: number): Element[] {
  return CREW_UNLOCKS.slice(0, crewLevel + 1).flat();
}

export function crewAllowed(crew: Crew, crewLevel: number): boolean {
  const ok = unlockedElements(crewLevel);
  return crew.every((e) => ok.includes(e));
}

/**
 * The plaintext checks on a manifest at seal time. Returns a player-facing reason, or null if it is fine.
 * (Whether the encrypted layout matches it is checked under encryption; see `effectiveLayout`.)
 */
export function manifestProblem(
  m: Manifest,
  levels: { kinds: number; budget: number },
  cfg: RulesConfig = DEFAULT_RULES,
): string | null {
  for (const k of PLACED_KINDS) {
    if (!Number.isInteger(m[k]) || m[k] < 0) return 'Piece counts must be whole numbers.';
  }
  if (pieceCount(m) > FORKS) return `Only ${FORKS} forks to fill.`;
  const allowed = unlockedKinds(levels.kinds);
  if (PLACED_KINDS.some((k) => m[k] > 0 && !allowed.includes(k))) return 'That piece is still locked.';
  if (budgetOf(m, cfg) > budgetFor(levels.budget, cfg)) return 'Over the rig budget.';
  return null;
}

export function layoutMatches(layout: Layout, m: Manifest): boolean {
  return manifestsEqual(manifestOf(layout), m);
}

const EMPTY_FORK: ForkPiece = { kind: 'empty', lane: 0 };

/**
 * What a raid actually meets. A layout that does not match its published manifest is treated
 * as all-empty forks (the cheater's burrow is undefended); the vault lane is kept.
 */
export function effectiveLayout(layout: Layout, m: Manifest): Layout {
  if (layoutMatches(layout, m)) return layout;
  return { forks: Array.from({ length: FORKS }, () => ({ ...EMPTY_FORK })), vault: layout.vault };
}
