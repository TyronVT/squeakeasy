import { describe, expect, it } from 'vitest';
import {
  FORKS,
  GATE,
  LANES,
  PIECE_KINDS,
  covers,
  damageAt,
  DEFAULT_RULES,
  lootAt,
  resolveRaid,
  eventAt,
  gateReached,
  hitSource,
  reached,
  revealedCells,
  type ForkPiece,
  type Lane,
  type Layout,
  type PieceKind,
  type Route,
} from '../../src/v2';
import { rng } from '../rng';
import { C, P, PLAIN, R, lay, randomCrew, randomLayout, randomRoute, T, raid } from './helpers';

describe('v2 derive helpers', () => {
  const l = lay([P('guardIron', 0), P('vent', 1), P('spike', 1), P('spike', 1), P('empty'), P('empty')], 3);

  it('reveals walked cells up to the fall, with events and damage', () => {
    const route = R(1, 1, 1, 1, 1, 1, 3);
    const o = raid(route, C('plain', 'iron', 'plain'), l, 0, 0);
    expect(o.hpAfter).toEqual([70, 0, 0, 0, 0, 0]);
    expect([0, 1, 2].map((j) => reached(o, j))).toEqual([true, true, false]);
    expect(eventAt(o, 2)).toBeNull();
    expect(gateReached(o)).toBe(false);
    expect(revealedCells(o, route)).toEqual([
      { col: 0, lane: 1, kind: 'hit', damage: 30 },
      { col: 1, lane: 1, kind: 'weak', damage: 70 },
    ]);
  });

  it('tells a guard from a piece by damage while the crew stands', () => {
    const o = raid(R(1, 1, 0, 0, 0, 0, 3), C('plain', 'plain', 'plain'), l, 0, 0);
    expect(hitSource(o, 0, T)).toBe('guard');
    expect(hitSource(o, 1, T)).toBe('piece');
    expect(hitSource(o, 2, T)).toBe('unknown');
    expect(damageAt(o, 1)).toBe(40);
  });

  it('the gate reveals vault or empty, only when reached', () => {
    const hit = raid(R(2, 2, 2, 2, 2, 2, 3), PLAIN, l, 0, 10);
    expect(revealedCells(hit, R(2, 2, 2, 2, 2, 2, 3)).at(-1)).toEqual({ col: GATE, lane: 3, kind: 'vault', damage: 0 });
    const miss = raid(R(2, 2, 2, 2, 2, 2, 0), PLAIN, l, 0, 10);
    expect(revealedCells(miss, R(2, 2, 2, 2, 2, 2, 0)).at(-1)?.kind).toBe('empty');
  });
});

/** The covering piece kind on the walked lane, or null: everything the raider may learn about fork j. */
function walkedKind(f: ForkPiece, lane: Lane): PieceKind | null {
  return covers(f, lane) ? f.kind : null;
}

function randomPiece(rand: () => number): ForkPiece {
  return { kind: PIECE_KINDS[Math.floor(rand() * PIECE_KINDS.length)] as PieceKind, lane: Math.floor(rand() * LANES) as Lane };
}

/**
 * Another layout that looks the same from the walked path: same covering kind on every walked lane the
 * crew reached, same vault result if the gate was reached, anything at all elsewhere.
 */
function twin(rand: () => number, layout: Layout, route: Route, reachedForks: number, gate: boolean): Layout {
  const forks = layout.forks.map((f, j) => {
    if (j >= reachedForks) return randomPiece(rand);
    const lane = route[j] as Lane;
    const want = walkedKind(f, lane);
    for (;;) {
      const p = randomPiece(rand);
      if (walkedKind(p, lane) === want) return p;
    }
  });
  let vault = Math.floor(rand() * LANES) as Lane;
  if (gate) {
    if (layout.vault === route[GATE]) vault = layout.vault;
    else while (vault === route[GATE]) vault = Math.floor(rand() * LANES) as Lane;
  }
  return { forks, vault };
}

describe('privacy property v2 (PIVOT §3.2)', () => {
  const rand = rng(0x9e1f);

  it('nothing after the fall: HP pinned at 0 and events clear', () => {
    for (let i = 0; i < 5000; i++) {
      const o = raid(randomRoute(rand), randomCrew(rand), randomLayout(rand), 1600, 1600);
      for (let j = 0; j < FORKS; j++) {
        if (!reached(o, j)) {
          expect(o.hpAfter[j]).toBe(0);
          expect(o.forkEvents[j]).toBe('clear');
        }
      }
    }
  });

  it('the outcome depends only on what the walked lanes held: unwalked lanes, forks past the fall and which lane a guard stands on are hidden', () => {
    for (let i = 0; i < 5000; i++) {
      const route = randomRoute(rand);
      const crew = randomCrew(rand);
      const layout = randomLayout(rand);
      const o = raid(route, crew, layout, 1600, 1600);
      const reachedForks = [0, 1, 2, 3, 4, 5].filter((j) => reached(o, j)).length;
      for (let k = 0; k < 4; k++) {
        const other = twin(rand, layout, route, reachedForks, gateReached(o));
        expect(raid(route, crew, other, 1600, 1600)).toEqual(o);
      }
    }
  });

  it('every revealed cell is truthful', () => {
    for (let i = 0; i < 5000; i++) {
      const route = randomRoute(rand);
      const layout = randomLayout(rand);
      const o = raid(route, randomCrew(rand), layout, 0, 0);
      for (const cell of revealedCells(o, route)) {
        expect(cell.lane).toBe(route[cell.col]);
        if (cell.col === GATE) {
          expect(cell.kind === 'vault').toBe(layout.vault === cell.lane);
        } else {
          expect(cell.kind !== 'clear').toBe(covers(layout.forks[cell.col] as ForkPiece, cell.lane));
        }
      }
    }
  });
});

describe('v2 lootAt', () => {
  it('sums to storeLoot on random raids, for both slice rules', () => {
      const r = rng(0x10a7);
    for (const cfg of [DEFAULT_RULES, T]) {
      for (let i = 0; i < 2000; i++) {
        const route = randomRoute(r);
        const o = resolveRaid(route, randomCrew(r), randomLayout(r), Math.floor(r() * 3000), Math.floor(r() * 3000), 'rival', cfg);
        let sum = 0;
        for (let j = 0; j < FORKS; j++) sum += lootAt(o, j, cfg);
        expect(sum).toBe(o.storeLoot);
      }
    }
  });
});
