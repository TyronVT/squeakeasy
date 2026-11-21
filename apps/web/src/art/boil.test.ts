import { describe, expect, it } from 'vitest';
import { BOIL_FRAME_MS, BoilClock } from './boil';

describe('BoilClock', () => {
  const spy = () => {
    const frames: number[] = [];
    return { frames, target: { applyBoil: (f: number) => frames.push(f) } };
  };

  it('shows the clean variant while disabled and cycles 1..3 at 8 fps when enabled', () => {
    const clock = new BoilClock();
    const { frames, target } = spy();
    clock.add(target);
    clock.tick(1000);
    expect(frames).toEqual([0]);

    clock.enabled = true;
    for (let i = 0; i < 4; i++) clock.tick(BOIL_FRAME_MS);
    expect(frames).toEqual([0, 1, 2, 3, 1, 2]);

    clock.enabled = false;
    expect(frames.at(-1)).toBe(0);
  });

  it('holds the frame while frozen (hit-stop) and stops updating removed targets', () => {
    const clock = new BoilClock();
    const { frames, target } = spy();
    clock.enabled = true;
    clock.add(target);
    clock.frozen = true;
    clock.tick(BOIL_FRAME_MS * 3);
    expect(frames).toEqual([1]);
    clock.frozen = false;
    clock.remove(target);
    clock.tick(BOIL_FRAME_MS);
    expect(frames).toEqual([1]);
  });
});
