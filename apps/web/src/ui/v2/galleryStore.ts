// Tiny module store behind the "UI kit v2" gallery cards: gallery actions are static closures, so
// the buttons change this store and the cards read it with useSyncExternalStore. Pure reducers
// below are unit-tested; no React here.
import {
  emptyManifest,
  PIECE_COST,
  RIG_BUDGET,
  WHISKERS_MAX,
  WHISKERS_PER_SNIFF,
  WHISKERS_PER_VAULT_SNIFF,
  type Element,
  type Lane,
  type Manifest,
  type PlacedKind,
} from '@squeakeasy/rules/v2';
import type { ScoutHalf } from '@/art/v2/contracts';
import { canSpend } from './logic';

export const DEMO_MANIFESTS: readonly Manifest[] = [
  { ...emptyManifest(), spike: 2, grate: 1, axe: 1, guardFrost: 1 },
  { ...emptyManifest(), vent: 2, guardEmber: 1, guardIron: 1 },
  { ...emptyManifest(), spike: 3, grate: 2, axe: 1, vent: 1, guardEmber: 1 },
  emptyManifest(),
];

/** Elements a crew slot cycles through in the gallery ("Next element"). */
export const DEMO_ELEMENT_CYCLE: readonly (Element | null)[] = ['plain', 'ember', 'iron', 'frost', null];

export interface KitDemoState {
  pick: PlacedKind | null;
  budgetUsed: number;
  budgetPending: number;
  budgetTotal: number;
  whiskers: number;
  whiskerSpend: number;
  manifestIx: number;
  slot: 0 | 1 | 2 | null;
  crew: readonly [Element | null, Element | null, Element | null];
  scout: { lane: Lane; from: ScoutHalf } | null;
  iconSize: number;
  /** Bumped by "Replay" buttons: cards key on it so mount animations play again. */
  nonce: number;
}

export const INITIAL_DEMO: KitDemoState = {
  pick: null,
  budgetUsed: 7,
  budgetPending: 0,
  budgetTotal: RIG_BUDGET,
  whiskers: WHISKERS_MAX,
  whiskerSpend: WHISKERS_PER_SNIFF,
  manifestIx: 0,
  slot: null,
  crew: ['ember', null, 'frost'],
  scout: null,
  iconSize: 32,
  nonce: 0,
};

/** The piece "Add piece" places (a two-point element hazard). */
const ADD_KIND: PlacedKind = 'axe';
/** The piece "Preview guard" previews. */
const PREVIEW_KIND: PlacedKind = 'guardIron';

export const reducers = {
  addPiece: (s: KitDemoState): KitDemoState => ({
    ...s,
    budgetUsed: Math.min(s.budgetTotal, s.budgetUsed + PIECE_COST[ADD_KIND]),
  }),
  togglePreview: (s: KitDemoState): KitDemoState => ({
    ...s,
    budgetPending: s.budgetPending > 0 ? 0 : PIECE_COST[PREVIEW_KIND],
  }),
  clearBudget: (s: KitDemoState): KitDemoState => ({ ...s, budgetUsed: 0, budgetPending: 0 }),
  spendWhiskers: (s: KitDemoState): KitDemoState =>
    canSpend(s.whiskers, s.whiskerSpend) ? { ...s, whiskers: s.whiskers - s.whiskerSpend } : s,
  toggleVault: (s: KitDemoState): KitDemoState => ({
    ...s,
    whiskerSpend: s.whiskerSpend === WHISKERS_PER_VAULT_SNIFF ? WHISKERS_PER_SNIFF : WHISKERS_PER_VAULT_SNIFF,
  }),
  refill: (s: KitDemoState): KitDemoState => ({ ...s, whiskers: WHISKERS_MAX }),
  nextManifest: (s: KitDemoState): KitDemoState => ({ ...s, manifestIx: (s.manifestIx + 1) % DEMO_MANIFESTS.length }),
  pickPiece: (s: KitDemoState, kind: PlacedKind): KitDemoState => ({ ...s, pick: s.pick === kind ? null : kind }),
  clearPick: (s: KitDemoState): KitDemoState => ({ ...s, pick: null, slot: null, scout: null }),
  pickSlot: (s: KitDemoState, slot: 0 | 1 | 2): KitDemoState => ({ ...s, slot: s.slot === slot ? null : slot }),
  /** Gives the picked slot (or mouse 1) the next element in the cycle, then an empty slot. */
  nextElement: (s: KitDemoState): KitDemoState => {
    const i = s.slot ?? 0;
    const at = DEMO_ELEMENT_CYCLE.indexOf(s.crew[i]);
    const next = DEMO_ELEMENT_CYCLE[(at + 1) % DEMO_ELEMENT_CYCLE.length] ?? null;
    const crew = [...s.crew] as [Element | null, Element | null, Element | null];
    crew[i] = next;
    return { ...s, crew };
  },
  pickScout: (s: KitDemoState, lane: Lane, from: ScoutHalf): KitDemoState => ({
    ...s,
    scout: s.scout && s.scout.lane === lane && s.scout.from === from ? null : { lane, from },
  }),
  toggleIconSize: (s: KitDemoState): KitDemoState => ({ ...s, iconSize: s.iconSize === 32 ? 16 : s.iconSize === 16 ? 48 : 32 }),
  replay: (s: KitDemoState): KitDemoState => ({ ...s, nonce: s.nonce + 1 }),
};

// ---------------------------------------------------------------------------------------------
// The store
// ---------------------------------------------------------------------------------------------

let state: KitDemoState = INITIAL_DEMO;
const listeners = new Set<() => void>();

export function getDemo(): KitDemoState {
  return state;
}

export function subscribeDemo(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function updateDemo(fn: (s: KitDemoState) => KitDemoState): void {
  const next = fn(state);
  if (next === state) return;
  state = next;
  for (const l of listeners) l();
}
