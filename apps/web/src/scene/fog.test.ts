import { describe, expect, it } from 'vitest';
import { FOG_PARTS, softDiscLayers } from '../art/parts/fog';
import { HEX_DIGITS } from '../art/parts/traps';
import {
  FOG,
  REVEAL_CONTENT_AT,
  REVEAL_DURATION,
  SCRAMBLE_FRAMES,
  SEAL_CELL,
  SEAL_CELL_DURATION,
  discScale,
  driftPlan,
  hash3,
  scrambleDigit,
  scrambleFrame,
  scrambleParts,
  wipeRadius,
} from './fog';

const ORIGINALS = ['fog.hex.7', 'fog.hex.f', 'fog.hex.3', 'fog.hex.a', 'fog.hex.c', 'fog.hex.1'];

describe('reveal timing', () => {
  it('uses the padlock, wipe and scramble timings', () => {
    expect(FOG.padlockPop).toBe(0.15);
    expect(FOG.wipe).toBe(0.35);
    expect(FOG.scramble).toBe(0.25);
    expect(FOG.scrambleStep).toBe(0.04);
    expect(FOG.crossfade).toBe(0.2);
    expect(REVEAL_DURATION).toBe(FOG.wipe);
    expect(REVEAL_CONTENT_AT).toBeLessThan(REVEAL_DURATION);
  });
});

describe('scramble', () => {
  it('shows the cell digits at frame 0 and a new frame every 40 ms for 250 ms', () => {
    expect(SCRAMBLE_FRAMES).toBe(6);
    expect(scrambleFrame(0)).toBe(0);
    expect(scrambleFrame(-1)).toBe(0);
    expect(scrambleFrame(0.039)).toBe(0);
    expect(scrambleFrame(0.04)).toBe(1);
    expect(scrambleFrame(0.08)).toBe(2);
    expect(scrambleFrame(0.12)).toBe(3);
    expect(scrambleFrame(0.24)).toBe(6);
    expect(scrambleFrame(0.25)).toBe(6);
    expect(scrambleFrame(10)).toBe(6);
  });

  it('frame 0 gives back the originals, untouched', () => {
    expect(scrambleParts(123, ORIGINALS, 0)).toEqual(ORIGINALS);
  });

  it('is deterministic in (seed, frame, index)', () => {
    for (let f = 1; f <= SCRAMBLE_FRAMES; f++) {
      expect(scrambleParts(99, ORIGINALS, f)).toEqual(scrambleParts(99, ORIGINALS, f));
    }
    // A different seed gives a different sequence.
    const a = Array.from({ length: SCRAMBLE_FRAMES }, (_, f) => scrambleParts(1, ORIGINALS, f + 1).join());
    const b = Array.from({ length: SCRAMBLE_FRAMES }, (_, f) => scrambleParts(2, ORIGINALS, f + 1).join());
    expect(a).not.toEqual(b);
  });

  it('changes digits from frame to frame', () => {
    for (let f = 1; f < SCRAMBLE_FRAMES; f++) {
      expect(scrambleParts(7, ORIGINALS, f)).not.toEqual(scrambleParts(7, ORIGINALS, f + 1));
    }
  });

  it('only ever shows hex digit glyphs (never a trap / safe / vault shape)', () => {
    for (let seed = 0; seed < 200; seed++) {
      for (let f = 0; f <= SCRAMBLE_FRAMES; f++) {
        for (const p of scrambleParts(seed, ORIGINALS, f)) expect(p).toMatch(/^fog\.hex\.[0-9a-f]$/);
      }
    }
  });

  it('carries no outcome information: digits are uniform and depend on (seed, frame, i) alone', () => {
    // The API has no input for the cell's content; check the distribution is flat so no digit
    // is favoured (e.g. by content kind smuggled through the seed).
    const counts = new Map<string, number>();
    const N = 16_000;
    for (let i = 0; i < N; i++) {
      const d = scrambleDigit(i * 7919, 1 + (i % SCRAMBLE_FRAMES), i % 6);
      counts.set(d, (counts.get(d) ?? 0) + 1);
    }
    expect(counts.size).toBe(16);
    for (const ch of HEX_DIGITS) {
      const c = counts.get(ch) ?? 0;
      expect(c / N).toBeGreaterThan(1 / 16 - 0.012);
      expect(c / N).toBeLessThan(1 / 16 + 0.012);
    }
    expect(scrambleDigit.length).toBe(3);
  });

  it('hash3 mixes every argument', () => {
    expect(hash3(1, 2, 3)).not.toBe(hash3(1, 2, 4));
    expect(hash3(1, 2, 3)).not.toBe(hash3(1, 3, 3));
    expect(hash3(1, 2, 3)).not.toBe(hash3(2, 2, 3));
    expect(hash3(1, 2, 3)).toBe(hash3(1, 2, 3));
  });
});

describe('wipe', () => {
  it('grows from 0 to the cell diagonal', () => {
    expect(wipeRadius(0, 150, 110)).toBe(0);
    expect(wipeRadius(1, 150, 110)).toBeCloseTo(Math.hypot(150, 110));
    expect(wipeRadius(0.5, 150, 110)).toBeCloseTo(Math.hypot(150, 110) / 2);
    expect(wipeRadius(2, 150, 110)).toBeCloseTo(Math.hypot(150, 110));
  });

  it('the solid core covers the whole cell from the feet at the end', () => {
    const w = 150;
    const h = 110;
    const feet = { x: 0, y: 50 };
    const far = Math.max(...[-1, 1].flatMap((sx) => [-1, 1].map((sy) => Math.hypot(sx * w * 0.5 - feet.x, sy * h * 0.5 - feet.y))));
    const core = discScale(wipeRadius(1, w, h)) * FOG_PARTS.disc.core;
    expect(core).toBeGreaterThanOrEqual(far);
  });

  it('disc layers ramp from a soft rim to a solid core', () => {
    const layers = softDiscLayers(FOG_PARTS.disc.r, FOG_PARTS.disc.core, 8);
    expect(layers[0]!.r).toBe(FOG_PARTS.disc.r);
    expect(layers.at(-1)!.r).toBe(FOG_PARTS.disc.core);
    expect(layers.at(-1)!.alpha).toBe(1);
    for (let i = 1; i < layers.length; i++) expect(layers[i]!.r).toBeLessThan(layers[i - 1]!.r);
  });
});

describe('drift', () => {
  it('stays within ±6 px on 4–6 s loops with a seeded phase', () => {
    for (let seed = 0; seed < 300; seed++) {
      for (let i = 0; i < 3; i++) {
        const d = driftPlan(seed, i);
        expect(Math.hypot(d.ax, d.ay)).toBeLessThanOrEqual(FOG.drift + 1e-9);
        expect(Math.hypot(d.ax, d.ay)).toBeGreaterThan(FOG.drift * 0.5);
        for (const p of [d.px, d.py]) {
          expect(p).toBeGreaterThanOrEqual(FOG.driftPeriod[0]);
          expect(p).toBeLessThanOrEqual(FOG.driftPeriod[1]);
        }
        for (const ph of [d.phx, d.phy]) {
          expect(ph).toBeGreaterThanOrEqual(0);
          expect(ph).toBeLessThan(1);
        }
      }
    }
    expect(driftPlan(5, 1)).toEqual(driftPlan(5, 1));
    expect(driftPlan(5, 1)).not.toEqual(driftPlan(5, 2));
  });
});

describe('seal cell', () => {
  it('pops the padlock in 120 ms', () => {
    expect(SEAL_CELL.padlock).toBe(0.12);
    expect(SEAL_CELL_DURATION).toBeGreaterThanOrEqual(SEAL_CELL.padlockAt + SEAL_CELL.padlock);
  });
});
