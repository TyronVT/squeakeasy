import { describe, expect, it } from 'vitest';
import { eventAt, reached, type RaidOutcome } from '@squeakeasy/rules/v2';
import { layoutFromLanes } from '@/client/layouts';
import { SCENARIOS } from '../replay/scenarios';
import { cellRect, computeLayout, floorPoint, GATE_COL, hollowRect } from './layout';
import { columnRect, contentScale, gateSpots, pushPose, SQUAD_SPAN, squadScale, stageBuild } from './replayStage';

const SIZES: [number, number][] = [
  [1280, 800],
  [1248, 560],
  [1920, 1080],
  [375, 812],
  [390, 700],
];

/** A hit or weak hit at fork j (v2 events). */
const trapped = (o: RaidOutcome, j: number) => {
  const e = eventAt(o, j);
  return e === 'hit' || e === 'weak';
};

describe('stageBuild', () => {
  for (const s of SCENARIOS) {
    const { input } = s;
    const build = stageBuild(input);
    const forks = [0, 1, 2, 3, 4, 5];

    if (input.perspective === 'raider') {
      it(`${s.id}: raider builds nothing behind the fog except walked, revealable cells`, () => {
        expect(build.fog).toBe(true);
        for (const c of [...build.traps, ...build.pieces, ...build.safes, ...build.bursts]) {
          expect(c.lane).toBe(input.route[c.col]);
          expect(reached(input.outcome, c.col)).toBe(true);
        }
        for (const t of build.traps) {
          expect(trapped(input.outcome, t.col)).toBe(true);
          expect(t.visible).toBe(false);
        }
        for (const p of build.pieces) {
          expect(eventAt(input.outcome, p.col)).not.toBe('clear');
          expect(p.visible).toBe(false);
        }
        for (const c of build.safes) expect(eventAt(input.outcome, c.col)).toBe('clear');
        expect(build.doors).toEqual([{ lane: input.route[GATE_COL], visible: false }]);
        // One piece (generic trap, hazard or guard) per non-clear reached fork, one safe mark per clear one.
        const reachedForks = forks.filter((j) => reached(input.outcome, j));
        expect(build.traps.length + build.pieces.length).toBe(reachedForks.filter((j) => eventAt(input.outcome, j) !== 'clear').length);
        expect(build.safes.length).toBe(reachedForks.filter((j) => eventAt(input.outcome, j) === 'clear').length);
        expect(build.crew).toEqual([...input.crew]);
      });
    } else {
      it(`${s.id}: defender sees their own layout, open, guards included, and a door on every gate lane`, () => {
        const layout = input.layout!;
        expect(build.fog).toBe(false);
        expect(build.traps).toEqual([]);
        expect(build.pieces.map((p) => [p.col, p.lane, p.art, p.visible])).toEqual(
          layout.forks.flatMap((f, j) => (f.kind === 'empty' ? [] : [[j, f.lane, f.kind, true]])),
        );
        expect(build.doors.map((d) => [d.lane, d.visible])).toEqual([
          [0, true],
          [1, true],
          [2, true],
          [3, true],
        ]);
        // Safe marks on walked clear forks only.
        for (const c of build.safes) {
          expect(c.lane).toBe(input.route[c.col]);
          expect(eventAt(input.outcome, c.col)).toBe('clear');
        }
        expect(build.crew).toEqual([...input.crew]);
      });
    }
  }

  it('counter scenario: hazards of the elements the leads beat, and their bursts', () => {
    const build = stageBuild(SCENARIOS.find((x) => x.id === 'counter')!.input);
    expect(build.pieces.map((p) => [p.col, p.art])).toEqual([
      [1, 'grate'],
      [2, 'axe'],
      // A countered ember guard reads as an ember piece to the raider.
      [4, 'grate'],
    ]);
    expect(build.bursts.map((b) => [b.col, b.element])).toEqual([
      [1, 'iron'],
      [2, 'frost'],
      [4, 'iron'],
    ]);
  });

  it('guard scenarios: a guard on the walked lane, shadowed when its element is unknown', () => {
    const guard = stageBuild(SCENARIOS.find((x) => x.id === 'guard-fight')!.input);
    expect(guard.pieces).toEqual([{ col: 4, lane: 1, art: 'guardEmber', visible: false }]);
    const shadow = stageBuild(SCENARIOS.find((x) => x.id === 'vault-found')!.input);
    expect(shadow.pieces).toEqual([{ col: 4, lane: 1, art: 'shadowGuard', visible: false }]);
  });

  it('a raider input that carries a layout by mistake still gets no defender objects', () => {
    for (const s of SCENARIOS.filter((x) => x.input.perspective === 'raider')) {
      const leaked = stageBuild({ ...s.input, layout: layoutFromLanes([0, 1, 2, 3, 0, 1, 2]) });
      expect(leaked).toEqual(stageBuild(s.input));
    }
  });
});

describe('scales and spots', () => {
  for (const [w, h] of SIZES) {
    const layout = computeLayout(w, h);

    it(`${w}x${h}: the squad fits a fork cell's hollow`, () => {
      const s = squadScale(layout);
      const hollow = hollowRect(layout, 0, 0);
      expect(s).toBeGreaterThan(0);
      expect(s).toBeLessThanOrEqual(1);
      expect(SQUAD_SPAN * s).toBeLessThanOrEqual(hollow.w + 1e-6);
    });

    it(`${w}x${h}: content scales are positive and bounded`, () => {
      for (let col = 0; col <= GATE_COL; col++) {
        const k = contentScale(layout, col);
        expect(k).toBeGreaterThan(0);
        expect(k).toBeLessThanOrEqual(1.3);
      }
    });

    it(`${w}x${h}: gate spots stay on the chamber floor`, () => {
      for (const lane of [0, 1, 2, 3]) {
        const r = hollowRect(layout, GATE_COL, lane);
        const f = floorPoint(layout, GATE_COL, lane);
        const { stand, vault } = gateSpots(layout, lane);
        for (const p of [stand, vault]) {
          expect(p.y).toBeCloseTo(f.y);
          expect(p.x).toBeGreaterThanOrEqual(r.x);
          expect(p.x).toBeLessThanOrEqual(r.x + r.w);
        }
        expect(stand.x).toBeLessThanOrEqual(vault.x);
      }
    });

    it(`${w}x${h}: camera push zooms in and keeps the gate column on screen`, () => {
      const home = { x: 0, y: 0, scale: Math.min(1, h / layout.world.height) };
      const pose = pushPose(layout, home, 0.12);
      expect(pose.scale).toBeCloseTo(home.scale * 1.12);
      const r = columnRect(layout, GATE_COL);
      const left = pose.x + pose.scale * r.x;
      const right = pose.x + pose.scale * (r.x + r.w);
      expect(left).toBeGreaterThanOrEqual(-1e-6);
      expect(right).toBeLessThanOrEqual(w + 1e-6);
      if (r.h * pose.scale <= h) {
        expect(pose.y + pose.scale * r.y).toBeGreaterThanOrEqual(-1e-6);
        expect(pose.y + pose.scale * (r.y + r.h)).toBeLessThanOrEqual(h + 1e-6);
      }
    });
  }

  it('columnRect spans all four lanes of a column', () => {
    const layout = computeLayout(1280, 800);
    const r = columnRect(layout, 3);
    const a = cellRect(layout, 3, 0);
    const b = cellRect(layout, 3, 3);
    expect(r.x).toBeCloseTo(a.x);
    expect(r.y).toBeCloseTo(a.y);
    expect(r.w).toBeCloseTo(a.w);
    expect(r.h).toBeCloseTo(b.y + b.h - a.y);
  });
});
