import { describe, expect, it } from 'vitest';
import { computeLayout, COLS, LANES } from './layout';
import {
  boardCentre,
  changedColumns,
  DIM_ALPHA,
  GHOST_ALPHA,
  glyphsFor,
  GUARD_SCALE,
  laneSpecs,
  pieceSpecs,
  rollDir,
  SEAL,
  SEAL_CHIP_AT,
  SEAL_DURATION,
  sealCellAt,
  specKey,
  worldToCanvas,
  WRAP_HINT_ALPHA,
} from './editBoard';

describe('seal choreography', () => {
  it('glows first, then rolls fog in column by column with a 60 ms stagger', () => {
    expect(SEAL.colStagger).toBe(0.06);
    expect(sealCellAt(0, 0)).toBeGreaterThanOrEqual(SEAL.glowAt + SEAL.glow);
    for (let c = 1; c < COLS; c++) expect(sealCellAt(c, 0) - sealCellAt(c - 1, 0)).toBeCloseTo(0.06);
    // Lanes soften the edge but never overtake the next column.
    expect(sealCellAt(0, LANES - 1)).toBeGreaterThan(sealCellAt(0, 0));
    expect(sealCellAt(0, LANES - 1)).toBeLessThan(sealCellAt(2, 0));
  });

  it('launches the chip after the last padlock and within the seal', () => {
    expect(SEAL_CHIP_AT).toBeGreaterThan(sealCellAt(COLS - 1, LANES - 1));
    expect(SEAL_CHIP_AT).toBeLessThanOrEqual(SEAL_DURATION);
    expect(SEAL_DURATION).toBeLessThan(2);
  });

  it('keeps the reduced-motion burst at 3 particles (SPEC §9.6)', () => {
    expect(SEAL.burstReduced).toBeLessThanOrEqual(3);
    expect(SEAL.burstPerCol * COLS).toBeLessThanOrEqual(120);
  });
});

describe('board helpers', () => {
  it('rolls along the column axis', () => {
    expect(rollDir(computeLayout(1280, 800))).toEqual({ x: 1, y: 0 });
    expect(rollDir(computeLayout(375, 812))).toEqual({ x: 0, y: 1 });
  });

  it('glyphs are three hex pairs, stable per cell', () => {
    const g = glyphsFor(2, 3);
    expect(g).toHaveLength(3);
    for (const s of g) expect(s).toMatch(/^[0-9a-f]{2}$/);
    expect(glyphsFor(2, 3)).toEqual(g);
    expect(glyphsFor(3, 2)).not.toEqual(g);
  });

  it('maps the board centre through the camera to canvas px', () => {
    const l = computeLayout(1280, 800);
    const c = boardCentre(l);
    expect(c.x).toBeCloseTo(l.grid.x + l.grid.w / 2);
    expect(worldToCanvas(c, { x: 0, y: 0, scale: 1 })).toEqual(c);
    expect(worldToCanvas({ x: 10, y: 20 }, { x: 5, y: -4, scale: 0.5 })).toEqual({ x: 10, y: 6 });
  });
});

describe('what the board draws (P4)', () => {
  const v2 = {
    forks: [
      { kind: 'spike', lane: 1 },
      { kind: 'empty', lane: 0 },
      { kind: 'guardFrost', lane: 3 },
      { kind: 'grate', lane: 0 },
      { kind: 'guardEmber', lane: 1 },
      { kind: 'vent', lane: 2 },
    ],
    vault: 2,
  } as const satisfies Parameters<typeof pieceSpecs>[0];

  it('maps a v2 layout to one spec per column, a bare fork to nothing, the vault last', () => {
    const specs = pieceSpecs(v2);
    expect(specs).toHaveLength(7);
    expect(specs[0]).toEqual({ what: 'piece', kind: 'spike', lane: 1 });
    expect(specs[1]).toBeNull();
    expect(specs[2]).toEqual({ what: 'piece', kind: 'guardFrost', lane: 3 });
    expect(specs[6]).toEqual({ what: 'vault', lane: 2 });
    expect(() => pieceSpecs({ forks: v2.forks.slice(0, 5), vault: 0 })).toThrow(RangeError);
  });

  it('leaves the back door empty while a draft has no vault yet (the tutorial rigs from scratch)', () => {
    const specs = pieceSpecs({ forks: v2.forks, vault: null });
    expect(specs).toHaveLength(7);
    expect(specs[0]).toEqual({ what: 'piece', kind: 'spike', lane: 1 });
    expect(specs[6]).toBeNull();
  });

  it('keeps the v1 lane look: traps by type, null left bare', () => {
    const specs = laneSpecs([0, 1, null, 3, 0, 1, 2], ['spike', 'boulder', 'spike', 'boulder', 'spike', 'boulder']);
    expect(specs[1]).toEqual({ what: 'trap', lane: 1, type: 'boulder' });
    expect(specs[2]).toBeNull();
    expect(specs[6]).toEqual({ what: 'vault', lane: 2 });
  });

  it('pops only the columns whose piece, kind or lane changed', () => {
    const a = pieceSpecs(v2).map(specKey);
    const moved = pieceSpecs({ ...v2, forks: v2.forks.map((f, j) => (j === 3 ? { kind: 'axe', lane: 0 } : f)) }).map(specKey);
    expect(changedColumns(a, moved)).toEqual([false, false, false, true, false, false, false]);
    expect(changedColumns(null, a)).toEqual(a.map(() => false));
    expect(changedColumns(a, moved, false)).toEqual(a.map(() => false));
    expect(specKey(null)).toBe('-');
    expect(new Set(a).size).toBe(a.length);
  });

  it('a hint and a ghost are fainter than the pieces they stand for', () => {
    expect(WRAP_HINT_ALPHA).toBeLessThan(GHOST_ALPHA);
    expect(GHOST_ALPHA).toBeLessThan(DIM_ALPHA);
    expect(GUARD_SCALE).toBeGreaterThanOrEqual(1);
  });
});
