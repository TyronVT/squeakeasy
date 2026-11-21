import { describe, expect, it } from 'vitest';
import { budgeted, burstDuration, flightAt, MAX_PARTICLES, planFlights, setParticleBudget } from './particles';

describe('particle flights', () => {
  it('are deterministic per seed', () => {
    const a = planFlights(10, { x: 0, y: 0, seed: 4 });
    const b = planFlights(10, { x: 0, y: 0, seed: 4 });
    const c = planFlights(10, { x: 0, y: 0, seed: 5 });
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });

  it('follow a ballistic arc and respect the stagger', () => {
    const [f] = planFlights(1, { x: 10, y: 20, angle: [-Math.PI / 2, -Math.PI / 2], speed: [100, 100], gravity: 200, spread: 0 });
    expect(flightAt(f!, 0)).toEqual({ x: 10, y: 20 });
    const p = flightAt(f!, 0.5);
    expect(p.x).toBeCloseTo(10);
    expect(p.y).toBeCloseTo(20 - 50 + 25);
    const fl = planFlights(5, { x: 0, y: 0, stagger: 0.1, life: [1, 1] });
    expect(burstDuration(fl)).toBeCloseTo(1.4);
  });

  it('caps the pool at 120', () => {
    expect(MAX_PARTICLES).toBe(120);
  });
});

describe('particle budget (low power halves particles)', () => {
  it('scales counts, never to zero', () => {
    expect(budgeted(40)).toBe(40);
    setParticleBudget(0.5);
    expect(budgeted(40)).toBe(20);
    expect(budgeted(3)).toBe(2);
    expect(budgeted(1)).toBe(1);
    expect(budgeted(0)).toBe(0);
    setParticleBudget(1);
  });
});
