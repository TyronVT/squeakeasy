'use client';
import type { Ticker } from 'pixi.js';

/** Boil variants per part (variant 0 is the clean drawing). */
export const BOIL_VARIANTS = 3;
/** Vertex jitter at UNIT 64 (SPEC §7.5). */
export const BOIL_PX = 0.8;
/** 8 fps. */
export const BOIL_FRAME_MS = 125;

export interface BoilTarget {
  applyBoil(frame: number): void;
}

/**
 * One shared clock cycles every boiling sprite through variants 1..3.
 * Disabled = everyone shows variant 0.
 */
export class BoilClock {
  private readonly targets = new Set<BoilTarget>();
  private elapsed = 0;
  private _enabled = false;
  /** Hit-stop: hold the current frame. */
  frozen = false;
  frame = 0;

  get enabled(): boolean {
    return this._enabled;
  }

  set enabled(on: boolean) {
    if (on === this._enabled) return;
    this._enabled = on;
    this.frame = on ? 1 : 0;
    this.broadcast();
  }

  add(t: BoilTarget): void {
    this.targets.add(t);
    t.applyBoil(this.frame);
  }

  remove(t: BoilTarget): void {
    this.targets.delete(t);
  }

  attach(ticker: Ticker): () => void {
    const fn = (tk: Ticker) => this.tick(tk.deltaMS);
    ticker.add(fn);
    return () => {
      ticker.remove(fn);
    };
  }

  tick(dtMs: number): void {
    if (!this._enabled || this.frozen) return;
    this.elapsed += dtMs;
    if (this.elapsed < BOIL_FRAME_MS) return;
    this.elapsed %= BOIL_FRAME_MS;
    this.frame = (this.frame % BOIL_VARIANTS) + 1;
    this.broadcast();
  }

  private broadcast(): void {
    for (const t of this.targets) t.applyBoil(this.frame);
  }
}
