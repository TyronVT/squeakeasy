import { COLUMNS, FORKS, GATE, LANES, STORE_SLICE_DIV, VAULT_LOOT_DIV } from '../constants';
import { isLane, raiderTrophyDelta, starsFor } from '../resolveRaid';
import { BEATS, DEFAULT_RULES, ELEMENTS, PIECES, PIECE_KINDS } from './constants';
import type {
  Crew,
  Element,
  ForkEvent,
  ForkPiece,
  Lane,
  Layout,
  Matchup,
  PieceKind,
  RaidOutcome,
  Route,
  RulesConfig,
  TargetKind,
} from './types';

export function isElement(e: unknown): e is Element {
  return (ELEMENTS as readonly unknown[]).includes(e);
}

export function isPieceKind(k: unknown): k is PieceKind {
  return (PIECE_KINDS as readonly unknown[]).includes(k);
}

export function elementOf(kind: PieceKind): Element | null {
  return kind === 'empty' ? null : PIECES[kind].element;
}

export function isGuard(kind: PieceKind): boolean {
  return kind !== 'empty' && PIECES[kind].guard;
}

/** The crew mouse leading fork j: mouse 1 leads F1 and F4, mouse 2 F2 and F5, mouse 3 F3 and F6. */
export function leadAt(crew: Crew, j: number): Element {
  return crew[j % 3] as Element;
}

/** Lead mouse against a hazard. Plain never counters and is never weak. */
export function matchup(lead: Element, hazard: Element): Matchup {
  if (lead === 'plain' || hazard === 'plain') return 'normal';
  if (BEATS[lead] === hazard) return 'counter';
  if (BEATS[hazard] === lead) return 'weak';
  return 'normal';
}

/** Lanes a piece covers: its own, and for a guard also the next one (wrapping 3 → 0). */
export function covers(piece: ForkPiece, lane: Lane): boolean {
  if (piece.kind === 'empty') return false;
  if (piece.lane === lane) return true;
  return isGuard(piece.kind) && (piece.lane + 1) % LANES === lane;
}

/** Event and damage when a crew led by `lead` walks `lane` at a fork holding `piece`. */
export function forkResult(
  piece: ForkPiece,
  lane: Lane,
  lead: Element,
  cfg: RulesConfig = DEFAULT_RULES,
): { event: ForkEvent; damage: number } {
  if (!covers(piece, lane)) return { event: 'clear', damage: 0 };
  const base = isGuard(piece.kind) ? cfg.guardDamage : cfg.pieceDamage;
  const m = matchup(lead, elementOf(piece.kind) as Element);
  if (m === 'counter') return { event: 'countered', damage: 0 };
  if (m === 'weak') return { event: 'weak', damage: base * cfg.weakMultiplier };
  return { event: 'hit', damage: base };
}

export function assertRoute(route: readonly unknown[]): asserts route is Route {
  if (route.length !== COLUMNS || !route.every(isLane)) {
    throw new RangeError(`route must be ${COLUMNS} lanes in 0..${LANES - 1}`);
  }
}

export function assertCrew(crew: readonly unknown[]): asserts crew is Crew {
  if (crew.length !== 3 || !crew.every(isElement)) throw new RangeError('crew must be 3 elements');
}

export function assertLayout(layout: Layout): void {
  if (!Array.isArray(layout.forks) || layout.forks.length !== FORKS) {
    throw new RangeError(`layout must have ${FORKS} forks`);
  }
  for (const f of layout.forks) {
    if (!isPieceKind(f.kind) || !isLane(f.lane)) throw new RangeError('bad fork piece');
  }
  if (!isLane(layout.vault)) throw new RangeError('bad vault lane');
}

function assertNonNegativeInt(name: string, n: number): void {
  if (!Number.isInteger(n) || n < 0) throw new RangeError(`${name} must be a non-negative integer`);
}

/**
 * Resolve one v2 raid. Pure; the contract mirrors it. `layout` is the effective layout
 * (see `effectiveLayout`: a layout that does not match its manifest defends nothing).
 */
export function resolveRaid(
  route: Route,
  crew: Crew,
  layout: Layout,
  store: number,
  vault: number,
  kind: TargetKind = 'rival',
  cfg: RulesConfig = DEFAULT_RULES,
): RaidOutcome {
  assertRoute(route);
  assertCrew(crew);
  assertLayout(layout);
  assertNonNegativeInt('store', store);
  assertNonNegativeInt('vault', vault);

  const storeSlice = Math.floor(store / STORE_SLICE_DIV);
  const hpAfter: number[] = [];
  const forkEvents: ForkEvent[] = [];
  let hp = cfg.crewHp;
  let storeLoot = 0;

  for (let j = 0; j < FORKS; j++) {
    const alive = hp > 0;
    const r = forkResult(layout.forks[j] as ForkPiece, route[j] as Lane, leadAt(crew, j), cfg);
    // After the crew falls, nothing more is revealed: event zeroed, HP stays 0.
    forkEvents.push(alive ? r.event : 'clear');
    if (alive) hp = Math.max(0, hp - r.damage);
    const dropped = cfg.hitDropsSlice && r.damage > 0;
    if (hp > 0 && !dropped) storeLoot += storeSlice;
    hpAfter.push(hp);
  }

  const vaulted = hp > 0 && route[GATE] === layout.vault;
  const vaultLoot = vaulted ? Math.floor(vault / VAULT_LOOT_DIV) : 0;
  const forksSurvived = hpAfter.filter((h) => h > 0).length;
  const stars = starsFor(vaulted, forksSurvived);

  return {
    hpStart: cfg.crewHp,
    hpAfter,
    forkEvents,
    storeSlice,
    storeLoot,
    vaulted,
    vaultLoot,
    stars,
    trophyDelta: raiderTrophyDelta(stars, kind),
  };
}
