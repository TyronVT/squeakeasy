// The privacy rule (SPEC §4): the client knows `hpAfter`, never the layout.
// Every reveal is derived from the HP trajectory plus the raider's own route.
import { FORKS, GATE } from './constants';
import type { Lane, RaidOutcome, Route } from './types';

function hpBefore(o: RaidOutcome, j: number): number {
  return j === 0 ? o.hpStart : (o.hpAfter[j - 1] ?? 0);
}

/** Did the crew reach column j (0..6, 6 = gate)? */
export function reached(o: RaidOutcome, j: number): boolean {
  return j === 0 || (o.hpAfter[j - 1] ?? 0) > 0;
}

/** Was the crew trapped at fork j? False for the gate and for unreached forks. */
export function trapped(o: RaidOutcome, j: number): boolean {
  return j < FORKS && reached(o, j) && (o.hpAfter[j] ?? 0) < hpBefore(o, j);
}

export function gateReached(o: RaidOutcome): boolean {
  return (o.hpAfter[FORKS - 1] ?? 0) > 0;
}

export type RevealKind = 'trap' | 'safe' | 'vault' | 'empty';

export interface RevealedCell {
  col: number;
  lane: Lane;
  kind: RevealKind;
}

/**
 * Cells the raider may see opened: only walked cells in reached columns.
 * Every other cell stays sealed.
 */
export function revealedCells(o: RaidOutcome, route: Route): RevealedCell[] {
  const cells: RevealedCell[] = [];
  for (let j = 0; j < FORKS; j++) {
    const lane = route[j];
    if (lane === undefined || !reached(o, j)) break;
    cells.push({ col: j, lane, kind: trapped(o, j) ? 'trap' : 'safe' });
  }
  const gateLane = route[GATE];
  if (gateLane !== undefined && gateReached(o)) {
    cells.push({ col: GATE, lane: gateLane, kind: o.vaulted ? 'vault' : 'empty' });
  }
  return cells;
}
