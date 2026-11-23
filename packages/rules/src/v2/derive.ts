// The privacy rule, v2 (PIVOT §3.2). The client knows `hpAfter` and `forkEvents`, never the layout.
import { FORKS, GATE } from '../constants';
import { DEFAULT_RULES } from './constants';
import type { ForkEvent, Lane, RaidOutcome, Route, RulesConfig } from './types';

function hpBefore(o: RaidOutcome, j: number): number {
  return j === 0 ? o.hpStart : (o.hpAfter[j - 1] ?? 0);
}

/** Did the crew reach column j (0..6, 6 = gate)? */
export function reached(o: RaidOutcome, j: number): boolean {
  return j === 0 || (o.hpAfter[j - 1] ?? 0) > 0;
}

export function gateReached(o: RaidOutcome): boolean {
  return (o.hpAfter[FORKS - 1] ?? 0) > 0;
}

/** Event at fork j, or null for the gate and unreached forks. */
export function eventAt(o: RaidOutcome, j: number): ForkEvent | null {
  if (j >= FORKS || !reached(o, j)) return null;
  return o.forkEvents[j] ?? 'clear';
}

/** HP lost at fork j (0 for unreached forks). */
export function damageAt(o: RaidOutcome, j: number): number {
  if (j >= FORKS || !reached(o, j)) return 0;
  return hpBefore(o, j) - (o.hpAfter[j] ?? 0);
}

/**
 * Pantry gold the crew picked up at fork j: the store slice when the crew still stands after it and,
 * with `hitDropsSlice`, passed it clean or countered it. 0 for unreached forks. Sums to `storeLoot`.
 */
export function lootAt(o: RaidOutcome, j: number, cfg: RulesConfig = DEFAULT_RULES): number {
  if (j >= FORKS || !reached(o, j) || (o.hpAfter[j] ?? 0) <= 0) return 0;
  if (cfg.hitDropsSlice && damageAt(o, j) > 0) return 0;
  return o.storeSlice;
}

/**
 * Whether a hit came from a guard mouse, told apart by its damage (guards hit softer).
 * HP saturates at 0, so a killing blow may not say; then and for clear or countered forks it is `unknown`.
 */
export function hitSource(o: RaidOutcome, j: number, cfg: RulesConfig = DEFAULT_RULES): 'piece' | 'guard' | 'unknown' {
  const ev = eventAt(o, j);
  if (ev !== 'hit' && ev !== 'weak') return 'unknown';
  const dmg = damageAt(o, j);
  const mult = ev === 'weak' ? cfg.weakMultiplier : 1;
  if ((o.hpAfter[j] ?? 0) > 0) {
    if (dmg === cfg.guardDamage * mult) return 'guard';
    if (dmg === cfg.pieceDamage * mult) return 'piece';
  }
  return 'unknown';
}

export type RevealKind = ForkEvent | 'vault' | 'empty';

export interface RevealedCell {
  col: number;
  lane: Lane;
  kind: RevealKind;
  damage: number;
}

/** Cells the raider may see opened: only walked cells in reached columns. Every other cell stays sealed. */
export function revealedCells(o: RaidOutcome, route: Route): RevealedCell[] {
  const cells: RevealedCell[] = [];
  for (let j = 0; j < FORKS; j++) {
    const lane = route[j];
    const ev = eventAt(o, j);
    if (lane === undefined || ev === null) break;
    cells.push({ col: j, lane, kind: ev, damage: damageAt(o, j) });
  }
  const gateLane = route[GATE];
  if (gateLane !== undefined && gateReached(o)) {
    cells.push({ col: GATE, lane: gateLane, kind: o.vaulted ? 'vault' : 'empty', damage: 0 });
  }
  return cells;
}
