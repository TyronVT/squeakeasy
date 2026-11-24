// Pack E (UI kit v2): pure helpers behind the components, so the counting and wording are tested
// without a DOM. Runtime-pure: no React, no CSS.
import {
  CREW_UNLOCKS,
  KIND_UNLOCKS,
  PIECES,
  PIECE_COST,
  PLACED_KINDS,
  UPGRADES,
  type Element,
  type Lane,
  type Manifest,
  type PlacedKind,
} from '@squeakeasy/rules/v2';
import { ELEMENT_LABEL, SCOUT_SPAN, type ScoutHalf } from '@/art/v2/contracts';

const nonNeg = (n: number): number => (Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0);

// ---------------------------------------------------------------------------------------------
// Budget pips
// ---------------------------------------------------------------------------------------------

/** used = a brass tack in its hole, pending = hollow preview tack, free = an empty hole, over = past the end of the strip. */
export type PipKind = 'used' | 'pending' | 'free' | 'over';

export interface PipSplit {
  pips: PipKind[];
  used: number;
  pending: number;
  free: number;
  /** Points past the budget (used + pending - total), 0 when it fits. */
  over: number;
}

/**
 * Splits a budget strip into pips: used first, then the pending preview (hollow), then free holes.
 * Anything past `total` becomes an `over` pip after the strip, so an overspend shows, not hides.
 */
export function splitPips(used: number, total: number, pending = 0): PipSplit {
  const t = nonNeg(total);
  const u = nonNeg(used);
  const p = nonNeg(pending);
  const usedIn = Math.min(u, t);
  const pendingIn = Math.min(p, t - usedIn);
  const free = t - usedIn - pendingIn;
  const over = Math.max(0, u + p - t);
  const pips: PipKind[] = [
    ...Array<PipKind>(usedIn).fill('used'),
    ...Array<PipKind>(pendingIn).fill('pending'),
    ...Array<PipKind>(free).fill('free'),
    ...Array<PipKind>(over).fill('over'),
  ];
  return { pips, used: usedIn, pending: pendingIn, free, over };
}

/** Text alternative: "Budget 7 of 12", plus the preview and any overspend. */
export function budgetLabel(used: number, total: number, pending = 0): string {
  const u = nonNeg(used);
  const t = nonNeg(total);
  const p = nonNeg(pending);
  let s = `Budget ${u} of ${t}`;
  if (p > 0) s += `, this piece adds ${p}`;
  const over = Math.max(0, u + p - t);
  if (over > 0) s += `, ${over} over`;
  return s;
}

// ---------------------------------------------------------------------------------------------
// Whiskers
// ---------------------------------------------------------------------------------------------

/** have = a whisker ready, spend = one the chosen question would use, short = the question needs it but it is gone, empty = regrowing. */
export type StrandKind = 'have' | 'spend' | 'short' | 'empty';

/**
 * One strand per whisker slot, left to right. The spend preview comes off the right end of the
 * whiskers you have; if the question costs more than you have, the missing ones show as `short`.
 */
export function whiskerStrands(have: number, max: number, spend = 0): StrandKind[] {
  const m = nonNeg(max);
  const h = Math.min(nonNeg(have), m);
  const s = nonNeg(spend);
  const out: StrandKind[] = [];
  for (let i = 0; i < m; i++) {
    if (i < h) out.push(i >= h - s ? 'spend' : 'have');
    else out.push(i < s ? 'short' : 'empty');
  }
  return out;
}

export function canSpend(have: number, spend: number): boolean {
  return nonNeg(spend) <= nonNeg(have);
}

/** Text alternative: "Whiskers 2 of 3", plus what the question costs. */
export function whiskerLabel(have: number, max: number, spend = 0): string {
  const h = Math.min(nonNeg(have), nonNeg(max));
  const s = nonNeg(spend);
  let out = `Whiskers ${h} of ${nonNeg(max)}`;
  if (s > 0) out += canSpend(h, s) ? `, this question uses ${s}` : `, this question needs ${s}: not enough yet`;
  return out;
}

// ---------------------------------------------------------------------------------------------
// Crew slots and scouts
// ---------------------------------------------------------------------------------------------

/** "F1" for fork index 0. */
export function forkName(i: number): string {
  return `F${i + 1}`;
}

/** Mouse i leads forks i and i + 3 (PIVOT §2.4): "leads F1 & F4". */
export function leadsLabel(index: 0 | 1 | 2): string {
  return `leads ${forkName(index)} & ${forkName(index + 3)}`;
}

/** Spoken form for screen readers: "leads forks 1 and 4". */
export function leadsSpoken(index: 0 | 1 | 2): string {
  return `leads forks ${index + 1} and ${index + 4}`;
}

/** "F1–F3" or "F4–F6". */
export function spanLabel(from: ScoutHalf): string {
  return `${forkName(from)}–${forkName(from + SCOUT_SPAN - 1)}`;
}

/** Spoken form: "forks 1 to 3". */
export function spanSpoken(from: ScoutHalf): string {
  return `forks ${from + 1} to ${from + SCOUT_SPAN}`;
}

/** Lanes are 0-based in the rules, 1-based on screen (as the cell grid says it). */
export function laneLabel(lane: Lane): string {
  return `Lane ${lane + 1}`;
}

// ---------------------------------------------------------------------------------------------
// Pieces and manifests
// ---------------------------------------------------------------------------------------------

export function pieceName(kind: PlacedKind): string {
  return PIECES[kind].name;
}

export function pieceElement(kind: PlacedKind): Element {
  return PIECES[kind].element;
}

export function pieceCost(kind: PlacedKind): number {
  return PIECE_COST[kind];
}

/** The kinds a manifest holds, in rules order, with their counts. Zero counts are left out. */
export function manifestEntries(m: Manifest): { kind: PlacedKind; count: number }[] {
  return PLACED_KINDS.filter((k) => (m[k] ?? 0) > 0).map((k) => ({ kind: k, count: m[k] }));
}

/** "Manifest: 2 Spikes ..." style summary for screen readers. */
export function manifestSummary(m: Manifest): string {
  const items = manifestEntries(m);
  if (items.length === 0) return 'Nothing rigged';
  const pieces = items.reduce((n, e) => n + e.count, 0);
  return `${pieces} ${pieces === 1 ? 'piece' : 'pieces'}: ${items.map((e) => `${e.count} × ${pieceName(e.kind)}`).join(', ')}`;
}

// ---------------------------------------------------------------------------------------------
// "Not yet" reasons for the locked state
// ---------------------------------------------------------------------------------------------

/** Level index of an unlock table a value first appears at, or -1. Players count from level 1 (index 0), as on /upgrades. */
function unlockLevel<T>(table: readonly (readonly T[])[], v: T): number {
  return table.findIndex((row) => row.includes(v));
}

export function pieceLockReason(kind: PlacedKind): string {
  const lvl = unlockLevel(KIND_UNLOCKS, kind);
  return lvl > 0 ? `Not yet: comes with ${UPGRADES.kinds.name} level ${lvl + 1}.` : 'Not yet.';
}

export function elementLockReason(el: Element): string {
  const lvl = unlockLevel(CREW_UNLOCKS, el);
  return lvl > 0 ? `Not yet: ${ELEMENT_LABEL[el]} mice join with ${UPGRADES.crew.name} level ${lvl + 1}.` : 'Not yet.';
}

export const SCOUT_LOCK_REASON = 'Not yet: a scout needs a whisker.';
export const SLOT_LOCK_REASON = 'Not yet: pick a target first.';
