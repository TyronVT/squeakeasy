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

    if (input.perspective === 'raider') {
      it(`${s.id}: raider builds nothing behind the fog except walked, revealable cells`, () => {
        expect(build.fog).toBe(true);
        for (const t of build.traps) {
          expect(t.lane).toBe(input.route[t.col]);
          expect(reached(input.outcome, t.col)).toBe(true);
          expect(trapped(input.outcome, t.col)).toBe(true);
          expect(t.visible).toBe(false);
        }
        for (const c of build.safes) {
          expect(c.lane).toBe(input.route[c.col]);
          expect(reached(input.outcome, c.col)).toBe(true);
          expect(trapped(input.outcome, c.col)).toBe(false);
        }
        expect(build.doors).toEqual([{ lane: input.route[GATE_COL], visible: false }]);
        // One trap per trapped fork, one safe mark per clear reached fork.
        const forks = [0, 1, 2, 3, 4, 5];
        expect(build.traps.length).toBe(forks.filter((j) => trapped(input.outcome, j)).length);
        expect(build.safes.length).toBe(forks.filter((j) => reached(input.outcome, j) && !trapped(input.outcome, j)).length);
      });
    } else {
      it(`${s.id}: defender sees their own layout, open, and a door on every gate lane`, () => {
        const layout = input.layout!;
        expect(build.fog).toBe(false);
        expect(build.traps.map((t) => [t.col, t.lane, t.visible])).toEqual(
          layout.forks.flatMap((f, j) => (f.kind === 'empty' ? [] : [[j, f.lane, true]])),
        );
        expect(build.doors.map((d) => [d.lane, d.visible])).toEqual([
          [0, true],
          [1, true],
          [2, true],
          [3, true],
        ]);
        // A safe mark sits on a walked lane that did not hit: bare, or a countered piece.
        for (const c of build.safes) {
          const ev = eventAt(input.outcome, c.col);
          if (layout.forks[c.col]!.lane === c.lane && layout.forks[c.col]!.kind !== 'empty') expect(ev).toBe('countered');
        }
      });
    }
  }

  it('a raider input that carries a layout by mistake still gets no defender objects', () => {
    const s = SCENARIOS.find((x) => x.input.perspective === 'raider')!;
    const build = stageBuild({ ...s.input, layout: layoutFromLanes([0, 1, 2, 3, 0, 1, 2]) });
    expect(build.fog).toBe(true);
    expect(build.traps.every((t) => t.lane === s.input.route[t.col])).toBe(true);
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
