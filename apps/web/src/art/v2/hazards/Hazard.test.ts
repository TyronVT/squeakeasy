import { afterEach, describe, expect, it } from 'vitest';
import { Container } from 'pixi.js';
import gsap from 'gsap';
import type { ArtKit } from '@/art/ArtKit';
import { trapsParts } from '@/art/parts/traps';
import { ELEMENT_HAZARD_KINDS, HAZARD_KINDS, type HazardView } from '@/art/v2/contracts';
import { ElementHazard, HAZARD_DECAL, SpikeHazard, createHazard } from './Hazard';
import { packAParts } from './parts';
import { validHazardStates } from './geo';
import { hazardEntries } from './gallery';

/** Stand-in for ArtKit: sprites are plain containers carrying their part key. */
class StubPart extends Container {
  part = '';
}
const requested = new Set<string>();
const kit = {
  sprite: (key: string) => {
    requested.add(key);
    return Object.assign(new StubPart(), { part: key, label: key });
  },
} as unknown as ArtKit;

const live: HazardView[] = [];
function hazard<K extends (typeof HAZARD_KINDS)[number]>(kind: K): HazardView {
  const h = createHazard(kit, kind);
  live.push(h);
  return h;
}

afterEach(() => {
  for (const h of live.splice(0)) h.destroy({ children: true });
});

/** Every display property a pose sets, depth-first, so two views can be compared. */
function snapshot(c: Container): unknown[] {
  const out: unknown[] = [];
  const walk = (n: Container, path: string) => {
    const r = (v: number) => Math.round(v * 1000) / 1000;
    out.push([path, n.visible, r(n.alpha), r(n.x), r(n.y), r(n.rotation), r(n.scale.x), r(n.scale.y)]);
    n.children.forEach((ch, i) => walk(ch, `${path}/${i}:${ch.label}`));
  };
  walk(c, c.label);
  return out;
}

function element(kind: (typeof ELEMENT_HAZARD_KINDS)[number]): ElementHazard {
  return hazard(kind) as ElementHazard;
}

describe('createHazard', () => {
  it('returns one interface for every kind, armed by default', () => {
    for (const kind of HAZARD_KINDS) {
      const h = hazard(kind);
      expect(h.kind).toBe(kind);
      expect(h.state).toBe('armed');
      expect(h).toBeInstanceOf(kind === 'spike' ? SpikeHazard : ElementHazard);
    }
  });

  it('only asks the kit for parts that are baked', () => {
    for (const kind of HAZARD_KINDS) {
      const h = hazard(kind);
      h.trigger({ reducedMotion: true }).progress(1, false);
    }
    const baked = new Set([...packAParts, ...trapsParts].map((p) => p.key));
    for (const key of requested) expect(baked.has(key), key).toBe(true);
    for (const key of Object.values(HAZARD_DECAL)) expect(baked.has(key), key).toBe(true);
  });
});

describe('element hazards', () => {
  for (const kind of ELEMENT_HAZARD_KINDS) {
    describe(kind, () => {
      it('setState shows the right layers for every state', () => {
        const h = element(kind);
        for (const state of validHazardStates(kind)) {
          h.setState(state);
          expect(h.state).toBe(state);
          expect(h.sealed.visible).toBe(state === 'sealed');
          expect(h.decal.visible).toBe(state === 'triggered');
          // Sealed: nothing of the hazard is visible besides the fog.
          for (const ch of h.children) if (ch !== h.sealed) expect(ch.visible && state === 'sealed').toBe(false);
        }
      });

      for (const reduced of [false, true]) {
        for (const move of ['trigger', 'counter'] as const) {
          const end = move === 'trigger' ? 'triggered' : 'countered';
          it(`${move}() ends in exactly the ${end} pose (reduced=${reduced})`, () => {
            const h = element(kind);
            const tl = h[move]({ reducedMotion: reduced });
            expect(h.state).toBe(end);
            expect(h.playing).toBe(true);
            const d = tl.duration();
            expect(Number.isFinite(d)).toBe(true);
            expect(d).toBeGreaterThan(0);
            expect(d).toBeLessThan(reduced ? 0.3 : 2.5);
            tl.progress(0.5, false);
            tl.progress(1, false);
            expect(h.playing).toBe(false);
            expect(h.decal.visible).toBe(end === 'triggered');

            const ref = element(kind);
            ref.setState(end);
            expect(snapshot(h)).toEqual(snapshot(ref));
          });
        }
      }

      it('reduced motion only cross-fades: the live body never moves', () => {
        const h = element(kind);
        const body = h.children[1] as Container;
        const before = snapshot(body);
        const tl = h.counter({ reducedMotion: true });
        tl.progress(0.5, false);
        // The ghost (end pose) is the only extra child while fading.
        expect(h.children.length).toBe(4);
        const fade = body.alpha;
        expect(fade).toBeGreaterThan(0);
        expect(fade).toBeLessThan(1);
        body.alpha = 1;
        expect(snapshot(body)).toEqual(before);
        body.alpha = fade;
        tl.progress(1, false);
        expect(h.children.length).toBe(3);
      });

      it('re-arms before playing and reset() clears the decal', () => {
        const h = element(kind);
        h.counter().progress(1, false);
        expect(h.state).toBe('countered');
        h.trigger().progress(1, false);
        expect(h.state).toBe('triggered');
        expect(h.decal.visible).toBe(true);
        h.reset();
        expect(h.state).toBe('armed');
        expect(h.decal.visible).toBe(false);
        const ref = element(kind);
        expect(snapshot(h)).toEqual(snapshot(ref));
      });

      it('stop() mid-motion snaps to the end pose and kills the timeline', () => {
        const h = element(kind);
        // As P4 will: nested in a master replay timeline.
        const master = gsap.timeline({ paused: true });
        const tl = h.trigger();
        master.add(tl, 0);
        master.progress(0.3, false);
        h.stop();
        expect(h.playing).toBe(false);
        expect(h.state).toBe('triggered');
        const ref = element(kind);
        ref.setState('triggered');
        expect(snapshot(h)).toEqual(snapshot(ref));
        // The killed timeline left its parent: playing on drives nothing.
        master.progress(0.8, false);
        expect(snapshot(h)).toEqual(snapshot(ref));
        master.kill();
      });

      it('a sealed hazard triggered from the fog re-arms first', () => {
        const h = element(kind);
        h.setState('sealed');
        h.trigger().progress(1, false);
        expect(h.sealed.visible).toBe(false);
        expect(h.state).toBe('triggered');
      });
    });
  }

  it('the countered looks differ from armed for every element hazard', () => {
    for (const kind of ELEMENT_HAZARD_KINDS) {
      const a = element(kind);
      const c = element(kind);
      c.setState('countered');
      expect(snapshot(c)).not.toEqual(snapshot(a));
    }
  });
});

describe('spike adapter', () => {
  it('cannot be countered: empty timeline, state untouched', () => {
    const h = hazard('spike');
    const tl = h.counter({ reducedMotion: false });
    expect(tl.duration()).toBe(0);
    expect(h.state).toBe('armed');
    h.setState('triggered');
    h.counter();
    expect(h.state).toBe('triggered');
    h.setState('countered');
    expect(h.state).toBe('triggered');
  });

  it('triggers into the scorched triggered pose and resets', () => {
    for (const reduced of [false, true]) {
      const h = hazard('spike') as SpikeHazard;
      h.setState('triggered');
      h.trigger({ reducedMotion: reduced }).progress(1, false);
      expect(h.state).toBe('triggered');
      const scorch = h.trap.children[0]!;
      expect(scorch.visible).toBe(true);
      h.reset();
      expect(h.state).toBe('armed');
      expect(scorch.visible).toBe(false);
      h.setState('sealed');
      expect(h.trap.sealed.visible).toBe(true);
      expect(scorch.visible).toBe(false);
    }
  });
});

describe('gallery entries', () => {
  it('has one card per kind and valid state, plus a live card each', () => {
    const ids = hazardEntries.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    const expected = HAZARD_KINDS.flatMap((k) => [...validHazardStates(k).map((s) => `hz-${k}-${s}`), `hz-${k}-live`]);
    expect(ids).toEqual(expected);
    for (const e of hazardEntries) {
      expect(e.section).toBe('Hazards v2');
      expect([e.width, e.height]).toEqual([190, 160]);
    }
  });
});
