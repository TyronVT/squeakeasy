import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Ticker } from 'pixi.js';
import gsap from 'gsap';
import { CREW_GEAR_STATES } from '@/art/v2/contracts';
import type { GalleryCtx, GalleryItem } from '@/dev/gallery/types';
import { stubKit } from '../guards/testRaster';

// A real ColorMatrixFilter probes WebGL on construction (Mouse.hurt's flash); Node has no canvas.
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

const { CREW_ELEMENTS, packC } = await import('./gallery');

const settings = { reducedMotion: false };
const ctx: GalleryCtx = {
  kit: stubKit(),
  ticker: { add: () => undefined, remove: () => undefined } as unknown as Ticker,
  settings,
};
const open: GalleryItem[] = [];

afterEach(() => {
  for (const item of open.splice(0)) {
    item.destroy?.();
    item.view.destroy({ children: true });
  }
});

describe('packC gallery', () => {
  it('has a static entry per element and state, a live entry per element, and the scout run', () => {
    const ids = packC.entries.map((e) => e.id);
    const want = CREW_ELEMENTS.flatMap((el) => [...CREW_GEAR_STATES.map((s) => `crew-${el}-${s}`), `crew-${el}-live`]);
    expect(ids).toEqual([...want, 'scout-run']);
    expect(new Set(packC.entries.filter((e) => e.id.startsWith('crew-')).map((e) => e.section))).toEqual(new Set(['Crew gear']));
    expect(packC.entries.find((e) => e.id === 'scout-run')!.section).toBe('Scout');
    expect(packC.entries.find((e) => e.id === 'scout-run')!.width).toBeGreaterThanOrEqual(500);
    expect(packC.silhouetteUnits.map((u) => u.id)).toEqual(['crew-plain', 'crew-ember', 'crew-frost', 'crew-iron', 'scout-runner']);
    expect(packC.domEntries).toEqual([]);
    expect(packC.id).toBe('C');
  });

  for (const reduced of [false, true]) {
    it(`creates every entry and runs every action (reduced=${reduced})`, () => {
      settings.reducedMotion = reduced;
      for (const e of packC.entries) {
        const item = e.create(ctx);
        open.push(item);
        for (const a of item.actions ?? []) {
          a.run();
          gsap.ticker.tick();
        }
      }
      const live = packC.entries.find((e) => e.id === 'crew-iron-live')!;
      expect(live.create(ctx).actions?.map((a) => a.label)).toEqual(['Use', 'Hurt', 'Reset']);
      const run = packC.entries.find((e) => e.id === 'scout-run')!.create(ctx);
      open.push(run);
      expect(run.actions?.map((a) => a.label)).toEqual(['Run: clear, blocked, clear', 'Run: all clear', 'Run: all blocked', 'Reset']);
    });
  }

  it('shows a placeholder tick per fork as the scout reaches it', () => {
    settings.reducedMotion = false;
    const item = packC.entries.find((e) => e.id === 'scout-run')!.create(ctx);
    open.push(item);
    const ticks = () => item.view.children.filter((c) => c.label?.startsWith('tick-'));
    item.actions![0]!.run(); // clear, blocked, clear
    const scoutTl = gsap.getTweensOf(item.view.getChildByLabel('scout', true)!)[0]?.parent as gsap.core.Timeline | undefined;
    expect(scoutTl).toBeDefined();
    scoutTl!.pause(0);
    for (let t = 0; t <= scoutTl!.duration() + 0.02; t += 1 / 60) scoutTl!.time(Math.min(t, scoutTl!.duration()), false);
    expect(ticks().filter((t) => t.visible).map((t) => t.label)).toEqual(['tick-clear', 'tick-blocked', 'tick-clear']);
    item.actions![3]!.run(); // Reset hides them
    expect(ticks().some((t) => t.visible)).toBe(false);
  });
});
