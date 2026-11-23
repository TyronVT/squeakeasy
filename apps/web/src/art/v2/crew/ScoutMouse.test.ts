import { afterEach, describe, expect, it } from 'vitest';
import { scoutResultFromMask, type ScoutMark, type ScoutResult, type Timeline } from '@/art/v2/contracts';
import { StubPart, stubKit } from '../guards/testRaster';
import { SCOUT_SCALE, ScoutMouse } from './ScoutMouse';
import { planScoutRun } from './scoutPlan';

const kit = stubKit();
const live: ScoutMouse[] = [];
const FORKS = [-120, 20, 160] as const;
const Y = -4;

function scout(): ScoutMouse {
  const s = new ScoutMouse(kit);
  live.push(s);
  return s;
}

afterEach(() => {
  for (const s of live.splice(0)) s.destroy({ children: true });
});

function face(s: ScoutMouse): string {
  return (s.face as unknown as StubPart).part;
}

interface Sample {
  t: number;
  x: number;
  y: number;
  alpha: number;
  rigY: number;
  rigRot: number;
  sx: number;
  face: string;
  lean: number;
}

/** Step the run forward (callbacks fire) and sample the rig every `dt`. */
function play(s: ScoutMouse, tl: Timeline, dt = 1 / 60): Sample[] {
  tl.pause(0);
  const out: Sample[] = [];
  const end = tl.duration();
  for (let t = 0; t <= end + 1e-9; t += dt) {
    tl.time(Math.min(t, end), false);
    out.push({ t, x: s.x, y: s.y, alpha: s.alpha, rigY: s.rig.y, rigRot: s.rig.rotation, sx: s.body.scale.x, face: face(s), lean: s.pose.lean });
  }
  tl.time(end, false);
  return out;
}

function runOf(s: ScoutMouse, result: ScoutResult, reducedMotion = false, onFork?: (i: number, m: ScoutMark) => void): Timeline {
  return s.run({ forkXs: FORKS, y: Y, result, reducedMotion, onFork });
}

describe('ScoutMouse', () => {
  it('is a small mouse with a scarf, facing +x, at rest', () => {
    const s = scout();
    expect(s.rig.scale.x).toBeCloseTo(SCOUT_SCALE);
    expect(s.rig.scale.y).toBeCloseTo(SCOUT_SCALE);
    expect(s.facing).toBe(1);
    const keys: string[] = [];
    const walk = (c: { children: readonly unknown[] }) => {
      for (const ch of c.children) {
        if (ch instanceof StubPart) keys.push(ch.part);
        walk(ch as { children: readonly unknown[] });
      }
    };
    walk(s);
    expect(keys).toEqual(expect.arrayContaining(['scout.scarf', 'scout.scarfTail', 'mouse.head', 'mouse.face.neutral']));
    s.facing = -1;
    expect(s.rig.scale.x).toBeCloseTo(-SCOUT_SCALE);
  });

  for (const reduced of [false, true]) {
    it(`labels fork0..fork2 at the plan's reveal times and calls onFork in order (reduced=${reduced})`, () => {
      const s = scout();
      const result = scoutResultFromMask(0b010);
      const calls: [number, ScoutMark][] = [];
      const tl = runOf(s, result, reduced, (i, m) => calls.push([i, m]));
      const plan = planScoutRun(FORKS, result);
      for (let i = 0; i < 3; i++) expect(tl.labels[`fork${i}`]).toBeCloseTo(plan.forkAt[i]!, 6);
      expect(tl.duration()).toBeCloseTo(plan.duration, 6);
      play(s, tl);
      expect(calls).toEqual([
        [0, 'clear'],
        [1, 'blocked'],
        [2, 'clear'],
      ]);
    });
  }

  it('starts left of fork 0 on the lane, scurries off past fork 2 and ends faded out', () => {
    const s = scout();
    const tl = runOf(s, scoutResultFromMask(0));
    const samples = play(s, tl);
    // Sample 0 is before the first render; the start is set on the first frame.
    expect(samples[1]!.x).toBeLessThan(FORKS[0]);
    for (const p of samples.slice(1)) expect(p.y).toBe(Y);
    expect(s.x).toBeGreaterThan(FORKS[2]);
    expect(s.alpha).toBe(0);
  });

  it('hops (quick small arcs) when running, not in reduced motion', () => {
    const full = play(scout(), runOf(live[live.length - 1]!, scoutResultFromMask(0)));
    expect(Math.min(...full.map((p) => p.rigY))).toBeLessThan(-2);
    const s = scout();
    const reduced = play(s, runOf(s, scoutResultFromMask(0b111), true));
    for (const p of reduced) {
      expect(p.rigY).toBe(0);
      expect(p.rigRot).toBe(0);
      expect(p.sx).toBe(1);
    }
  });

  it('recoils back from a blocked fork (full motion); reduced motion never travels back', () => {
    const blocked = scoutResultFromMask(0b001);
    const plan = planScoutRun(FORKS, blocked);
    const s1 = scout();
    const full = play(s1, runOf(s1, blocked));
    const after = full.filter((p) => p.t > plan.forkAt[0] && p.t < plan.forkAt[0] + 0.3);
    expect(Math.min(...after.map((p) => p.x))).toBeLessThan(FORKS[0] - 14 - 5);
    expect(after.some((p) => p.face === 'mouse.face.panic')).toBe(true);

    const s2 = scout();
    const red = play(s2, runOf(s2, blocked, true)).slice(1);
    for (let i = 1; i < red.length; i++) expect(red[i]!.x).toBeGreaterThanOrEqual(red[i - 1]!.x - 1e-9);
    // The flinch is a cross-fade instead.
    const flinch = red.filter((p) => p.t > plan.forkAt[0] && p.t < plan.forkAt[0] + 0.6);
    expect(Math.min(...flinch.map((p) => p.alpha))).toBeLessThan(0.7);
  });

  it('plays straight through: nothing before a fork reveal depends on that fork (or later) answer', () => {
    for (let i = 0; i < 3; i++) {
      for (let m = 0; m < 8; m++) {
        const a = scoutResultFromMask(m);
        const b = scoutResultFromMask(m ^ (1 << i)); // differs only at fork i
        const sa = scout(), sb = scout();
        const ta = runOf(sa, a), tb = runOf(sb, b);
        const cut = ta.labels[`fork${i}`]!;
        const pa = play(sa, ta).filter((p) => p.t < cut - 1e-6);
        const pb = play(sb, tb).filter((p) => p.t < cut - 1e-6);
        expect(pb).toEqual(pa);
      }
    }
  });

  it('reset() puts it back at the start, visible, calm; stop() kills the run', () => {
    const s = scout();
    const tl = runOf(s, scoutResultFromMask(0b111));
    tl.pause(0);
    tl.time(2.2, false);
    s.reset();
    expect(tl.isActive()).toBe(false);
    expect(s.timeline).toBeNull();
    expect(s.x).toBe(planScoutRun(FORKS, scoutResultFromMask(0)).startX);
    expect(s.y).toBe(Y);
    expect(s.alpha).toBe(1);
    expect(s.rig.y).toBe(0);
    expect(face(s)).toBe('mouse.face.neutral');

    const tl2 = runOf(s, scoutResultFromMask(0));
    s.stop();
    expect(tl2.isActive()).toBe(false);
    expect(s.timeline).toBeNull();
  });
});
