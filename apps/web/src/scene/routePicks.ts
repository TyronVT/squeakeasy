// Pure route-picking helpers for /raid (no Pixi), so the page can use them without pulling the
// scene into its first-load bundle (SPEC §11: Pixi and GSAP load only through dynamic imports).
import { COLUMNS, LANES as RULE_LANES, type Lane } from '@squeakeasy/rules';
import type { IntelDot } from '@/client/GameClient';

/** The player's picks so far: one lane (or null) per column, F1..F6 then the back door. */
export type RoutePicks = readonly (Lane | null)[];

export const EMPTY_PICKS: RoutePicks = Array.from({ length: COLUMNS }, () => null);

/** Pick `lane` in column `col` (replaces that column's pick). Out-of-range input is ignored. */
export function pickLane(picks: RoutePicks, col: number, lane: number): (Lane | null)[] {
  const next = normalisePicks(picks);
  if (!Number.isInteger(col) || col < 0 || col >= COLUMNS) return next;
  if (!Number.isInteger(lane) || lane < 0 || lane >= RULE_LANES) return next;
  next[col] = lane as Lane;
  return next;
}

/** Always length 7, with anything invalid as null. */
export function normalisePicks(picks: RoutePicks): (Lane | null)[] {
  return Array.from({ length: COLUMNS }, (_, j) => {
    const v = picks[j];
    return v !== null && v !== undefined && Number.isInteger(v) && v >= 0 && v < RULE_LANES ? v : null;
  });
}

/** A full route (all 7 columns picked), or null. */
export function completeRoute(picks: RoutePicks): Lane[] | null {
  const p = normalisePicks(picks);
  return p.every((v): v is Lane => v !== null) ? p : null;
}

/** How many columns have a pick. */
export function pickedCount(picks: RoutePicks): number {
  return normalisePicks(picks).filter((v) => v !== null).length;
}

/** A random full route. */
export function randomRoute(random: () => number = Math.random): Lane[] {
  return Array.from({ length: COLUMNS }, () => Math.min(RULE_LANES - 1, Math.floor(random() * RULE_LANES)) as Lane);
}

export type IntelKind = 'trapped' | 'clear' | 'noVault' | 'vault';

export interface IntelPlacement {
  col: number;
  lane: Lane;
  kind: IntelKind;
}

/**
 * Where to draw intel dots: exactly the cells in the intel list (valid ones, first entry wins per
 * cell), nothing else. Forks: trapped / clear. The back door: no vault there / the vault was there.
 */
export function intelPlacements(intel: readonly Pick<IntelDot, 'col' | 'lane' | 'bad'>[]): IntelPlacement[] {
  const seen = new Set<string>();
  const out: IntelPlacement[] = [];
  for (const d of intel) {
    if (!Number.isInteger(d.col) || d.col < 0 || d.col >= COLUMNS) continue;
    if (!Number.isInteger(d.lane) || d.lane < 0 || d.lane >= RULE_LANES) continue;
    const k = `${d.col}:${d.lane}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const gate = d.col === COLUMNS - 1;
    out.push({ col: d.col, lane: d.lane as Lane, kind: gate ? (d.bad ? 'noVault' : 'vault') : d.bad ? 'trapped' : 'clear' });
  }
  return out;
}

/** Words for the CellGrid label ("intel: trapped last time"). */
export function intelWords(kind: IntelKind): string {
  switch (kind) {
    case 'trapped':
      return 'intel: trapped last time';
    case 'clear':
      return 'intel: clear last time';
    case 'noVault':
      return 'intel: no vault here last time';
    case 'vault':
      return 'intel: vault here last time';
  }
}

