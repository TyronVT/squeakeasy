import { describe, expect, it } from 'vitest';
import { FOLLOW, FollowCamera, followY, lerpStep, type FollowHost } from './camera';

const bounds = { viewportHeight: 600, worldHeight: 1000, headroom: 40 };

describe('follow camera (SPEC §8.2)', () => {
  it('puts the focus at the anchor, clamped to the world', () => {
    expect(followY(500, bounds)).toBeCloseTo(600 * FOLLOW.anchor - 500);
    // Near the top: at most the headroom above the world.
    expect(followY(0, bounds)).toBe(40);
    // Near the bottom: the world's bottom edge stays at the viewport's bottom.
    expect(followY(990, bounds)).toBe(600 - 1000);
    // A world shorter than the viewport never scrolls past the headroom.
    expect(followY(300, { viewportHeight: 900, worldHeight: 700, headroom: 0 })).toBe(0);
  });

  it('eases 12% per 60 fps frame, independent of frame rate', () => {
    expect(lerpStep(0, 100, 1000 / 60)).toBeCloseTo(12);
    const two = lerpStep(lerpStep(0, 100, 1000 / 60), 100, 1000 / 60);
    expect(lerpStep(0, 100, 2000 / 60)).toBeCloseTo(two);
    expect(lerpStep(99.99, 100, 16)).toBe(100);
  });

  it('snaps first, then follows; snaps again on a big jump (seek)', () => {
    const ticker = { add: () => {}, remove: () => {} } as never;
    let y = 0;
    let focus = 500;
    const host: FollowHost = { get y() { return y; }, setY: (v) => void (y = v), bounds: () => bounds };
    const cam = new FollowCamera(ticker, host, () => focus);
    cam.update(16);
    expect(y).toBe(followY(500, bounds));
    focus = 560;
    cam.update(1000 / 60);
    expect(y).toBeCloseTo(followY(500, bounds) + (followY(560, bounds) - followY(500, bounds)) * 0.12);
    focus = 0;
    y = -2000; // far away: snap
    cam.update(16);
    expect(y).toBe(followY(0, bounds));
    cam.destroy();
  });
});
