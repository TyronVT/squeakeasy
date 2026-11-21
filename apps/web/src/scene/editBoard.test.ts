import { describe, expect, it } from 'vitest';
import { computeLayout, COLS, LANES } from './layout';
import { boardCentre, glyphsFor, rollDir, SEAL, SEAL_CHIP_AT, SEAL_DURATION, sealCellAt, worldToCanvas } from './editBoard';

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
