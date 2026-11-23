import { describe, expect, it } from 'vitest';
import { scoutResultFromMask, type ScoutResult } from '@/art/v2/contracts';
import { SCOUT_RUN, planScoutRun, type ScoutStep } from './scoutPlan';

const FORKS = [100, 260, 420] as const;
const ALL: ScoutResult[] = Array.from({ length: 8 }, (_, m) => scoutResultFromMask(m));

function moves(steps: ScoutStep[]) {
  return steps.filter((s): s is Extract<ScoutStep, { from: number }> => 'from' in s);
}

describe('planScoutRun', () => {
  it('starts left of fork 0 and ends past fork 2', () => {
    for (const r of ALL) {
      const p = planScoutRun(FORKS, r);
      expect(p.startX).toBe(FORKS[0] - SCOUT_RUN.lead);
      expect(p.endX).toBe(FORKS[2] + SCOUT_RUN.exit);
      expect(p.steps[0]).toMatchObject({ kind: 'run', t: 0, from: p.startX });
      expect(p.steps.at(-1)).toMatchObject({ kind: 'scurry', to: p.endX });
      const last = p.steps.at(-1)!;
      expect(last.t + ('dur' in last ? last.dur : 0)).toBeCloseTo(p.duration, 9);
    }
  });

  it('is a continuous path in time order', () => {
    for (const r of ALL) {
      const p = planScoutRun(FORKS, r);
      for (let i = 1; i < p.steps.length; i++) expect(p.steps[i]!.t).toBeGreaterThanOrEqual(p.steps[i - 1]!.t);
      const m = moves(p.steps);
      for (let i = 1; i < m.length; i++) expect(m[i]!.from, `${m[i]!.kind} after ${m[i - 1]!.kind}`).toBe(m[i - 1]!.to);
    }
  });

  it('sniffs before every fork, then reveals that fork with its own mark', () => {
    for (const r of ALL) {
      const p = planScoutRun(FORKS, r);
      const reveals = p.steps.filter((s) => s.kind === 'reveal');
      expect(reveals.map((s) => [s.fork, s.mark])).toEqual(r.map((m, i) => [i, m]));
      for (const rv of reveals) {
        const sniff = p.steps.find((s) => s.kind === 'sniff' && s.fork === rv.fork)!;
        expect(sniff.t + ('dur' in sniff ? sniff.dur : 0)).toBeCloseTo(rv.t, 9);
        expect(p.forkAt[rv.fork]).toBe(rv.t);
        // It sniffs just short of the fork, never at or past it, before the answer shows.
        expect((sniff as { x: number }).x).toBeLessThan(FORKS[rv.fork]!);
      }
    }
  });

  it('never makes fork times or the run length depend on the answers (no teasing)', () => {
    const base = planScoutRun(FORKS, ALL[0]!);
    for (const r of ALL) {
      const p = planScoutRun(FORKS, r);
      expect(p.forkAt).toEqual(base.forkAt);
      expect(p.duration).toBeCloseTo(base.duration, 9);
    }
  });

  it('only differs after a fork reveal when that fork differs', () => {
    // Results that agree on forks < i plan identical steps up to fork i's reveal.
    for (let i = 0; i < 3; i++) {
      for (const a of ALL) {
        for (const b of ALL) {
          if (a.slice(0, i).join() !== b.slice(0, i).join()) continue;
          const pa = planScoutRun(FORKS, a), pb = planScoutRun(FORKS, b);
          const before = (s: ScoutStep) => s.t < pa.forkAt[i]! && (!('dur' in s) || s.t + s.dur <= pa.forkAt[i]! + 1e-9);
          expect(pb.steps.filter(before)).toEqual(pa.steps.filter(before));
        }
      }
    }
  });

  it('recoils and hops round a blocked fork, trots through a clear one, in the same time', () => {
    const p = planScoutRun(FORKS, ['clear', 'blocked', 'clear']);
    const after = (fork: number) => moves(p.steps).filter((s) => 'fork' in s && s.fork === fork && s.kind !== 'run');
    expect(after(0).map((s) => s.kind)).toEqual(['trot']);
    expect(after(1).map((s) => s.kind)).toEqual(['recoil', 'detour']);
    const [recoil, detour] = after(1);
    expect(recoil!.to).toBeLessThan(recoil!.from);
    expect(detour!.to).toBeGreaterThan(FORKS[1]);
    expect(recoil!.dur + detour!.dur).toBeCloseTo(after(0)[0]!.dur, 9);
  });

  it('keeps a minimum leg when forks are crowded', () => {
    const p = planScoutRun([0, 10, 20], ALL[0]!);
    for (const s of moves(p.steps)) {
      expect(s.dur).toBeGreaterThanOrEqual(SCOUT_RUN.minLeg);
      if (s.kind === 'run') expect(s.to).toBeGreaterThanOrEqual(s.from);
    }
  });
});
