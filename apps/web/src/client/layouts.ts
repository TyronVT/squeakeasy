// v2 layout helpers shared by the clients, the tutorial sandbox and the screens (PIVOT §2.2–2.3).
// Pure TS: no React, no Pixi. Game rules stay in @squeakeasy/rules/v2; this file only builds
// layouts (auto-fill, mock rivals and camps) and converts between lane lists and v2 layouts.
import { COLUMNS, FORKS, GATE, LANES } from '@squeakeasy/rules';
import {
  budgetFor,
  budgetOf,
  DEFAULT_RULES,
  isGuard,
  manifestOf,
  PIECES,
  PLACED_KINDS,
  unlockedKinds,
  type Lane,
  type Layout,
  type Manifest,
  type PieceKind,
  type PlacedKind,
} from '@squeakeasy/rules/v2';

/** The 7 lanes of a layout: each fork's lane (0 for an empty fork), then the vault lane. */
export function lanesOf(layout: Layout): Lane[] {
  return [...layout.forks.map((f) => f.lane), layout.vault];
}

/**
 * A v2 layout from 7 lanes. Fork j keeps `kinds[j]` (default: a spike); the last lane is the vault.
 * Used where a screen still edits lanes only (the v1 editor and the tutorial).
 */
export function layoutFromLanes(lanes: readonly Lane[], kinds?: readonly PieceKind[]): Layout {
  if (lanes.length !== COLUMNS) throw new RangeError(`expected ${COLUMNS} lanes`);
  return {
    forks: Array.from({ length: FORKS }, (_, j) => {
      const kind = kinds?.[j] ?? 'spike';
      return { kind, lane: kind === 'empty' ? 0 : (lanes[j] as Lane) };
    }),
    vault: lanes[GATE] as Lane,
  };
}

/** Same layout with new lanes, keeping every fork's kind (an empty fork stays empty, lane 0). */
export function withLanes(layout: Layout, lanes: readonly Lane[]): Layout {
  return layoutFromLanes(
    lanes,
    layout.forks.map((f) => f.kind),
  );
}

export function sameLayout(a: Layout, b: Layout): boolean {
  return a.vault === b.vault && a.forks.every((f, j) => f.kind === b.forks[j]?.kind && f.lane === b.forks[j]?.lane);
}

export function cloneLayout(l: Layout): Layout {
  return { forks: l.forks.map((f) => ({ ...f })), vault: l.vault };
}

/**
 * How a generated layout spends its budget (PIVOT §5's defender bots):
 * - `random`: any unlocked piece, a few bare forks;
 * - `stacker`: one element, as much of it as fits;
 * - `spreader`: a different piece at each fork, cheapest first;
 * - `guards`: guards first (when unlocked), spikes after.
 */
export type LayoutStyle = 'random' | 'stacker' | 'spreader' | 'guards';
export const LAYOUT_STYLES: readonly LayoutStyle[] = ['random', 'stacker', 'spreader', 'guards'];

export interface LayoutLevels {
  /** `kinds` upgrade level: which pieces may be placed. */
  kinds: number;
  /** `budget` upgrade level: rig points. */
  budget: number;
}

/** Rig points for a layout at these levels (or an explicit budget for camps). */
export function layoutBudget(levels: LayoutLevels): number {
  return budgetFor(levels.budget);
}

const randInt = (rand: () => number, n: number) => Math.floor(rand() * n);
const randLane = (rand: () => number) => randInt(rand, LANES) as Lane;

function shuffle<T>(rand: () => number, xs: T[]): T[] {
  for (let i = xs.length - 1; i > 0; i--) {
    const k = randInt(rand, i + 1);
    [xs[i], xs[k]] = [xs[k] as T, xs[i] as T];
  }
  return xs;
}

/** Order of preference for the next piece, per style. */
function preference(rand: () => number, style: LayoutStyle, allowed: PlacedKind[], j: number): PlacedKind[] {
  switch (style) {
    case 'stacker': {
      // Only the stack's element (fixed per layout by the caller), plain spikes as filler.
      return allowed;
    }
    case 'spreader': {
      const sorted = [...allowed].sort((a, b) => DEFAULT_RULES.cost[a] - DEFAULT_RULES.cost[b]);
      return sorted.map((_, i) => sorted[(i + j) % sorted.length] as PlacedKind);
    }
    case 'guards':
      return [...shuffle(rand, allowed.filter(isGuard)), ...shuffle(rand, allowed.filter((k) => !isGuard(k)))];
    case 'random':
      return shuffle(rand, [...allowed]);
  }
}

/**
 * A random layout that is valid at `levels`: only unlocked pieces, within the rig budget
 * (`budget` overrides it, e.g. for camps), at most one piece per fork.
 */
export function randomLayout(
  rand: () => number,
  levels: LayoutLevels,
  style: LayoutStyle = 'random',
  budget: number = layoutBudget(levels),
): Layout {
  let allowed = unlockedKinds(levels.kinds);
  if (style === 'stacker') {
    const elements = [...new Set(allowed.map((k) => PIECES[k].element).filter((e) => e !== 'plain'))];
    const pick = elements[randInt(rand, elements.length)];
    allowed = allowed.filter((k) => PIECES[k].element === pick || k === 'spike');
    // Most expensive first, so the stack is mostly the element.
    allowed.sort((a, b) => DEFAULT_RULES.cost[b] - DEFAULT_RULES.cost[a]);
  }
  const bareChance = style === 'random' ? 0.2 : 0.05;
  let left = Math.max(0, budget);
  const forks = Array.from({ length: FORKS }, () => ({ kind: 'empty' as PieceKind, lane: 0 as Lane }));
  // Fill forks in a random order so expensive pieces are not always up front.
  const order = shuffle(rand, Array.from({ length: FORKS }, (_, j) => j));
  order.forEach((j, n) => {
    if (rand() < bareChance) return;
    // Keep at least a spike's worth for each fork still to fill (but never spend below zero).
    const reserve = Math.min(left, FORKS - n - 1) * (style === 'spreader' || style === 'random' ? 1 : 0);
    const prefs = preference(rand, style, allowed, n);
    const kind = prefs.find((k) => DEFAULT_RULES.cost[k] <= left - reserve) ?? prefs.find((k) => DEFAULT_RULES.cost[k] <= left);
    if (!kind) return;
    left -= DEFAULT_RULES.cost[kind];
    forks[j] = { kind, lane: randLane(rand) };
  });
  return { forks, vault: randLane(rand) };
}

/** A layout and its honest manifest. */
export function randomRig(
  rand: () => number,
  levels: LayoutLevels,
  style: LayoutStyle = 'random',
  budget?: number,
): { layout: Layout; manifest: Manifest } {
  const layout = randomLayout(rand, levels, style, budget);
  return { layout, manifest: manifestOf(layout) };
}

/** Short public text for a manifest, as a block explorer would show it: "2 spike, 1 grate, 1 guardFrost · 7 pts". */
export function manifestText(m: Manifest): string {
  const parts = PLACED_KINDS.filter((k) => m[k] > 0).map((k) => `${m[k]} ${k}`);
  return `${parts.length ? parts.join(', ') : 'nothing'} · ${budgetOf(m)} pts`;
}
