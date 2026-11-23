import { afterEach, describe, expect, it } from 'vitest';
import gsap from 'gsap';
import { GUARD_ELEMENT, GUARD_KINDS, GUARD_STATES, type GuardKind, type GuardState, type Timeline } from '@/art/v2/contracts';
import { GUARD_LOOK, GUARD_POSE, GuardMouse, createGuard, type GuardPose } from './Guard';
import { GUARD_GEO } from './parts';
import { StubPart, stubKit } from './testRaster';

const kit = stubKit();
const live: GuardMouse[] = [];

function guard(kind: GuardKind = 'guardEmber', reduced = false): GuardMouse {
  const g = createGuard(kit, kind) as GuardMouse;
  g.reducedMotion = reduced;
  live.push(g);
  return g;
}

afterEach(() => {
  for (const g of live.splice(0)) g.destroy({ children: true });
});

function expectPose(g: GuardMouse, state: GuardState): void {
  const want = GUARD_POSE[state];
  for (const k of Object.keys(want) as (keyof GuardPose)[]) expect(g.pose[k], `${state}.${k}`).toBeCloseTo(want[k], 6);
}

function expectLook(g: GuardMouse, state: GuardState): void {
  const look = GUARD_LOOK[state];
  expect((g.face as unknown as StubPart).part).toBe(`mouse.face.${look.face}`);
  expect(g.brow.visible).toBe(look.brow);
  expect(g.exclaim.visible).toBe(look.exclaim);
  expect(g.glow.alpha).toBe(look.glow ? 1 : 0);
  expect(g.crest.alpha).toBe(look.crestLit ? 1 : 0);
  expect(g.crestOut.alpha).toBe(look.crestLit ? 0 : 1);
  expect(g.flash.visible).toBe(false);
  for (const w of g.wisps) expect(w.visible).toBe(false);
}

type Motion = [label: string, end: GuardState, run: (g: GuardMouse, reduced: boolean) => Timeline];
const MOTIONS: Motion[] = [
  ['alert', 'alert', (g, r) => g.alert({ reducedMotion: r })],
  ['strike(+1)', 'strike', (g, r) => g.strike(1, { reducedMotion: r })],
  ['strike(-1)', 'strike', (g, r) => g.strike(-1, { reducedMotion: r })],
  ['beaten', 'beaten', (g, r) => g.beaten({ reducedMotion: r })],
];

describe('createGuard', () => {
  it('builds every kind with its element, idle and facing +x', () => {
    for (const kind of GUARD_KINDS) {
      const g = guard(kind);
      expect(g).toBeInstanceOf(GuardMouse);
      expect(g.kind).toBe(kind);
      expect(g.element).toBe(GUARD_ELEMENT[kind]);
      expect(g.state).toBe('idle');
      expect(g.facing).toBe(1);
      expectLook(g, 'idle');
    }
  });

  it('builds its own element parts', () => {
    const keys = new Set<string>();
    const g = guard('guardFrost');
    const walk = (c: { children: readonly unknown[] }) => {
      for (const ch of c.children) {
        if (ch instanceof StubPart) keys.add(ch.part);
        walk(ch as { children: readonly unknown[] });
      }
    };
    walk(g);
    for (const k of ['guard.helm.frost', 'guard.crest.frost', 'guard.weapon.frost', 'guard.vest.frost', 'guard.flash.frost']) {
      expect(keys).toContain(k);
    }
    expect([...keys].some((k) => k.includes('ember') || k.includes('iron'))).toBe(false);
  });
});

describe('GuardMouse.setState', () => {
  for (const state of GUARD_STATES) {
    it(`snaps to the ${state} pose and look`, () => {
      const g = guard('guardIron', true);
      g.setState(state);
      expect(g.state).toBe(state);
      expectPose(g, state);
      expectLook(g, state);
    });
  }

  it('reset() returns to idle from beaten', () => {
    const g = guard();
    g.setState('beaten');
    g.reset();
    expect(g.state).toBe('idle');
    expectPose(g, 'idle');
    expectLook(g, 'idle');
  });

  it('beaten sits the guard down behind its feet and drops the weapon low', () => {
    const g = guard('guardIron', true);
    g.setState('beaten');
    expect(g.body.y).toBeGreaterThan(0);
    expect(g.rig.x).toBeLessThan(0);
    expect(g.arm.y).toBeGreaterThan(GUARD_GEO.grip.y);
  });
});

describe('GuardMouse motions', () => {
  for (const reduced of [false, true]) {
    for (const [name, end, run] of MOTIONS) {
      it(`${name} is finite and ends in the ${end} pose and look (reduced=${reduced})`, () => {
        for (const kind of GUARD_KINDS) {
          const g = guard(kind);
          const tl = run(g, reduced);
          expect(g.state).toBe(end);
          const d = tl.duration();
          expect(Number.isFinite(d)).toBe(true);
          expect(d).toBeGreaterThan(0.2);
          expect(d).toBeLessThan(1.5);
          tl.progress(1);
          expectPose(g, end);
          expectLook(g, end);
        }
      });
    }
  }

  it('strike turns toward dir and puts the flash in front', () => {
    for (const dir of [1, -1] as const) {
      const g = guard('guardEmber');
      const tl = g.strike(dir);
      tl.progress(0.5);
      expect(g.facing).toBe(dir);
      expect(g.rig.scale.x).toBe(dir);
      expect(g.fx.scale.x).toBe(1);
      expect(g.flash.visible).toBe(true);
      expect(g.flash.x * dir).toBeGreaterThan(30);
      expect(g.flash.y).toBeLessThan(0);
    }
  });

  it('beaten wisps rise out of the helmet', () => {
    const g = guard('guardFrost');
    const tl = g.beaten();
    tl.progress(0.47);
    const w = g.wisps[0]!;
    expect(w.visible).toBe(true);
    const y0 = w.y;
    expect(y0).toBeLessThan(-60);
    tl.progress(0.75);
    expect(w.y).toBeLessThan(y0);
  });

  it('uses the guard-level reducedMotion when opts are omitted', () => {
    const g = guard('guardIron', true);
    const tl = g.strike(1);
    tl.progress(0.05);
    expectPose(g, 'strike');
  });
});

describe('reduced motion: no travel, no scale pops, at most 3 particles', () => {
  const samples = [0.02, 0.1, 0.2, 0.35, 0.5, 0.7, 0.9, 1];

  for (const [name, end, run] of MOTIONS) {
    it(`${name} snaps the pose instead of tweening it`, () => {
      const g = guard('guardFrost');
      const tl = run(g, true);
      for (const p of samples) {
        tl.progress(p);
        expectPose(g, end);
      }
    });
  }

  it('strike flash cross-fades at full size', () => {
    const g = guard('guardEmber');
    const tl = g.strike(1, { reducedMotion: true });
    for (const p of samples) {
      tl.progress(p);
      expect(g.flash.scale.x).toBe(1);
      expect(g.flash.scale.y).toBe(1);
    }
  });

  it('alert "!" fades in at full size', () => {
    const g = guard('guardEmber');
    const tl = g.alert({ reducedMotion: true });
    tl.progress(0.1);
    expect(g.exclaim.scale.x).toBe(1);
  });

  it('beaten wisps fade in place and the crest does not shrink', () => {
    const g = guard('guardIron');
    const tl = g.beaten({ reducedMotion: true });
    expect(g.wisps.length).toBeLessThanOrEqual(3);
    const ys = g.wisps.map(() => new Set<number>());
    for (const p of samples) {
      tl.progress(p);
      g.wisps.forEach((w, i) => w.visible && ys[i]!.add(Math.round(w.y * 1000)));
      expect(g.crest.scale.y).toBe(1);
    }
    for (const s of ys) expect(s.size).toBeLessThanOrEqual(1);
  });

  it('the reducedMotion flag zeroes breathe and patrol', () => {
    const g = guard('guardEmber', false);
    g.reducedMotion = true;
    expect(g.head.y).toBe(GUARD_GEO.neckY);
    expect(g.body.x).toBe(0);
    expect(g.footL.y).toBeCloseTo(0, 9);
    expect(g.footR.y).toBeCloseTo(0, 9);
  });
});

describe('facing', () => {
  it('mirrors the rig only and keeps the "!" behind the head', () => {
    const g = guard('guardFrost', true);
    g.setState('alert');
    expect(g.exclaim.x).toBeLessThan(0);
    g.facing = -1;
    expect(g.rig.scale.x).toBe(-1);
    expect(g.scale.x).toBe(1);
    expect(g.fx.scale.x).toBe(1);
    expect(g.exclaim.x).toBeGreaterThan(0);
  });

  it('knockback follows facing', () => {
    const g = guard('guardIron', true);
    g.setState('beaten');
    const x = g.rig.x;
    g.facing = -1;
    expect(g.rig.x).toBe(-x);
  });
});

describe('stop and destroy', () => {
  it('stop() kills the running motion and hides one-shot fx', () => {
    const g = guard();
    const tl = g.strike(1);
    tl.progress(0.55);
    expect(g.flash.visible).toBe(true);
    g.stop();
    expect(g.flash.visible).toBe(false);
    expect(gsap.getTweensOf(g.pose).length).toBe(0);
    expect(gsap.getTweensOf(g.flash).length).toBe(0);
  });

  it('destroy() leaves no tweens on the rig', () => {
    const g = guard();
    g.beaten();
    const { pose, crest, wisps } = g;
    live.splice(live.indexOf(g), 1);
    g.destroy({ children: true });
    expect(gsap.getTweensOf([pose, ...wisps]).length).toBe(0);
    expect(crest.destroyed).toBe(true);
  });
});
