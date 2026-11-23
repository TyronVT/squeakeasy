// The /burrow piece editor's pure helpers (PIVOT §2.2–2.3): what a tap on a cell does to the draft,
// what the budget strip previews, and what each cell says to a screen reader. No React, no Pixi.
// Counts and budgets come from the rules package (`manifestOf`, `budgetOf`, `covers`, `PIECE_COST`);
// this file only decides whether an edit is allowed and words it.
import {
  budgetOf,
  covers,
  FORKS,
  GATE,
  isGuard,
  LANES,
  manifestOf,
  manifestProblem,
  PIECE_COST,
  PIECES,
  PLACED_KINDS,
  type Lane,
  type Layout,
  type Manifest,
  type PlacedKind,
} from '@squeakeasy/rules/v2';
import { randomRig, sameLayout, type LayoutLevels } from '@/client/layouts';

/** What the palette has picked: a piece to place, or the empty tag that clears a fork. */
export type EditorTool = PlacedKind | 'empty';

/** Palette order: every piece in rules order, then the empty tag. */
export const EDITOR_TOOLS: readonly EditorTool[] = [...PLACED_KINDS, 'empty'];

/** What the player may place, from `PlayerState` (`unlockedKinds`, `rigBudget`). */
export interface RigLimits {
  unlocked: readonly PlacedKind[];
  /** Rig points per layout. */
  budget: number;
}

export type PlaceResult =
  | { ok: true; layout: Layout; changed: boolean }
  | { ok: false; reason: 'locked' | 'budget'; message: string };

/** Rig points a layout spends (rules `budgetOf(manifestOf(...))`). */
export function layoutCost(layout: Layout): number {
  return budgetOf(manifestOf(layout));
}

/** "a Spike", "an Ember guard". */
export function withArticle(name: string): string {
  return `${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`;
}

function replaceFork(layout: Layout, col: number, kind: EditorTool, lane: Lane): Layout {
  return {
    vault: layout.vault,
    forks: layout.forks.map((f, j) => (j === col ? (kind === 'empty' ? { kind: 'empty', lane: 0 } : { kind, lane }) : { ...f })),
  };
}

/**
 * A tap on cell (col, lane) with `tool` picked:
 * - the back door moves the vault there (whatever the tool);
 * - the empty tag clears the fork;
 * - a piece takes the fork on that lane, replacing what it held (one piece per fork).
 * A locked piece is refused, and so is an edit that spends more than the budget (an edit that
 * spends less is always fine, even on a layout that was already over).
 */
export function placeAt(layout: Layout, col: number, lane: number, tool: EditorTool, limits: RigLimits): PlaceResult {
  if (!Number.isInteger(col) || col < 0 || col > GATE) throw new RangeError(`no column ${col}`);
  if (!Number.isInteger(lane) || lane < 0 || lane >= LANES) throw new RangeError(`no lane ${lane}`);
  const l = lane as Lane;
  if (col === GATE) {
    if (layout.vault === l) return { ok: true, layout, changed: false };
    return { ok: true, layout: { forks: layout.forks.map((f) => ({ ...f })), vault: l }, changed: true };
  }
  const fork = layout.forks[col]!;
  if (tool === 'empty') {
    if (fork.kind === 'empty') return { ok: true, layout, changed: false };
    return { ok: true, layout: replaceFork(layout, col, 'empty', 0), changed: true };
  }
  if (!limits.unlocked.includes(tool)) {
    return { ok: false, reason: 'locked', message: `${PIECES[tool].name} is still locked.` };
  }
  if (fork.kind === tool && fork.lane === l) return { ok: true, layout, changed: false };
  const next = replaceFork(layout, col, tool, l);
  const before = layoutCost(layout);
  const after = layoutCost(next);
  if (after > limits.budget && after > before) {
    const left = Math.max(0, limits.budget - (before - (fork.kind === 'empty' ? 0 : PIECE_COST[fork.kind])));
    return {
      ok: false,
      reason: 'budget',
      message: `Over budget: ${withArticle(PIECES[tool].name)} costs ${PIECE_COST[tool]}, and only ${left} ${left === 1 ? 'point is' : 'points are'} free there.`,
    };
  }
  return { ok: true, layout: next, changed: true };
}

/**
 * Rig points the picked piece would add (the budget strip's hollow tacks). Over a fork, what it
 * holds is subtracted (placing replaces it); with no fork in view, the piece's full cost.
 */
export function pendingCost(layout: Layout, tool: EditorTool | null, col: number | null = null): number {
  if (!tool || tool === 'empty') return 0;
  const cost = PIECE_COST[tool];
  if (col === null || col < 0 || col >= FORKS) return cost;
  const held = layout.forks[col]!;
  if (held.kind === tool) return 0;
  return Math.max(0, cost - (held.kind === 'empty' ? 0 : PIECE_COST[held.kind]));
}

/** The seal's plaintext problem for a draft (rules `manifestProblem`), or null when it can be sealed. */
export function sealProblem(layout: Layout, levels: LayoutLevels): string | null {
  return manifestProblem(manifestOf(layout), levels);
}

/** Lanes are 0-based in the rules, 1-based on screen. */
const laneNo = (lane: number) => lane + 1;

/** The lane a guard on `lane` also patrols (the next one, wrapping 4 → 1). */
export function guardFarLane(lane: Lane): Lane {
  return ((lane + 1) % LANES) as Lane;
}

/** True when the fork's piece is a guard on the last lane, which also covers lane 1. */
export function guardWraps(layout: Layout, col: number): boolean {
  const f = layout.forks[col];
  return !!f && f.kind !== 'empty' && isGuard(f.kind) && guardFarLane(f.lane) < f.lane;
}

/** The cell holds its column's piece (or the vault): drawn as pressed in the cell grid. */
export function cellPressed(layout: Layout, col: number, lane: number): boolean {
  if (col === GATE) return layout.vault === lane;
  const f = layout.forks[col];
  return !!f && f.kind !== 'empty' && f.lane === lane;
}

/**
 * Extra words for a cell's label ("Fork 3, lane 2: Ember guard here, also guards lane 3"), or null
 * for a bare cell. A guard's second lane says which guard covers it.
 */
export function cellNote(layout: Layout, col: number, lane: number): string | null {
  if (col === GATE) return layout.vault === lane ? 'vault here' : null;
  const f = layout.forks[col];
  if (!f || f.kind === 'empty') return null;
  const name = PIECES[f.kind].name;
  if (f.lane === lane) return isGuard(f.kind) ? `${name} here, also guards lane ${laneNo(guardFarLane(f.lane))}` : `${name} here`;
  if (covers(f, lane as Lane)) return `${name} from lane ${laneNo(f.lane)} guards here`;
  return null;
}

/** A one-line hint for the picked tool, under the palette. */
export function toolHint(tool: EditorTool): string {
  if (tool === 'empty') return 'Tap a fork to clear it. A bare fork costs nothing.';
  const p = PIECES[tool];
  const cost = PIECE_COST[tool];
  const pts = `${cost} ${cost === 1 ? 'point' : 'points'}`;
  if (p.guard) return `Tap a fork to post ${withArticle(p.name)} (${pts}). Guards patrol their lane and the next; lane 4 wraps to lane 1.`;
  if (p.element === 'plain') return `Tap a fork to set ${withArticle(p.name)} (${pts}). No crew can counter it.`;
  return `Tap a fork to set ${withArticle(p.name)} (${pts}).`;
}

/** Label of a palette tool (the empty tag included). */
export function toolName(tool: EditorTool): string {
  return tool === 'empty' ? 'Clear fork' : PIECES[tool].name;
}

/** The first unlocked piece (the palette's starting pick). */
export function defaultTool(unlocked: readonly PlacedKind[]): EditorTool {
  return PLACED_KINDS.find((k) => unlocked.includes(k)) ?? 'empty';
}

/** Keep the pick valid when the unlocks change (a locked pick falls back to the default). */
export function validTool(tool: EditorTool, unlocked: readonly PlacedKind[]): EditorTool {
  return tool === 'empty' || unlocked.includes(tool) ? tool : defaultTool(unlocked);
}

/**
 * Randomize: a valid rig at the player's levels (client/layouts `randomRig`), different from `not`
 * when it can be (a few tries).
 */
export function randomDraft(rand: () => number, levels: LayoutLevels, not: Layout | null): { layout: Layout; manifest: Manifest } {
  let rig = randomRig(rand, levels);
  for (let i = 0; i < 12 && not && sameLayout(rig.layout, not); i++) rig = randomRig(rand, levels);
  return rig;
}

/** One line per guard that wraps from lane 4 round to lane 1: "F3: the Frost guard on lane 4 also guards lane 1." */
export function wrapNotes(layout: Layout): string[] {
  const out: string[] = [];
  layout.forks.forEach((f, col) => {
    if (f.kind === 'empty' || !guardWraps(layout, col)) return;
    out.push(`F${col + 1}: the ${PIECES[f.kind].name} on lane ${laneNo(f.lane)} also guards lane ${laneNo(guardFarLane(f.lane))}.`);
  });
  return out;
}

/** The sound a successful edit makes. */
export function editSound(col: number, tool: EditorTool): 'uiClick' | 'trapClick' | 'guardSqueak' | 'poof' {
  if (col === GATE) return 'uiClick';
  if (tool === 'empty') return 'poof';
  return isGuard(tool) ? 'guardSqueak' : 'trapClick';
}
