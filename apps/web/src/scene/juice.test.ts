import { describe, expect, it } from 'vitest';
import gsap from 'gsap';
import { addShake, FlashGate, FLASH_MIN_GAP, JUICE, SHAKE, shakeDuration, shakeOffset, traumaAt, valueNoise } from './juice';

describe('valueNoise', () => {
  it('stays in [-1, 1], is smooth and deterministic', () => {
    const n = valueNoise(7);
    const m = valueNoise(7);
    let prev = n(0);
    for (let t = 0; t < 50; t += 0.01) {
      const v = n(t);
      expect(v).toBeGreaterThanOrEqual(-1);
      expect(v).toBeLessThanOrEqual(1);
      expect(Math.abs(v - prev)).toBeLessThan(0.1);
      expect(m(t)).toBe(v);
      prev = v;
    }
  });
});

describe('trauma shake (SPEC §9.5)', () => {
  it('decays 1.2/s and stops', () => {
    expect(traumaAt(0.6, 0)).toBeCloseTo(0.6);
    expect(traumaAt(0.6, 0.25)).toBeCloseTo(0.3);
    expect(traumaAt(0.6, shakeDuration(0.6))).toBe(0);
    expect(shakeDuration(0.35)).toBeCloseTo(0.35 / SHAKE.decay);
  });

  it('never exceeds 10 px x, 8 px y, 0.6° roll', () => {
    for (let t = 0; t < 1; t += 0.003) {
      const o = shakeOffset(1, t, 3, 1);
      expect(Math.abs(o.x)).toBeLessThanOrEqual(SHAKE.maxX + 1e-9);
      expect(Math.abs(o.y)).toBeLessThanOrEqual(SHAKE.maxY + 1e-9);
      expect(Math.abs(o.rotation)).toBeLessThanOrEqual(SHAKE.maxRoll + 1e-9);
    }
  });

  it('biases toward the hit direction', () => {
    let right = 0;
    let left = 0;
    for (let t = 0; t < 0.5; t += 0.01) {
      right += shakeOffset(0.6, t, 11, 1).x;
      left += shakeOffset(0.6, t, 11, -1).x;
    }
    expect(right).toBeGreaterThan(0);
    expect(left).toBeLessThan(0);
  });

  it('is seek-safe: any seek lands on the exact offset, and rests outside the shake', () => {
    const seen: [number, number, number][] = [];
    const target = { setShake: (x: number, y: number, r: number) => void seen.push([x, y, r]) };
    const tl = gsap.timeline({ paused: true });
    tl.to({}, { duration: 2 });
    const d = addShake(tl, target, JUICE.down.trauma, 0.5, 9);
    tl.seek(0.5 + d / 2, true);
    const mid = seen.at(-1)!;
    const want = shakeOffset(JUICE.down.trauma, d / 2, 9);
    expect(mid[0]).toBeCloseTo(want.x);
    expect(mid[1]).toBeCloseTo(want.y);
    tl.seek(1.9, true);
    expect(seen.at(-1)).toEqual([0, 0, 0]);
    tl.seek(0.6, true);
    tl.seek(0, true);
    expect(seen.at(-1)).toEqual([0, 0, 0]);
    tl.kill();
  });
});

describe('FlashGate (WCAG 2.3.1)', () => {
  it('allows at most one flash per 334 ms', () => {
    const g = new FlashGate();
    expect(g.allow(0)).toBe(true);
    expect(g.allow(0.2)).toBe(false);
    expect(g.allow(FLASH_MIN_GAP)).toBe(true);
    expect(g.allow(FLASH_MIN_GAP + 0.1)).toBe(false);
  });
});
