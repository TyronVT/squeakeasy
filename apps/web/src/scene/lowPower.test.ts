import { describe, expect, it } from 'vitest';
import { FrameWindow, LOW_POWER, stageResolution } from './lowPower';

const feed = (w: FrameWindow, ms: number, totalMs: number) => {
  let last: number | null = null;
  for (let t = 0; t < totalMs; t += ms) last = w.push(ms);
  return last;
};

describe('lowPower frame window (SPEC §7.5: avg frame > 22 ms over 2 s)', () => {
  it('60 fps never trips it; 30 fps does once the window is full', () => {
    expect(feed(new FrameWindow(), 1000 / 60, 10_000)).toBeLessThan(LOW_POWER.slowFrameMs);
    const w = new FrameWindow();
    expect(feed(w, 33, LOW_POWER.warmupMs + 1000)).toBeNull(); // window not full yet
    expect(feed(w, 33, 1500)).toBeGreaterThan(LOW_POWER.slowFrameMs);
  });

  it('ignores the warm-up and single hitches', () => {
    const w = new FrameWindow();
    feed(w, 100, LOW_POWER.warmupMs); // slow start (bakes): ignored
    expect(w.push(1000)).toBeNull(); // a 1 s hitch: ignored
    expect(feed(w, 1000 / 60, 3000)).toBeLessThan(LOW_POWER.slowFrameMs);
  });

  it('caps the resolution at 1 in low power', () => {
    expect(stageResolution(3, false, false)).toBe(2);
    expect(stageResolution(3, true, false)).toBe(1.5);
    expect(stageResolution(3, false, true)).toBe(1);
  });
});
