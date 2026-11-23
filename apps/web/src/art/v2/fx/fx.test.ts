import { afterEach, describe, expect, it } from 'vitest';
import { Container, Ticker } from 'pixi.js';
import type { ArtKit } from '@/art/ArtKit';
import { BURST_FOR, FX_ONE_SHOTS, type HazardElement, type Timeline } from '@/art/v2/contracts';
import type { GalleryCtx } from '@/dev/gallery/types';
import { setParticleBudget } from '@/scene/particles';
import { ElementBurst, RevengeStamp, ScoutMarker, SniffPuff, packDParts } from './index';
import { BURST_PLAN, REDUCED_PARTICLES, SCOUT_MARKER_PART, SNIFF_TAG_PART } from './plan';
import { SNIFF_REDUCED_SETTLE_AT, SNIFF_SETTLE_AT } from './SniffPuff';
import { STAMP_CONTACT_AT } from './RevengeStamp';
import { STAMP_SPATTER } from './geo';
import { packD } from './gallery';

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

const live: Container[] = [];
function keep<T extends Container>(c: T): T {
  live.push(c);
  return c;
}
afterEach(() => {
  for (const c of live.splice(0)) c.destroy({ children: true });
  setParticleBudget(1);
});

const ELEMENTS: HazardElement[] = ['ember', 'frost', 'iron'];
const STEPS = 40;

/** Seek a timeline through its whole length, calling `look` at each step. */
function sweep(tl: Timeline, look: (t: number) => void): void {
  tl.pause();
  for (let i = 0; i <= STEPS; i++) {
    const t = (tl.duration() * i) / STEPS;
    tl.seek(t, false);
    look(t);
  }
}

const shown = (c: Container) => c.visible && c.alpha > 0;
const partOf = (c: Container) => (c as unknown as StubPart).part;

describe('pack D views', () => {
  it('only ask the kit for baked parts', () => {
    keep(new ElementBurst(kit, 'ember')).play().progress(1);
    keep(new ElementBurst(kit, 'frost')).play().progress(1);
    keep(new ElementBurst(kit, 'iron')).play().progress(1);
    keep(new SniffPuff(kit)).play('no').progress(1);
    keep(new ScoutMarker(kit)).play('blocked').progress(1);
    keep(new RevengeStamp(kit)).play().progress(1);
    const baked = new Set(packDParts.map((p) => p.key));
    for (const k of requested) expect(baked.has(k), k).toBe(true);
  });

  it('carry their contract fx names and start hidden', () => {
    const views = [
      ...ELEMENTS.map((e) => keep(new ElementBurst(kit, e))),
      keep(new SniffPuff(kit)),
      keep(new ScoutMarker(kit)),
      keep(new RevengeStamp(kit)),
    ];
    for (const v of views) {
      expect(v.visible).toBe(false);
      expect(FX_ONE_SHOTS).toContain(v.fx);
    }
    ELEMENTS.forEach((e, i) => expect(views[i]!.fx).toBe(BURST_FOR[e]));
  });
});

describe('ElementBurst', () => {
  for (const element of ELEMENTS) {
    describe(element, () => {
      it('shows while playing and hides itself when the burst dies away', () => {
        const b = keep(new ElementBurst(kit, element));
        const tl = b.play();
        expect(b.particleSprites).toHaveLength(BURST_PLAN[element].count);
        tl.pause().seek(0.1, false);
        expect(b.visible).toBe(true);
        expect(shown(b.accent)).toBe(true);
        tl.progress(1, false);
        expect(b.visible).toBe(false);
        for (const s of b.particleSprites) expect(s.visible).toBe(false);
      });

      it('reduced motion: at most 3 particles, no travel, no pop', () => {
        const b = keep(new ElementBurst(kit, element));
        const tl = b.play({ reducedMotion: true });
        expect(b.particleSprites.length).toBeLessThanOrEqual(REDUCED_PARTICLES);
        const start = new Map<Container, [number, number]>();
        sweep(tl, () => {
          expect(b.accent.scale.x).toBe(1);
          expect(b.accent.scale.y).toBe(1);
          expect(b.accent.rotation).toBe(0);
          for (const s of b.particleSprites) {
            if (!s.visible) continue;
            const at = start.get(s) ?? [s.x, s.y];
            start.set(s, at);
            expect([s.x, s.y]).toEqual(at);
            expect(s.rotation).toBe(0);
          }
        });
      });

      it('halves its particles in low power', () => {
        setParticleBudget(0.5);
        const b = keep(new ElementBurst(kit, element));
        b.play();
        expect(b.particleSprites).toHaveLength(Math.round(BURST_PLAN[element].count / 2));
      });

      it('reset and stop leave it hidden and still', () => {
        const b = keep(new ElementBurst(kit, element));
        const tl = b.play();
        tl.pause().seek(0.2, false);
        b.reset();
        expect(b.visible).toBe(false);
        expect(b.particleSprites).toHaveLength(0);
        expect(tl.isActive()).toBe(false);
        const tl2 = b.play();
        b.stop();
        expect(tl2.isActive()).toBe(false);
      });
    });
  }
});

describe('SniffPuff', () => {
  it('never shows the other answer: the tag part is fixed for the whole play', () => {
    for (const result of ['yes', 'no'] as const) {
      for (const reducedMotion of [false, true]) {
        const p = keep(new SniffPuff(kit));
        const tl = p.play(result, { reducedMotion });
        expect(p.result).toBe(result);
        sweep(tl, () => expect(partOf(p.tag)).toBe(SNIFF_TAG_PART[result]));
      }
    }
  });

  it('the puff looks the same for yes and no until the tag shows', () => {
    const yes = keep(new SniffPuff(kit));
    const no = keep(new SniffPuff(kit));
    const a = yes.play('yes');
    const b = no.play('no');
    a.pause();
    b.pause();
    for (let t = 0; t < SNIFF_SETTLE_AT; t += 0.04) {
      a.seek(t, false);
      b.seek(t, false);
      expect(shown(yes.tag)).toBe(false);
      expect(shown(no.tag)).toBe(false);
      [...yes.puffs, ...yes.whiffs].forEach((s, i) => {
        const o = [...no.puffs, ...no.whiffs][i]!;
        expect([s.visible, s.alpha, s.x, s.y, s.scale.x]).toEqual([o.visible, o.alpha, o.x, o.y, o.scale.x]);
      });
    }
  });

  it('settles into the tag alone', () => {
    const p = keep(new SniffPuff(kit));
    p.play('no').progress(1, false);
    expect(p.visible).toBe(true);
    expect(shown(p.tag)).toBe(true);
    expect([p.tag.scale.x, p.tag.scale.y, p.tag.rotation]).toEqual([1, 1, 0]);
    for (const s of [...p.puffs, ...p.whiffs]) expect(shown(s)).toBe(false);
  });

  it('reduced motion: a cross-fade, at most 3 puffs, no scale or swing', () => {
    const p = keep(new SniffPuff(kit));
    const tl = p.play('yes', { reducedMotion: true });
    sweep(tl, (t) => {
      expect(p.puffs.filter((s) => s.visible).length).toBeLessThanOrEqual(REDUCED_PARTICLES);
      for (const s of p.whiffs) expect(s.visible).toBe(false);
      expect([p.tag.scale.x, p.tag.rotation]).toEqual([1, 0]);
      if (t < SNIFF_REDUCED_SETTLE_AT) expect(shown(p.tag)).toBe(false);
    });
    expect(shown(p.tag)).toBe(true);
  });

  it('show() and reset()', () => {
    const p = keep(new SniffPuff(kit));
    p.show('yes');
    expect(p.visible && shown(p.tag)).toBe(true);
    expect(partOf(p.tag)).toBe(SNIFF_TAG_PART.yes);
    p.reset();
    expect(p.visible).toBe(false);
    expect(p.result).toBeNull();
  });
});

describe('ScoutMarker', () => {
  it('exposes its mark from the moment it plays, and pins the right part', () => {
    for (const mark of ['blocked', 'clear'] as const) {
      for (const reducedMotion of [false, true]) {
        const m = keep(new ScoutMarker(kit));
        expect(m.mark).toBeNull();
        const tl = m.play(mark, { reducedMotion });
        expect(m.mark).toBe(mark);
        sweep(tl, () => expect(partOf(m.sign)).toBe(SCOUT_MARKER_PART[mark]));
        expect(m.visible && shown(m.sign)).toBe(true);
        expect([m.sign.scale.x, m.sign.scale.y, m.sign.rotation]).toEqual([1, 1, 0]);
        if (reducedMotion) for (const d of m.dust) expect(d.visible).toBe(false);
        m.reset();
        expect(m.mark).toBeNull();
        expect(m.visible).toBe(false);
      }
    }
  });

  it('reduced motion is a plain fade', () => {
    const m = keep(new ScoutMarker(kit));
    sweep(m.play('blocked', { reducedMotion: true }), () => {
      expect([m.sign.scale.x, m.sign.scale.y, m.sign.rotation]).toEqual([1, 1, 0]);
    });
  });

  it('show(null) hides it', () => {
    const m = keep(new ScoutMarker(kit));
    m.show('clear');
    expect(m.mark).toBe('clear');
    m.show(null);
    expect(m.mark).toBeNull();
    expect(m.visible).toBe(false);
  });
});

describe('RevengeStamp', () => {
  it('thumps, leaves the impression and spatter, and the tool lifts away', () => {
    const s = keep(new RevengeStamp(kit));
    const tl = s.play();
    tl.pause().seek(STAMP_CONTACT_AT - 0.02, false);
    expect(s.stamped).toBe(false);
    expect(shown(s.tool)).toBe(true);
    tl.seek(STAMP_CONTACT_AT + 0.03, false);
    expect(s.stamped).toBe(true);
    expect(s.tool.scale.y).toBeLessThan(1);
    tl.progress(1, false);
    expect(s.stamped).toBe(true);
    expect(s.tool.visible).toBe(false);
    expect(s.splats.filter(shown)).toHaveLength(STAMP_SPATTER.length);
    expect([s.ink.scale.x, s.ink.alpha]).toEqual([1, 1]);
  });

  it('reduced motion: no tool, at most 3 drops, nothing moves', () => {
    const s = keep(new RevengeStamp(kit));
    const tl = s.play({ reducedMotion: true });
    sweep(tl, () => {
      expect(s.tool.visible).toBe(false);
      expect(s.splats.filter((p) => p.visible).length).toBeLessThanOrEqual(REDUCED_PARTICLES);
      expect(s.ink.scale.x).toBe(1);
      s.splats.forEach((p, i) => expect([p.x, p.y]).toEqual([STAMP_SPATTER[i]![0], STAMP_SPATTER[i]![1]]));
    });
    expect(s.stamped).toBe(true);
  });

  it('reset hides it, show() stamps instantly', () => {
    const s = keep(new RevengeStamp(kit));
    s.show();
    expect(s.stamped).toBe(true);
    s.reset();
    expect(s.visible).toBe(false);
    expect(s.stamped).toBe(false);
  });
});

describe('pack D gallery', () => {
  it('lists the FX v2 entries', () => {
    expect(packD.id).toBe('D');
    expect(packD.silhouetteUnits).toEqual([]);
    expect(packD.domEntries).toEqual([]);
    expect(packD.entries.map((e) => e.id)).toEqual([
      'fx2-burst-ember',
      'fx2-burst-frost',
      'fx2-burst-iron',
      'fx2-sniff-yes',
      'fx2-sniff-no',
      'fx2-scout-blocked',
      'fx2-scout-clear',
      'fx2-scout-row',
      'fx2-revenge-stamp',
    ]);
    for (const e of packD.entries) expect(e.section).toBe('FX v2');
  });

  it('every card builds, has Play and Reset, and runs every action in both motion modes', () => {
    const settings = { reducedMotion: false };
    const ctx: GalleryCtx = { kit, ticker: new Ticker(), settings };
    for (const e of packD.entries) {
      const item = e.create(ctx);
      const labels = (item.actions ?? []).map((a) => a.label);
      expect(labels, e.id).toContain('Play');
      expect(labels, e.id).toContain('Reset');
      for (const reduced of [false, true]) {
        settings.reducedMotion = reduced;
        for (const a of item.actions ?? []) a.run();
      }
      item.destroy?.();
      item.view.destroy({ children: true });
    }
  });
});
