import { describe, expect, it } from 'vitest';
import {
  COLUMNS,
  FORKS,
  GATE,
  LANES,
  gateReached,
  reached,
  resolveRaid,
  revealedCells,
  trapped,
  type Lane,
  type Layout,
  type Route,
} from '../src';
import { rng } from './rng';

const L = (...l: Lane[]): Layout => l;
const layout = L(0, 0, 0, 0, 0, 0, 3);

describe('derive helpers', () => {
  it('a downed crew reveals nothing past the fork where it fell', () => {
    const o = resolveRaid(L(0, 0, 1, 1, 1, 1, 3), layout, 100, 60, 0, 0);
    expect(o.hpAfter).toEqual([40, 0, 0, 0, 0, 0]);
    expect([0, 1, 2, 3, 4, 5, 6].map((j) => reached(o, j))).toEqual([true, true, false, false, false, false, false]);
    expect([0, 1, 2, 3, 4, 5].map((j) => trapped(o, j))).toEqual([true, true, false, false, false, false]);
    expect(gateReached(o)).toBe(false);
    expect(revealedCells(o, L(0, 0, 1, 1, 1, 1, 3))).toEqual([
      { col: 0, lane: 0, kind: 'trap' },
      { col: 1, lane: 0, kind: 'trap' },
    ]);
  });

  it('gate is never "trapped"; reveals vault or empty', () => {
    const route = L(1, 1, 1, 1, 1, 1, 3);
    const hit = resolveRaid(route, layout, 100, 40, 0, 10);
    expect(trapped(hit, GATE)).toBe(false);
    expect(revealedCells(hit, route).at(-1)).toEqual({ col: GATE, lane: 3, kind: 'vault' });
    const miss = resolveRaid(L(1, 1, 1, 1, 1, 1, 2), layout, 100, 40, 0, 10);
    expect(revealedCells(miss, L(1, 1, 1, 1, 1, 1, 2)).at(-1)).toEqual({ col: GATE, lane: 2, kind: 'empty' });
  });
});

describe('privacy property (random routes x layouts)', () => {
  const rand = rng(0x5eed);
  const lanes = (): Lane[] => Array.from({ length: COLUMNS }, () => Math.floor(rand() * LANES) as Lane);

  it('never reveals a lane the route did not walk, and every reveal is truthful', () => {
    for (let i = 0; i < 5_000; i++) {
      const route: Route = lanes();
      const lay: Layout = lanes();
      const hp = 1 + Math.floor(rand() * 200);
      const dmg = 1 + Math.floor(rand() * 100);
      const o = resolveRaid(route, lay, hp, dmg, Math.floor(rand() * 9000), Math.floor(rand() * 9000));

      for (let j = 0; j < FORKS; j++) {
        if (!reached(o, j)) expect(trapped(o, j)).toBe(false);
      }

      for (const cell of revealedCells(o, route)) {
        expect(cell.lane).toBe(route[cell.col]);
        expect(reached(o, cell.col)).toBe(true);
        // Truthful: derived kind matches the hidden layout.
        if (cell.col < FORKS) expect(cell.kind === 'trap').toBe(lay[cell.col] === route[cell.col]);
        else expect(cell.kind === 'vault').toBe(lay[GATE] === route[GATE]);
      }

      // Revealed cells are exactly the reached columns, one per column.
      const cols = revealedCells(o, route).map((c) => c.col);
      const expected = Array.from({ length: COLUMNS }, (_, j) => j).filter((j) => reached(o, j));
      expect(cols).toEqual(expected);
    }
  });
});
