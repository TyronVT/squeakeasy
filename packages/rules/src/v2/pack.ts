// v2 encodings (PIVOT §3.1). All values fit an unsigned 32-bit integer.
import { COLUMNS, FORKS } from '../constants';
import { ELEMENTS, PLACED_KINDS } from './constants';
import { assertCrew, assertLayout, assertRoute, elementOf, isGuard } from './resolveRaid';
import type { Crew, Element, ForkEvent, Lane, Layout, Manifest, PieceKind, Route } from './types';

const FORK_BITS = 5;
const VAULT_SHIFT = FORK_BITS * FORKS; // 30
const ROUTE_BITS = 2 * COLUMNS; // 14

/** 3-bit kind code: low two bits = element (0 plain, 1 ember, 2 iron, 3 frost), high bit = guard. Guard + plain = empty. */
export function kindCode(kind: PieceKind): number {
  if (kind === 'empty') return 4;
  return ELEMENTS.indexOf(elementOf(kind) as Element) | (isGuard(kind) ? 4 : 0);
}

const KIND_BY_CODE: readonly PieceKind[] = ['spike', 'grate', 'axe', 'vent', 'empty', 'guardEmber', 'guardIron', 'guardFrost'];

export function kindFromCode(code: number): PieceKind {
  const k = KIND_BY_CODE[code];
  if (k === undefined) throw new RangeError('kind code must be 0..7');
  return k;
}

function checkUint(packed: number, bits: number): void {
  if (!Number.isInteger(packed) || packed < 0 || packed >= 2 ** bits) {
    throw new RangeError(`packed value must be an integer in 0..2^${bits}-1`);
  }
}

/**
 * Layout → `euint32`: fork j at bits 5j..5j+4 (lane in the low 2 bits, kind code in the high 3),
 * vault lane at bits 30–31.
 */
export function packLayout(layout: Layout): number {
  assertLayout(layout);
  let low = 0;
  layout.forks.forEach((f, j) => {
    low |= (f.lane | (kindCode(f.kind) << 2)) << (FORK_BITS * j);
  });
  return low + layout.vault * 2 ** VAULT_SHIFT;
}

export function unpackLayout(packed: number): Layout {
  checkUint(packed, 32);
  const low = packed % 2 ** VAULT_SHIFT;
  const forks = Array.from({ length: FORKS }, (_, j) => {
    const bits = (low >> (FORK_BITS * j)) & 31;
    return { kind: kindFromCode(bits >> 2), lane: (bits & 3) as Lane };
  });
  return { forks, vault: Math.floor(packed / 2 ** VAULT_SHIFT) as Lane };
}

/** Route + crew → `euint32`: lane of column j at bits 2j..2j+1, crew mouse i's element at bits 14+2i..15+2i. 20 bits used. */
export function packRoute(route: Route, crew: Crew): number {
  assertRoute(route);
  assertCrew(crew);
  let n = 0;
  route.forEach((lane, j) => (n |= lane << (2 * j)));
  crew.forEach((e, i) => (n |= ELEMENTS.indexOf(e) << (ROUTE_BITS + 2 * i)));
  return n;
}

export function unpackRoute(packed: number): { route: Route; crew: Crew } {
  checkUint(packed, ROUTE_BITS + 6);
  const route = Array.from({ length: COLUMNS }, (_, j) => ((packed >> (2 * j)) & 3) as Lane);
  const crew = [0, 1, 2].map((i) => ELEMENTS[(packed >> (ROUTE_BITS + 2 * i)) & 3] as Element) as unknown as Crew;
  return { route, crew };
}

const EVENTS: readonly ForkEvent[] = ['clear', 'hit', 'weak', 'countered'];

/** `forkEvent` as the contract stores it: 2 bits per fork, fork j at bits 2j..2j+1 (12 bits). */
export function packForkEvents(events: readonly ForkEvent[]): number {
  if (events.length !== FORKS) throw new RangeError(`expected ${FORKS} fork events`);
  return events.reduce<number>((n, e, j) => {
    const code = EVENTS.indexOf(e);
    if (code < 0) throw new RangeError('bad fork event');
    return n | (code << (2 * j));
  }, 0);
}

export function unpackForkEvents(packed: number): ForkEvent[] {
  checkUint(packed, 2 * FORKS);
  return Array.from({ length: FORKS }, (_, j) => EVENTS[(packed >> (2 * j)) & 3] as ForkEvent);
}

/** Manifest → plaintext calldata: 3 bits per kind in `PLACED_KINDS` order (21 bits). Counts 0..6. */
export function packManifest(m: Manifest): number {
  return PLACED_KINDS.reduce<number>((n, k, i) => {
    const c = m[k];
    if (!Number.isInteger(c) || c < 0 || c > FORKS) throw new RangeError(`count of ${k} must be 0..${FORKS}`);
    return n | (c << (3 * i));
  }, 0);
}

export function unpackManifest(packed: number): Manifest {
  checkUint(packed, 3 * PLACED_KINDS.length);
  const m = {} as Manifest;
  PLACED_KINDS.forEach((k, i) => (m[k] = (packed >> (3 * i)) & 7));
  return m;
}

