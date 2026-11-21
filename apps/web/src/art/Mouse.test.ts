import { afterEach, describe, expect, it, vi } from 'vitest';
import { Container } from 'pixi.js';
import gsap from 'gsap';
import type { ArtKit } from './ArtKit';

// A real ColorMatrixFilter probes WebGL on construction; Node has no canvas.
vi.mock('pixi.js', async (importOriginal) => {
  const pixi = await importOriginal<typeof import('pixi.js')>();
  class FakeColorMatrixFilter extends pixi.Filter {
    matrix: number[] = [];
    constructor() {
      super({});
    }
  }
  return { ...pixi, ColorMatrixFilter: FakeColorMatrixFilter };
});

import { BANDIT_FUR_TINT, Mouse } from './Mouse';

/** Stand-in for ArtKit: sprites are plain containers with the PartSprite fields Mouse touches. */
class StubPart extends Container {
  part = '';
}
const kit = {
  sprite: (key: string) => Object.assign(new StubPart(), { part: key }),
} as unknown as ArtKit;

const live: Mouse[] = [];
function mouse(role: 'leader' | 'bandit' = 'leader', reduced = false): Mouse {
  const m = new Mouse(kit, role);
  m.reducedMotion = reduced;
  live.push(m);
  return m;
}

afterEach(() => {
  for (const m of live.splice(0)) m.destroy({ children: true });
});

type MotionName = 'lookAround' | 'anticipate' | 'hurt' | 'dizzy' | 'fallInPit' | 'celebrate' | 'sadDroop' | 'sweat';
const MOTIONS: [MotionName, (m: Mouse) => gsap.core.Timeline][] = [
  ['lookAround', (m) => m.lookAround()],
  ['anticipate', (m) => m.anticipate()],
  ['hurt', (m) => m.hurt(1)],
  ['dizzy', (m) => m.dizzy()],
  ['fallInPit', (m) => m.fallInPit()],
  ['celebrate', (m) => m.celebrate()],
  ['sadDroop', (m) => m.sadDroop()],
  ['sweat', (m) => m.sweat()],
];

describe('Mouse motions', () => {
  for (const reduced of [false, true]) {
    for (const [name, run] of MOTIONS) {
      it(`${name} returns a finite timeline and cleans up its fx (reduced=${reduced})`, () => {
        const m = mouse('leader', reduced);
        const tl = run(m);
        const d = tl.duration();
        expect(Number.isFinite(d)).toBe(true);
        expect(d).toBeGreaterThan(0);
        expect(d).toBeLessThan(2);
        tl.progress(1, false);
        expect(m.fx.children.length).toBe(0);
      });
    }
  }

  it('idle() is idempotent and returns an empty finite timeline', () => {
    const m = mouse();
    const tl = m.idle();
    expect(tl.duration()).toBe(0);
    expect(m.idle().duration()).toBe(0);
  });

  it('hurt knocks back away from the hit and returns', () => {
    const m = mouse();
    m.x = 100;
    const tl = m.hurt(1);
    tl.progress(0.2, false); // just past the 60 ms knock
    expect(m.x).toBeLessThan(100);
    tl.progress(1, false);
    expect(m.x).toBeCloseTo(100, 5);
    expect(m.faceName).toBe('panic');
  });

  it('reduced-motion hurt keeps the face but not the knockback', () => {
    const m = mouse('leader', true);
    m.x = 50;
    const tl = m.hurt(-1);
    tl.progress(0.2, false);
    expect(m.x).toBe(50);
    tl.progress(1, false);
    expect(m.faceName).toBe('panic');
  });

  it('restore() returns to the rest pose and keeps position, facing and the bandit tint', () => {
    const m = mouse('bandit');
    m.x = 30;
    m.facing = -1;
    for (const [, run] of MOTIONS) run(m).progress(0.5, false);
    m.restore();
    expect(m.x).toBeCloseTo(30, 5);
    expect(m.rig.scale.x).toBe(-1);
    expect(m.rig.scale.y).toBe(1);
    expect(m.rig.pivot.y).toBe(0);
    expect(m.rig.y).toBe(0);
    expect(m.rig.rotation).toBe(0);
    expect(m.rig.alpha).toBe(1);
    expect((m.rig.filters as readonly unknown[] | null)?.length ?? 0).toBe(0);
    expect(m.body.scale.y).toBe(1);
    expect(m.faceName).toBe('neutral');
    expect(m.lookX).toBe(0);
    expect(m.earR.rotation).toBe(0);
    expect(m.head.rotation).toBe(0);
    expect(m.fx.children.length).toBe(0);
    expect(m.furSprites[0]?.tint).toBe(BANDIT_FUR_TINT);
  });

  it('fallInPit spins around the body centre, not the feet', () => {
    const m = mouse();
    const tl = m.fallInPit();
    tl.progress(0.2, false);
    expect(m.rig.pivot.y).toBeLessThan(-10);
    expect(m.rig.y).toBe(m.rig.pivot.y);
    m.restore();
    expect(m.rig.pivot.y).toBe(0);
    expect(m.rig.y).toBe(0);
  });

  it('restore() keeps motions queued later in a parent timeline', () => {
    const m = mouse();
    const master = gsap.timeline({ paused: true });
    master.add(m.sweat(), 5);
    m.restore();
    expect(m.fx.children.length).toBe(1);
    master.kill();
  });
});
