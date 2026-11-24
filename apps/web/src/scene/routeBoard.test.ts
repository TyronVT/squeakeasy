import { describe, expect, it } from 'vitest';
import { COLUMNS, LANES, PIECE_KINDS, resolveRaid, revealedCells, type Crew, type Lane, type Layout } from '@squeakeasy/rules/v2';
import { rng } from '@/art/rng';
import { C } from '@/art/tokens';
import type { IntelDot } from '@/client/GameClient';
import {
  completeRoute,
  EMPTY_PICKS,
  glyphsFor,
  intelLook,
  intelPlacements,
  intelWords,
  normalisePicks,
  pickedCount,
  pickLane,
  randomRoute,
} from './routeBoard';

/** Intel exactly as the mock client builds it: walked lanes in reached columns only. */
function intelFor(route: Lane[], crew: Crew, layout: Layout): IntelDot[] {
  const o = resolveRaid(route, crew, layout, 800, 600, 'rival');
  return revealedCells(o, route).map((c) => ({ col: c.col, lane: c.lane, kind: c.kind, bad: c.col < COLUMNS - 1 ? c.kind !== 'clear' : !o.vaulted }));
}

describe('route picks', () => {
  it('starts empty and fills one lane per column', () => {
    expect(EMPTY_PICKS).toHaveLength(COLUMNS);
    expect(pickedCount(EMPTY_PICKS)).toBe(0);
    let p = pickLane(EMPTY_PICKS, 0, 2);
    p = pickLane(p, 0, 3); // replaces, never adds a second lane in a column
    expect(p[0]).toBe(3);
    expect(pickedCount(p)).toBe(1);
    expect(completeRoute(p)).toBeNull();
    for (let j = 1; j < COLUMNS; j++) p = pickLane(p, j, j % LANES);
    expect(completeRoute(p)).toEqual([3, 1, 2, 3, 0, 1, 2]);
  });

  it('ignores out-of-range picks and never mutates its input', () => {
    const before = [...EMPTY_PICKS];
    expect(pickLane(EMPTY_PICKS, -1, 0)).toEqual(before);
    expect(pickLane(EMPTY_PICKS, COLUMNS, 0)).toEqual(before);
    expect(pickLane(EMPTY_PICKS, 0, LANES)).toEqual(before);
    expect(pickLane(EMPTY_PICKS, 0, 1.5)).toEqual(before);
    expect(EMPTY_PICKS).toEqual(before);
    expect(normalisePicks([1, 9 as Lane, null])).toEqual([1, null, null, null, null, null, null]);
  });

  it('random routes are complete and in range', () => {
    const r = rng(42);
    for (let i = 0; i < 200; i++) {
      const route = randomRoute(r);
      expect(route).toHaveLength(COLUMNS);
      for (const l of route) expect(l >= 0 && l < LANES && Number.isInteger(l)).toBe(true);
    }
    expect(randomRoute(() => 0.999999)).toEqual(Array(COLUMNS).fill(LANES - 1));
  });
});

describe('intel dots', () => {
  it('maps forks to trapped / clear and the back door to vault / no vault', () => {
    const dots = intelPlacements([
      { col: 0, lane: 1, bad: true },
      { col: 1, lane: 0, bad: false },
      { col: 6, lane: 2, bad: true },
    ]);
    expect(dots).toEqual([
      { col: 0, lane: 1, kind: 'trapped' },
      { col: 1, lane: 0, kind: 'clear' },
      { col: 6, lane: 2, kind: 'noVault' },
    ]);
    expect(intelPlacements([{ col: 6, lane: 0, bad: false }])[0]?.kind).toBe('vault');
  });

  it('marks countered forks with their own dot, and reads every reveal kind', () => {
    const dots = intelPlacements([
      { col: 0, lane: 0, bad: true, kind: 'hit' },
      { col: 1, lane: 1, bad: true, kind: 'weak' },
      { col: 2, lane: 2, bad: true, kind: 'countered' },
      { col: 3, lane: 3, bad: false, kind: 'clear' },
      { col: 6, lane: 1, bad: false, kind: 'vault' },
    ]);
    expect(dots.map((d) => d.kind)).toEqual(['trapped', 'trapped', 'countered', 'clear', 'vault']);
    // An empty back door is "no vault", whatever its kind says.
    expect(intelPlacements([{ col: 6, lane: 0, bad: true, kind: 'empty' }])[0]?.kind).toBe('noVault');
  });

  it('countered dots only ever come from countered forks in real raids', () => {
    const r = rng(11);
    const lane = () => Math.floor(r() * LANES) as Lane;
    let seen = 0;
    for (let i = 0; i < 1500; i++) {
      const route = Array.from({ length: COLUMNS }, lane);
      const layout: Layout = {
        forks: Array.from({ length: COLUMNS - 1 }, () => ({ kind: PIECE_KINDS[Math.floor(r() * PIECE_KINDS.length)]!, lane: lane() })),
        vault: lane(),
      };
      const crew: Crew = ['iron', 'ember', 'frost'];
      const o = resolveRaid(route, crew, layout, 800, 600, 'rival');
      const dots = intelPlacements(intelFor(route, crew, layout));
      for (const d of dots) {
        if (d.kind !== 'countered') continue;
        seen++;
        expect(o.forkEvents[d.col]).toBe('countered');
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('never places a dot outside the intel list, over many real raids', () => {
    const r = rng(7);
    const lane = () => Math.floor(r() * LANES) as Lane;
    for (let i = 0; i < 2000; i++) {
      const route = Array.from({ length: COLUMNS }, lane);
      const layout: Layout = {
        forks: Array.from({ length: COLUMNS - 1 }, () => ({ kind: PIECE_KINDS[Math.floor(r() * PIECE_KINDS.length)]!, lane: lane() })),
        vault: lane(),
      };
      const els = ['plain', 'ember', 'iron', 'frost'] as const;
      const crew = [0, 1, 2].map(() => els[Math.floor(r() * 4)]!) as unknown as Crew;
      const intel = intelFor(route, crew, layout);
      const dots = intelPlacements(intel);
      expect(dots).toHaveLength(intel.length);
      const allowed = new Set(intel.map((d) => `${d.col}:${d.lane}`));
      for (const d of dots) {
        expect(allowed.has(`${d.col}:${d.lane}`)).toBe(true);
        // Only lanes the crew walked.
        expect(d.lane).toBe(route[d.col]);
      }
      // At most one dot per column, and only a contiguous run of reached columns.
      expect(new Set(dots.map((d) => d.col)).size).toBe(dots.length);
      dots.forEach((d, idx) => expect(d.col).toBe(idx));
    }
  });

  it('drops malformed and duplicate entries', () => {
    const dots = intelPlacements([
      { col: -1, lane: 0, bad: true },
      { col: 7, lane: 0, bad: true },
      { col: 2, lane: 4, bad: true },
      { col: 2, lane: 1.5, bad: true },
      { col: 3, lane: 1, bad: true },
      { col: 3, lane: 1, bad: false },
    ]);
    expect(dots).toEqual([{ col: 3, lane: 1, kind: 'trapped' }]);
  });

  it('describes and draws each kind with an icon, not colour alone', () => {
    expect(intelWords('trapped')).toBe('intel: trapped last time');
    expect(intelWords('clear')).toBe('intel: clear last time');
    expect(intelWords('countered')).toBe('intel: countered last time');
    expect(intelLook('countered')).toEqual({ fill: C.good, glyph: 'shield' });
    expect(intelWords('noVault')).toMatch(/no vault/);
    expect(intelLook('trapped')).toEqual({ fill: C.trapRed, glyph: 'bang' });
    expect(intelLook('noVault')).toEqual({ fill: C.trapRed, glyph: 'cross' });
    expect(intelLook('clear')).toEqual({ fill: C.cipher, glyph: 'check' });
    expect(intelLook('vault').glyph).toBe('check');
  });
});

describe('sealed glyphs', () => {
  it('are deterministic per cell', () => {
    expect(glyphsFor(2, 3)).toEqual(glyphsFor(2, 3));
    expect(glyphsFor(2, 3)).not.toEqual(glyphsFor(3, 2));
    for (const g of glyphsFor(0, 0)) expect(g).toMatch(/^[0-9a-f]{2}$/);
  });
});
