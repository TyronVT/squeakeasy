import { afterEach, describe, expect, it } from 'vitest';
import type { Container } from 'pixi.js';
import gsap from 'gsap';
import { Mouse } from '@/art/Mouse';
import { C } from '@/art/tokens';
import { CREW_GEAR_STATES, CREW_WEAPON, type Element, type Timeline } from '@/art/v2/contracts';
import { StubPart, recordPartFull, stubKit } from '../guards/testRaster';
import { CREW_BASE_ROLE, EquippedGear, GEAR_REST, USE_POSE, USE_T, createCrewMouse, equipCrew, hurtPose, type GearPose } from './CrewGear';
import { CREW_ELEMENTS } from './gallery';
import { CREW_GEO, WEAPON_PARTS, gearKey, packCParts } from './parts';

const kit = stubKit();
const live: Mouse[] = [];

function crew(el: Element, reduced = false): { mouse: Mouse; gear: EquippedGear } {
  const c = createCrewMouse(kit, el);
  c.mouse.reducedMotion = reduced;
  live.push(c.mouse);
  return c;
}

afterEach(() => {
  for (const m of live.splice(0)) if (!m.destroyed) m.destroy({ children: true });
});

function keysUnder(c: Container): string[] {
  const out: string[] = [];
  const walk = (n: Container) => {
    for (const ch of n.children) {
      if (ch instanceof StubPart) out.push(ch.part);
      walk(ch as Container);
    }
  };
  walk(c);
  return out;
}

const MOVE: (keyof GearPose)[] = ['reach', 'lift', 'tilt', 'cap'];

function expectPose(g: EquippedGear, want: Readonly<GearPose>, keys: (keyof GearPose)[] = MOVE): void {
  for (const k of keys) expect(g.pose[k], k).toBeCloseTo(want[k], 6);
}

function finish(tl: Timeline): void {
  tl.pause(0);
  for (let t = 0; t <= tl.duration() + 1e-9; t += 1 / 60) tl.time(t, false);
  tl.time(tl.duration(), false);
}

describe('equipCrew', () => {
  it('builds crew mice on the tank rig', () => {
    expect(CREW_BASE_ROLE).toBe('tank');
    const { mouse } = crew('ember');
    expect(mouse.role).toBe('tank');
  });

  for (const el of CREW_ELEMENTS) {
    it(`swaps the headpiece for the ${el} cap and adds the ${CREW_WEAPON[el]}`, () => {
      const { mouse, gear } = crew(el);
      expect(gear.element).toBe(el);
      expect(gear.weapon).toBe(CREW_WEAPON[el]);
      expect(keysUnder(mouse.headpiece)).toEqual([gearKey.cap(el)]);
      const want = [gearKey.paw, WEAPON_PARTS[gear.weapon].weapon, WEAPON_PARTS[gear.weapon].fx].filter(Boolean);
      if (el === 'ember') want.push(gearKey.flame);
      expect(keysUnder(gear.root).sort()).toEqual([...want].sort());
      // Weapon in the front paw, under the head; nothing else on the mouse changed.
      expect(gear.root.parent).toBe(mouse.body);
      expect(mouse.body.getChildIndex(gear.root)).toBe(mouse.body.getChildIndex(mouse.head) - 1);
      expect([gear.root.x, gear.root.y]).toEqual([CREW_GEO.grip.x, CREW_GEO.grip.y]);
      expect(gear.state).toBe('idle');
      expect(gear.effect?.visible ?? false).toBe(false);
    });
  }

  it('works on any mouse with the kit it was built with (contract signature)', () => {
    const m = new Mouse(kit, 'scout');
    live.push(m);
    expect(keysUnder(m.headpiece)).toEqual(['mouse.goggles']);
    const g = equipCrew(m, 'frost');
    expect(keysUnder(m.headpiece)).toEqual([gearKey.cap('frost')]);
    expect(keysUnder(g.root)).toContain(gearKey.spear);
  });
});

describe('EquippedGear states', () => {
  for (const el of CREW_ELEMENTS) {
    for (const state of CREW_GEAR_STATES) {
      it(`${el}: setState(${state}) snaps to its pose`, () => {
        const { gear } = crew(el, true);
        gear.setState(state);
        expect(gear.state).toBe(state);
        const want = state === 'use' ? USE_POSE[gear.weapon] : state === 'hurt' ? hurtPose(gear.weapon, 1) : GEAR_REST;
        expectPose(gear, want, ['reach', 'lift', 'tilt', 'cap', 'fx']);
        expect(gear.arm.rotation).toBeCloseTo(CREW_GEO.restTilt[gear.weapon] + want.tilt, 6);
        if (gear.effect) expect(gear.effect.visible).toBe(state === 'use');
      });
    }
  }

  it('bobs the weapon in time with the breathe (follows head.y), still in reduced motion', () => {
    const { mouse, gear } = crew('iron');
    mouse.setFrozen(true); // hold the breathe loop so the test drives head.y
    mouse.head.y = CREW_GEO.neckY - 2;
    gsap.ticker.tick();
    expect(gear.arm.y).toBeCloseTo(-2 * CREW_GEO.bob, 6);
    mouse.head.y = CREW_GEO.neckY + 2;
    gsap.ticker.tick();
    expect(gear.arm.y).toBeCloseTo(2 * CREW_GEO.bob, 6);
    mouse.reducedMotion = true;
    gsap.ticker.tick();
    expect(gear.arm.y).toBeCloseTo(0, 6);
  });

  it('keeps the torch flame upright as the torch tilts', () => {
    const { gear } = crew('ember', true);
    for (const state of CREW_GEAR_STATES) {
      gear.setState(state);
      expect(gear.flame!.rotation + gear.arm.rotation).toBeCloseTo(0, 6);
    }
  });
});

describe('EquippedGear motions', () => {
  for (const el of CREW_ELEMENTS) {
    for (const reduced of [false, true]) {
      it(`${el}: use() plays the counter move and settles back to idle (reduced=${reduced})`, () => {
        const { gear } = crew(el, reduced);
        const tl = gear.use({ reducedMotion: reduced });
        expect(tl.duration()).toBeCloseTo(USE_T.end, 6);
        expect(gear.state).toBe('use');
        // At the held peak the pose is the use pose and the effect shows.
        tl.pause(0);
        tl.time(USE_T.impact + 0.1, false);
        expectPose(gear, USE_POSE[gear.weapon], el === 'plain' ? ['reach', 'tilt'] : MOVE);
        if (gear.effect) {
          expect(gear.effect.visible).toBe(true);
          expect(gear.effect.alpha).toBeGreaterThan(0.9);
        }
        finish(tl);
        expect(gear.state).toBe('idle');
        expectPose(gear, GEAR_REST, ['reach', 'lift', 'tilt', 'cap', 'fx']);
      });

      it(`${el}: hurt(dir) knocks the gear askew away from the hit and holds it (reduced=${reduced})`, () => {
        const { mouse, gear } = crew(el, reduced);
        finish(gear.hurt(1, { reducedMotion: reduced }));
        expect(gear.state).toBe('hurt');
        expectPose(gear, hurtPose(gear.weapon, 1));
        // Facing left, a hit from +x comes from behind.
        mouse.facing = -1;
        gear.setState('idle');
        finish(gear.hurt(1, { reducedMotion: reduced }));
        expectPose(gear, hurtPose(gear.weapon, -1));
      });
    }
  }

  it('hurt tips the weapon away from the hit', () => {
    expect(hurtPose('torch', 1).tilt).toBeLessThan(0);
    expect(hurtPose('torch', -1).tilt).toBeGreaterThan(0);
    expect(hurtPose('torch', 1).reach).toBeLessThan(0);
  });

  it('reduced-motion use never passes through in-between poses (snaps, no travel)', () => {
    const { gear } = crew('frost', true);
    const tl = gear.use({ reducedMotion: true });
    tl.pause(0);
    const peak = USE_POSE.iceSpear;
    for (let t = 0; t <= tl.duration(); t += 1 / 120) {
      tl.time(t, false);
      const atRest = MOVE.every((k) => Math.abs(gear.pose[k] - GEAR_REST[k]) < 1e-6);
      const atPeak = MOVE.every((k) => Math.abs(gear.pose[k] - peak[k]) < 1e-6);
      expect(atRest || atPeak, `t=${t.toFixed(3)}`).toBe(true);
      expect(gear.pose.fxScale).toBe(1);
    }
  });

  it('stop() kills running motions; destroy() removes only the gear', () => {
    const { mouse, gear } = crew('iron');
    const tl = gear.use();
    gear.stop();
    expect(tl.isActive()).toBe(false);
    gear.destroy();
    expect(gear.root.destroyed).toBe(true);
    expect(mouse.destroyed).toBe(false);
    expect(mouse.headpiece.children).toHaveLength(0);
    expect(mouse.body.children).toContain(mouse.head);
    gsap.ticker.tick(); // the bob callback is gone
    gear.destroy(); // idempotent
  });

  it('cleans up when the mouse is destroyed', () => {
    const { mouse, gear } = crew('ember');
    mouse.destroy({ children: true });
    expect(gear.root.destroyed).toBe(true);
    expect(() => gsap.ticker.tick()).not.toThrow();
  });
});

describe('pack C parts', () => {
  it('namespaces every key as gear.* or scout.* and keeps them unique', () => {
    const keys = packCParts.map((p) => p.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of keys) expect(k).toMatch(/^(gear|scout)\./);
  });

  it('never uses trap red, vault gold or cipher teal', () => {
    const banned = [C.trapRed, C.vaultGold, C.vaultLight, C.vaultDeep, C.cipher];
    for (const def of packCParts) {
      const { shapes, colors } = recordPartFull(def);
      expect(shapes.length, def.key).toBeGreaterThan(0);
      for (const b of banned) expect(colors.has(b), `${def.key} uses ${b.toString(16)}`).toBe(false);
    }
  });
});

describe('EquippedGear.use build', () => {
  it('shows nothing until the timeline plays (no immediate render of the effect)', () => {
    const { gear } = crew('frost');
    const tl = gear.use();
    tl.pause();
    expect(gear.pose.fx).toBe(0);
    expect(gear.effect!.visible).toBe(false);
  });
});
