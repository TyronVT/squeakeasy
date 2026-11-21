import { describe, expect, it } from 'vitest';
import {
  FOLLOW,
  type Facing,
  type Pt,
  facingFor,
  followLag,
  planWalk,
  restSlot,
  simplifyPath,
  squadJitter,
  trailFor,
} from './Squad';

const N = 4;
const J = [0, 0, 0, 0];

function formation(at: Pt, facing: Facing, jitter = J): { start: Pt[]; facing: Facing[] } {
  return {
    start: jitter.map((j, r) => restSlot(at, facing, r, j)),
    facing: jitter.map(() => facing),
  };
}

const close = (a: number, b: number) => expect(a).toBeCloseTo(b, 6);

describe('follow timing', () => {
  it('lags 180 ms, then 60 ms per further follower', () => {
    expect([0, 1, 2, 3].map(followLag).map((v) => Math.round(v * 1000))).toEqual([0, 180, 240, 300]);
    close(trailFor(4), 0.3);
    close(trailFor(1), 0);
  });

  it('jitter is seeded, bounded, and zero for the leader', () => {
    const a = squadJitter(N, 7);
    expect(a).toEqual(squadJitter(N, 7));
    expect(a[0]).toBe(0);
    for (const j of a) expect(Math.abs(j)).toBeLessThanOrEqual(FOLLOW.jitter);
    expect(squadJitter(N, 8)).not.toEqual(a);
  });
});

describe('planWalk', () => {
  it('a +x hop ends in formation FOLLOW.spacing px per rank behind, each follower lagged', () => {
    const f = formation({ x: 0, y: 0 }, 1);
    const plan = planWalk(f.start, f.facing, [{ x: 200, y: 0 }], [1], J);
    close(plan.duration, 1 + trailFor(N));
    plan.members.forEach((m, r) => {
      close(m.end.x, 200 - FOLLOW.spacing * r);
      close(m.end.y, 0);
      expect(m.facing).toBe(1);
      close(m.legs[0]!.at, followLag(r));
      close(m.endAt, r === 0 ? 1 : 1 + followLag(r));
    });
  });

  it('a -x hop puts the followers on the +x side, facing left', () => {
    const f = formation({ x: 0, y: 0 }, -1);
    const plan = planWalk(f.start, f.facing, [{ x: -150, y: 0 }], [1], J);
    plan.members.forEach((m, r) => {
      close(m.end.x, -150 + FOLLOW.spacing * r);
      expect(m.facing).toBe(-1);
    });
  });

  it('a U-turn sends followers to the turning point before they come back', () => {
    const f = formation({ x: 100, y: 0 }, 1);
    const plan = planWalk(f.start, f.facing, [{ x: 0, y: 0 }], [1], J);
    const f1 = plan.members[1]!;
    expect(f1.legs.length).toBe(2);
    close(f1.legs[0]!.x, 100);
    expect(f1.legs[0]!.facing).toBe(1);
    close(f1.legs[1]!.x, FOLLOW.spacing);
    expect(f1.legs[1]!.facing).toBe(-1);
    // Same speed as the leader: leg durations split by length.
    close(f1.legs[0]!.dur + f1.legs[1]!.dur, 1);
  });

  it('a mostly vertical move lands followers beside the leader on the new floor', () => {
    const f = formation({ x: 0, y: 0 }, 1);
    const plan = planWalk(f.start, f.facing, [{ x: 4, y: 120 }], [1], J);
    plan.members.forEach((m, r) => {
      close(m.end.x, 4 - FOLLOW.spacing * r);
      close(m.end.y, 120);
      expect(m.facing).toBe(1);
    });
  });

  it('followers walk the corners of a path instead of cutting across', () => {
    const f = formation({ x: 0, y: 0 }, 1);
    const pts = [
      { x: 100, y: 0 },
      { x: 100, y: -60 },
      { x: 200, y: -60 },
    ];
    const plan = planWalk(f.start, f.facing, pts, [1, 0.6, 1], J);
    for (let r = 1; r < N; r++) {
      const visited = plan.members[r]!.legs.map((l) => `${Math.round(l.x)},${Math.round(l.y)}`);
      expect(visited).toContain('100,0');
      expect(visited).toContain('100,-60');
      close(plan.members[r]!.end.x, 200 - FOLLOW.spacing * r);
      close(plan.members[r]!.end.y, -60);
    }
    // Followers move continuously: each leg starts where the previous one ended in time.
    const legs = plan.members[3]!.legs;
    for (let i = 1; i < legs.length; i++) close(legs[i]!.at, legs[i - 1]!.at + legs[i - 1]!.dur);
  });

  it('jitter offsets a follower path vertically', () => {
    const jit = [0, 5, -4, 2];
    const f = formation({ x: 0, y: 0 }, 1, jit);
    const plan = planWalk(f.start, f.facing, [{ x: 100, y: 0 }], [1], jit);
    plan.members.forEach((m, r) => close(m.end.y, jit[r]!));
  });

  it('zero-length moves produce no legs', () => {
    const f = formation({ x: 0, y: 0 }, 1);
    const plan = planWalk(f.start, f.facing, [{ x: 0, y: 0 }], [1], J);
    expect(plan.duration).toBe(0);
    for (const m of plan.members) expect(m.legs).toEqual([]);
  });
});

describe('helpers', () => {
  it('facingFor keeps the facing on vertical or tiny moves', () => {
    expect(facingFor(10, 0, -1)).toBe(1);
    expect(facingFor(-10, 3, 1)).toBe(-1);
    expect(facingFor(2, 50, -1)).toBe(-1);
    expect(facingFor(0.2, 0, -1)).toBe(-1);
  });

  it('simplifyPath drops collinear and tiny interior points', () => {
    const p = simplifyPath([
      { x: 0, y: 0 },
      { x: 50, y: 0 },
      { x: 100, y: 0 },
      { x: 102, y: 1 },
      { x: 100, y: 60 },
    ]);
    expect(p).toEqual([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 60 },
    ]);
  });
});
