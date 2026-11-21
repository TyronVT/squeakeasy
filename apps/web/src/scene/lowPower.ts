'use client';
// SPEC §7.5 / §11 `lowPower`: watch frame times; when the average frame over 2 s is slower than
// 22 ms, report once. The page then drops boil, paper grain and half the particles, and caps the
// canvas resolution at 1.
import type { Ticker } from 'pixi.js';

export const LOW_POWER = {
  /** Average frame time that counts as slow, ms (≈ 45 fps). */
  slowFrameMs: 22,
  /** Window the average is taken over, ms. */
  windowMs: 2000,
  /** Ignore the first stretch after start (texture bakes, compiles, first layout). */
  warmupMs: 1500,
  /** A single frame longer than this is a hitch (tab switch, GC, breakpoint), not load: skip it. */
  hitchMs: 250,
} as const;

/** Rolling-window frame monitor. Pure: feed it frame deltas, it says when the window is slow. */
export class FrameWindow {
  private readonly frames: number[] = [];
  private sum = 0;
  private elapsed = 0;

  /** Add one frame; returns the window's average frame time once the window is full, else null. */
  push(dtMs: number): number | null {
    this.elapsed += dtMs;
    if (this.elapsed <= LOW_POWER.warmupMs || dtMs > LOW_POWER.hitchMs || dtMs <= 0) return null;
    this.frames.push(dtMs);
    this.sum += dtMs;
    while (this.sum - this.frames[0]! >= LOW_POWER.windowMs) this.sum -= this.frames.shift()!;
    if (this.sum < LOW_POWER.windowMs) return null;
    return this.sum / this.frames.length;
  }

  reset(): void {
    this.frames.length = 0;
    this.sum = 0;
    this.elapsed = 0;
  }
}

/** Calls `onSlow` once if frames get slow. Returns a detach function. */
export function watchFrames(ticker: Ticker, onSlow: (avgMs: number) => void): () => void {
  const win = new FrameWindow();
  let fired = false;
  const tick = (t: Ticker) => {
    if (fired) return;
    const avg = win.push(t.deltaMS);
    if (avg !== null && avg > LOW_POWER.slowFrameMs) {
      fired = true;
      onSlow(avg);
    }
  };
  ticker.add(tick);
  const onVisible = () => {
    // Background tabs stall the ticker; start the window again when the tab returns.
    if (!document.hidden) win.reset();
  };
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    ticker.remove(tick);
    document.removeEventListener('visibilitychange', onVisible);
  };
}

/** Canvas resolution for a device (SPEC §8.4), capped at 1 in low power (SPEC §11). */
export function stageResolution(dpr: number, coarsePointer: boolean, lowPower: boolean): number {
  if (lowPower) return 1;
  return Math.min(dpr || 1, coarsePointer ? 1.5 : 2);
}
