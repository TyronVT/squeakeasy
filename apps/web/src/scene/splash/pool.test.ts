import { describe, expect, it } from 'vitest';
import { particleLook, stepParticle, type ParticleState } from './pool';

function particle(over: Partial<ParticleState> = {}): ParticleState {
  return {
    x: 0, y: 0, vx: 0, vy: 0, g: 0, drag: 1, age: 0, life: 1,
    rot: 0, spin: 0, s0: 1, s1: 0, a0: 1, fade: 0.5, align: false,
    ...over,
  };
}

describe('stepParticle', () => {
  it('integrates velocity and gravity and expires at the end of life', () => {
    const p = particle({ vx: 100, g: 200, life: 0.5 });
    expect(stepParticle(p, 0.1)).toBe(true);
    expect(p.x).toBeCloseTo(10);
    expect(p.vy).toBeCloseTo(20);
    expect(p.y).toBeGreaterThan(0);
    expect(stepParticle(p, 0.5)).toBe(false);
  });

  it('applies drag per second and aligns to the velocity when asked', () => {
    const p = particle({ vx: 100, drag: 0.25, align: true, vy: -100, life: 2 });
    stepParticle(p, 1);
    expect(p.vx).toBeCloseTo(25);
    expect(p.rot).toBeCloseTo(Math.atan2(p.vy, p.vx));
  });
});

describe('particleLook', () => {
  it('lerps scale over life and fades over the last `fade` share', () => {
    const p = particle({ s0: 2, s1: 1, fade: 0.5 });
    p.age = 0.25;
    expect(particleLook(p)).toEqual({ scale: 1.75, alpha: 1 });
    p.age = 0.75;
    expect(particleLook(p).alpha).toBeCloseTo(0.5);
    p.age = 1;
    expect(particleLook(p).alpha).toBeCloseTo(0);
  });
});
