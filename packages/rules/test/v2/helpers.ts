import { COLUMNS, DEFAULT_RULES, FORKS, LANES, PIECE_KINDS, resolveRaid, type Crew, type Element, type ForkPiece, type Lane, type Layout, type PieceKind, type Route, type RulesConfig, type TargetKind } from '../../src/v2';

export const P = (kind: PieceKind, lane: Lane = 0): ForkPiece => ({ kind, lane });
export const E: ForkPiece = P('empty');
export const lay = (forks: ForkPiece[], vault: Lane = 3): Layout => ({ forks, vault });
export const bare = (vault: Lane = 3): Layout => lay(Array.from({ length: FORKS }, () => P('empty')), vault);
/** Layout with one piece at fork j and nothing else. */
export const only = (j: number, piece: ForkPiece, vault: Lane = 3): Layout => {
  const l = bare(vault);
  l.forks[j] = piece;
  return l;
};
export const R = (...l: Lane[]): Route => l;
export const C = (a: Element, b: Element, c: Element): Crew => [a, b, c];
export const PLAIN = C('plain', 'plain', 'plain');

export function randomLayout(rand: () => number): Layout {
  return {
    forks: Array.from({ length: FORKS }, () => ({
      kind: PIECE_KINDS[Math.floor(rand() * PIECE_KINDS.length)] as PieceKind,
      lane: Math.floor(rand() * LANES) as Lane,
    })),
    vault: Math.floor(rand() * LANES) as Lane,
  };
}

export function randomRoute(rand: () => number): Route {
  return Array.from({ length: COLUMNS }, () => Math.floor(rand() * LANES) as Lane);
}

const ELS: Element[] = ['plain', 'ember', 'iron', 'frost'];
export function randomCrew(rand: () => number): Crew {
  return [0, 1, 2].map(() => ELS[Math.floor(rand() * 4)] as Element) as unknown as Crew;
}

/** Fixed numbers for tests (the original starting values), so tests do not move when balance constants do. */
export const T: RulesConfig = { ...DEFAULT_RULES, crewHp: 100, pieceDamage: 40, guardDamage: 30, weakMultiplier: 2, baseBudget: 10, hitDropsSlice: false, vaultLootDiv: 2 };

export const raid = (route: Route, crew: Crew, layout: Layout, store: number, vault: number, kind: TargetKind = 'rival', cfg: RulesConfig = T) =>
  resolveRaid(route, crew, layout, store, vault, kind, cfg);
