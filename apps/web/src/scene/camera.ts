'use client';
// SPEC §8.2 portrait "dig down": the camera follows the crew vertically, easing toward it
// (lerp 0.12 per 60 fps frame), clamped to the world. Pure math below; `FollowCamera` drives it.
import type { Ticker } from 'pixi.js';

export const FOLLOW = {
  /** Fraction of the remaining distance covered per 60 fps frame (SPEC §8.2). */
  lerp: 0.12,
  /** Where the crew sits in the viewport, as a fraction of its height from the top. */
  anchor: 0.42,
  /** Snap instead of easing when the target jumps more than this many viewports (seeks). */
  snapViewports: 1.5,
} as const;

export interface FollowBounds {
  viewportHeight: number;
  worldHeight: number;
  /** Extra world px allowed above the world's top (sky headroom for the crew on the grass). */
  headroom: number;
}

/**
 * Camera y (the rig's y, scale 1) that puts world y `focusY` at the anchor, clamped so the view
 * never shows past the bottom of the world or more than `headroom` above its top.
 */
export function followY(focusY: number, b: FollowBounds, anchor: number = FOLLOW.anchor): number {
  const want = b.viewportHeight * anchor - focusY;
  const max = Math.max(0, b.headroom);
  const min = Math.min(max, b.viewportHeight - b.worldHeight);
  return Math.max(min, Math.min(max, want));
}

/** Frame-rate independent lerp: `lerp` per 16.67 ms frame. */
export function lerpStep(current: number, target: number, dtMs: number, lerp: number = FOLLOW.lerp): number {
  const k = 1 - Math.pow(1 - lerp, Math.max(0, dtMs) / (1000 / 60));
  const next = current + (target - current) * k;
  return Math.abs(target - next) < 0.05 ? target : next;
}

export interface FollowHost {
  /** Current camera y. */
  readonly y: number;
  setY(y: number): void;
  bounds(): FollowBounds | null;
}

/**
 * Eases the camera toward `focus()` (a world y, or null to hold) on every ticker frame.
 * Reads the crew's position, so it stays right whatever the replay timeline does (play, seek,
 * skip, restart). `snap()` jumps straight there (first frame, rebuilds).
 */
export class FollowCamera {
  private readonly tick = (t: Ticker) => this.update(t.deltaMS);
  private snapped = false;

  constructor(
    private readonly ticker: Ticker,
    private readonly host: FollowHost,
    private readonly focus: () => number | null,
  ) {
    ticker.add(this.tick);
  }

  target(): number | null {
    const f = this.focus();
    const b = this.host.bounds();
    if (f === null || !b) return null;
    return followY(f, b);
  }

  snap(): void {
    const t = this.target();
    if (t === null) return;
    this.host.setY(t);
    this.snapped = true;
  }

  update(dtMs: number): void {
    const t = this.target();
    if (t === null) return;
    const b = this.host.bounds();
    const far = b ? Math.abs(t - this.host.y) > b.viewportHeight * FOLLOW.snapViewports : false;
    if (!this.snapped || far) {
      this.snap();
      return;
    }
    const y = lerpStep(this.host.y, t, dtMs);
    if (y !== this.host.y) this.host.setY(y);
  }

  destroy(): void {
    this.ticker.remove(this.tick);
  }
}
