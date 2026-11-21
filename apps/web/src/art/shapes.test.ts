import { describe, expect, it } from 'vitest';
import { boundsOf, capsulePts, circlePts, jitter, roundRectPts, segmentsFor } from './shapes';
import { rng } from './rng';

describe('shapes', () => {
  it('circle points lie on the radius and are flat x,y pairs', () => {
    const pts = circlePts(10, -5, 18);
    expect(pts.length % 2).toBe(0);
    expect(pts.length / 2).toBe(segmentsFor(18));
    for (let i = 0; i < pts.length; i += 2) {
      expect(Math.hypot(pts[i]! - 10, pts[i + 1]! + 5)).toBeCloseTo(18, 6);
    }
  });

  it('round rect stays inside its box and clamps the radius', () => {
    const b = boundsOf(roundRectPts(0, 0, 40, 10, 99));
    expect(b.minX).toBeCloseTo(0);
    expect(b.maxX).toBeCloseTo(40);
    expect(b.minY).toBeCloseTo(0);
    expect(b.maxY).toBeCloseTo(10);
  });

  it('capsule is centred', () => {
    const b = boundsOf(capsulePts(0, 0, 26, 24));
    expect(b.minX).toBeCloseTo(-13);
    expect(b.maxX).toBeCloseTo(13);
    expect(b.minY).toBeCloseTo(-12);
    expect(b.maxY).toBeCloseTo(12);
  });

  it('jitter is bounded, seeded and non-mutating', () => {
    const pts = circlePts(0, 0, 20);
    const a = jitter(pts, 0.8, rng(1));
    const b = jitter(pts, 0.8, rng(1));
    expect(a).toEqual(b);
    expect(a).not.toBe(pts);
    a.forEach((v, i) => expect(Math.abs(v - pts[i]!)).toBeLessThanOrEqual(0.8));
    expect(jitter(pts, 0, rng(1))).toEqual(pts);
  });
});
