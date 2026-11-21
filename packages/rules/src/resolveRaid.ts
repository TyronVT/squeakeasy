import { COLUMNS, FORKS, GATE, LANES, STORE_SLICE_DIV, TROPHY, VAULT_LOOT_DIV } from './constants';
import type { Lane, Layout, RaidOutcome, Route, Stars, TargetKind } from './types';

export function isLane(n: unknown): n is Lane {
  return Number.isInteger(n) && (n as number) >= 0 && (n as number) < LANES;
}

function assertColumns(name: string, cols: readonly unknown[]): asserts cols is Lane[] {
  if (cols.length !== COLUMNS || !cols.every(isLane)) {
    throw new RangeError(`${name} must be ${COLUMNS} lanes in 0..${LANES - 1}`);
  }
}

function assertNonNegativeInt(name: string, n: number): void {
  if (!Number.isInteger(n) || n < 0) throw new RangeError(`${name} must be a non-negative integer`);
}

export function starsFor(vaulted: boolean, forksSurvived: number): Stars {
  if (vaulted) return 3;
  if (forksSurvived === FORKS) return 2;
  if (forksSurvived >= 3) return 1;
  return 0;
}

/** Trophy change for the raider. */
export function raiderTrophyDelta(stars: Stars, kind: TargetKind): number {
  if (kind === 'camp') return TROPHY.campPerStar * stars;
  return stars ? TROPHY.rivalPerStar * stars : TROPHY.rivalZeroStars;
}

/** Trophy change for the defender of a rival raid (prototype values). */
export function defenderTrophyDelta(stars: Stars): number {
  return stars ? TROPHY.defendPerStar * stars : TROPHY.defendZeroStars;
}

/**
 * Resolve one raid. Pure; mirrors the contract's semantics.
 * `kind` only affects `trophyDelta` (defaults to a rival burrow).
 */
export function resolveRaid(
  route: Route,
  layout: Layout,
  hpStart: number,
  trapDamage: number,
  store: number,
  vault: number,
  kind: TargetKind = 'rival',
): RaidOutcome {
  assertColumns('route', route);
  assertColumns('layout', layout);
  assertNonNegativeInt('hpStart', hpStart);
  assertNonNegativeInt('trapDamage', trapDamage);
  assertNonNegativeInt('store', store);
  assertNonNegativeInt('vault', vault);

  const storeSlice = Math.floor(store / STORE_SLICE_DIV);
  const hpAfter: number[] = [];
  let hp = hpStart;
  let storeLoot = 0;

  for (let j = 0; j < FORKS; j++) {
    if (route[j] === layout[j]) hp = Math.max(0, hp - trapDamage);
    if (hp > 0) storeLoot += storeSlice;
    hpAfter.push(hp);
  }

  const vaulted = hp > 0 && route[GATE] === layout[GATE];
  const vaultLoot = vaulted ? Math.floor(vault / VAULT_LOOT_DIV) : 0;
  const forksSurvived = hpAfter.filter((h) => h > 0).length;
  const stars = starsFor(vaulted, forksSurvived);

  return {
    hpStart,
    hpAfter,
    trapDamage,
    storeSlice,
    storeLoot,
    vaulted,
    vaultLoot,
    stars,
    trophyDelta: raiderTrophyDelta(stars, kind),
  };
}
