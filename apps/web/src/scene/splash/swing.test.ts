import { describe, expect, it } from 'vitest';
import { HIT, REST, SWING, ballistic, crossed, poseTip, restPose, swingPose, wrap01 } from './swing';

describe('swingPose', () => {
  it('is continuous across every phase boundary and the loop seam', () => {
    const marks = [SWING.windEnd, SWING.hangEnd, SWING.impact, SWING.holdEnd];
    const e = 1e-6;
    for (const m of marks) {
      const a = swingPose(m - e);
      const b = swingPose(m + e);
      expect(Math.abs(a.arm - b.arm)).toBeLessThan(1e-3);
      expect(Math.abs(a.lean - b.lean)).toBeLessThan(1e-3);
      expect(Math.abs(a.sx - b.sx)).toBeLessThan(1e-3);
      expect(Math.abs(a.sy - b.sy)).toBeLessThan(1e-3);
    }
    const end = swingPose(1 - e);
    const start = swingPose(0);
    expect(end.arm).toBeCloseTo(start.arm, 3);
    expect(end.sx).toBeCloseTo(1, 3);
  });

  it('winds up behind the shoulder, then strikes forward with a squash', () => {
    expect(swingPose(SWING.hangEnd - 0.001).arm).toBeLessThan(SWING.top + 0.01);
    const hit = swingPose(SWING.impact);
    expect(hit.arm).toBeCloseTo(SWING.hit, 2);
    expect(hit.sx).toBeGreaterThan(1);
    expect(hit.sy).toBeLessThan(1);
    // Stretch at the top of the wind-up (anticipation).
    expect(swingPose(SWING.windEnd).sy).toBeGreaterThan(1);
  });

  it('wraps phases outside [0, 1)', () => {
    expect(wrap01(1.25)).toBeCloseTo(0.25);
    expect(wrap01(-0.25)).toBeCloseTo(0.75);
    expect(swingPose(1.3).arm).toBeCloseTo(swingPose(0.3).arm);
  });
});

describe('crossed', () => {
  it('detects a mark inside the step, including after wrapping past 1', () => {
    expect(crossed(0.45, 0.55, 0.5)).toBe(true);
    expect(crossed(0.5, 0.6, 0.5)).toBe(false);
    expect(crossed(0.49, 0.5, 0.5)).toBe(true);
    expect(crossed(0.9, 1.52, 0.5)).toBe(true);
    expect(crossed(0.9, 1.2, 0.5)).toBe(false);
    expect(crossed(0.6, 0.4, 0.5)).toBe(false);
  });
});

describe('impact geometry', () => {
  it('lands the pick tip in front of the mouse, about a hand above the floor', () => {
    expect(HIT.x).toBeGreaterThan(30);
    expect(HIT.y).toBeLessThan(0);
    expect(HIT.y).toBeGreaterThan(-30);
    expect(poseTip(swingPose(SWING.impact))).toEqual(HIT);
  });

  it('keeps the wind-up tip behind the mouse', () => {
    expect(poseTip(swingPose(SWING.hangEnd)).x).toBeLessThan(0);
  });
});

describe('restPose', () => {
  it('plants the pick, wipes the brow with the free paw, and returns to ready', () => {
    expect(restPose(0).arm).toBeCloseTo(SWING.ready);
    expect(restPose(0.18).arm).toBeCloseTo(REST.lean);
    const wipe = restPose(0.4);
    expect(wipe.paw).not.toBeNull();
    expect(wipe.face).toBe('blink');
    expect(restPose(0.7).face).toBe('happy');
    expect(restPose(0.7).paw).toBeNull();
    expect(restPose(1).arm).toBeCloseTo(SWING.ready);
    expect(restPose(1).face).toBe('neutral');
  });

  it('keeps the planted pick head at or above the floor', () => {
    const tip = poseTip({ arm: REST.lean, lean: 0, sx: 1, sy: 1 });
    expect(tip.y).toBeLessThanOrEqual(2);
  });
});

describe('ballistic', () => {
  it('reaches the target at the given time', () => {
    const p0 = { x: -40, y: -60 };
    const p1 = { x: 50, y: -30 };
    const t = 0.9;
    const g = 520;
    const v = ballistic(p0, p1, t, g);
    expect(p0.x + v.vx * t).toBeCloseTo(p1.x);
    expect(p0.y + v.vy * t + 0.5 * g * t * t).toBeCloseTo(p1.y);
    // Arcs upward first.
    expect(v.vy).toBeLessThan(0);
  });
});
