import { describe, expect, it } from 'vitest';
import { CALM, GROUP, HAULER, MINERS, STEP, faceX, splashLayout } from './layout';
import { HIT } from './swing';

const SIZES: [number, number][] = [
  [1440, 900],
  [1280, 800],
  [2560, 1440],
  [1024, 768],
  [844, 390],
  [390, 844],
  [360, 780],
  [768, 1024],
];

describe('staircase', () => {
  it('puts each rock face exactly where its miner strikes', () => {
    MINERS.forEach((m, i) => expect(faceX(i)).toBeCloseTo(m.x - HIT.x));
  });

  it('leaves each miner standing on its own ledge, inside the lip', () => {
    for (let i = 1; i < MINERS.length; i++) {
      const m = MINERS[i]!;
      expect(m.y).toBe(-i * STEP.y);
      expect(m.x).toBeGreaterThan(faceX(i));
      expect(m.x + 10).toBeLessThan(faceX(i - 1));
    }
  });
});

describe('splashLayout', () => {
  it.each(SIZES)('keeps the miners and hauler on screen at %ix%i', (w, h) => {
    const L = splashLayout(w, h);
    expect(L.k).toBeGreaterThan(0.35);
    for (const m of MINERS) {
      const x = L.ox + m.x * L.k;
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(w);
    }
    const hx = L.ox + (HAULER.x + 26) * L.k;
    expect(hx).toBeLessThanOrEqual(w);
    // Feet above the bottom edge, heads below the top edge.
    expect(L.oy).toBeLessThan(h);
    expect(L.oy + GROUP.top * L.k).toBeGreaterThan(0);
  });

  it.each(SIZES.filter(([w, h]) => w / h >= 0.9))('keeps the right HUD share and the calm bands clear at %ix%i', (w, h) => {
    const L = splashLayout(w, h);
    expect(L.portrait).toBe(false);
    expect(L.hero.x + L.hero.w).toBeLessThanOrEqual(w * (1 - CALM.rightShare) + 1);
    expect(L.hero.y).toBeGreaterThanOrEqual(Math.min(CALM.top, h * 0.14));
    expect(h - L.oy).toBeGreaterThanOrEqual(Math.min(CALM.bottom, h * 0.13));
  });

  it('scales with height on desktop and with width on portrait phones', () => {
    expect(splashLayout(2560, 1440).k).toBeGreaterThan(splashLayout(1280, 800).k);
    const phone = splashLayout(390, 844);
    expect(phone.portrait).toBe(true);
    expect(splashLayout(360, 844).k).toBeLessThan(phone.k);
  });

  it('reports the visible world rect', () => {
    const L = splashLayout(1440, 900);
    expect(L.ox + L.view.left * L.k).toBeCloseTo(0);
    expect(L.ox + L.view.right * L.k).toBeCloseTo(1440);
    expect(L.oy + L.view.top * L.k).toBeCloseTo(0);
    expect(L.oy + L.view.bottom * L.k).toBeCloseTo(900);
  });
});
