import { afterEach, describe, expect, it } from 'vitest';
import type { Graphics } from 'pixi.js';
import type { PartDef } from '@/art/ArtKit';
import { Pen } from '@/art/pen';
import { C } from '@/art/tokens';
import { BURST_FOR, scoutResultFromMask, type HazardElement } from '@/art/v2/contracts';
import { setParticleBudget } from '@/scene/particles';
import { FX_GEO, REVENGE_WORD, brokenLoop, centredRoundRect, stampLetterStrokes, stampWordStrokes, stampWordWidth } from './geo';
import { packDParts } from './parts';
import {
  BURST_PLAN,
  REDUCED_PARTICLES,
  SCOUT_MARKER_PART,
  particleCount,
  runtimePartKeys,
  scoutMarkerPart,
  scoutRowParts,
  sniffTagPart,
} from './plan';

afterEach(() => setParticleBudget(1));

// ---------------------------------------------------------------------------
// A tiny recorder for what a part draws through `Pen` (no WebGL needed).
// ---------------------------------------------------------------------------

interface Rec {
  pts: number[];
  fill?: number;
  stroke?: number;
  strokeW: number;
}

class Recorder {
  readonly shapes: Rec[] = [];
  readonly colors = new Set<number>();
  private cur: Rec | null = null;
  poly(pts: number[]): this {
    this.cur = { pts: pts.slice(), strokeW: 0 };
    this.shapes.push(this.cur);
    return this;
  }
  circle(cx: number, cy: number, r: number): this {
    return this.poly([cx - r, cy - r, cx + r, cy + r]);
  }
  moveTo(x: number, y: number): this {
    return this.poly([x, y]);
  }
  lineTo(x: number, y: number): this {
    this.cur?.pts.push(x, y);
    return this;
  }
  fill(style: number | { color?: number }): this {
    const c = typeof style === 'number' ? style : style.color;
    if (c !== undefined) this.colors.add(c);
    if (this.cur) this.cur.fill = c;
    return this;
  }
  stroke(style: { color?: number; width?: number }): this {
    if (style.color !== undefined) this.colors.add(style.color);
    if (this.cur) {
      this.cur.stroke = style.color;
      this.cur.strokeW = style.width ?? 1;
    }
    return this;
  }
}

function record(def: PartDef): Recorder {
  const g = new Recorder();
  def.draw(new Pen(g as unknown as Graphics, 0, () => 0.5));
  return g;
}

function partDef(key: string): PartDef {
  const d = packDParts.find((p) => p.key === key);
  if (!d) throw new Error(`missing part ${key}`);
  return d;
}

function bounds(r: Recorder): { w: number; h: number; minY: number; maxY: number } {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const s of r.shapes) {
    for (let i = 0; i < s.pts.length; i += 2) {
      const pad = s.strokeW / 2;
      minX = Math.min(minX, s.pts[i]! - pad);
      maxX = Math.max(maxX, s.pts[i]! + pad);
      minY = Math.min(minY, s.pts[i + 1]! - pad);
      maxY = Math.max(maxY, s.pts[i + 1]! + pad);
    }
  }
  return { w: maxX - minX, h: maxY - minY, minY, maxY };
}

// ---------------------------------------------------------------------------

describe('pack D parts', () => {
  it('are namespaced fx2.* and unique', () => {
    const keys = packDParts.map((p) => p.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of keys) expect(k.startsWith('fx2.'), k).toBe(true);
  });

  it('bake every part the views ask for', () => {
    const baked = new Set(packDParts.map((p) => p.key));
    for (const k of runtimePartKeys()) expect(baked.has(k), k).toBe(true);
  });

  it('never use trap red, gold or cipher teal (SPEC §7.2)', () => {
    const reserved = [C.trapRed, C.vaultGold, C.vaultLight, C.vaultDeep, C.cipher];
    for (const def of packDParts) {
      const used = record(def).colors;
      for (const c of reserved) expect(used.has(c), `${def.key} uses 0x${c.toString(16)}`).toBe(false);
    }
  });

  it('scout markers read by shape: blocked stands tall, clear lies low', () => {
    const blocked = bounds(record(partDef(SCOUT_MARKER_PART.blocked)));
    const clear = bounds(record(partDef(SCOUT_MARKER_PART.clear)));
    expect(blocked.h / blocked.w).toBeGreaterThan(1.5);
    expect(clear.h / clear.w).toBeLessThan(1.2);
    expect(blocked.h).toBeGreaterThan(clear.h * 1.4);
    // Both sit on their pin point (nothing far below the floor).
    expect(blocked.maxY).toBeLessThan(6);
    expect(clear.maxY).toBeLessThan(6);
  });

  it('sniff tags differ by glyph shape: a 3-point check vs two crossing bars', () => {
    const glyphs = (key: string) =>
      record(partDef(key)).shapes.filter((s) => s.stroke === (key.endsWith('yes') ? C.good : C.bad));
    const yes = glyphs(sniffTagPart('yes'));
    const no = glyphs(sniffTagPart('no'));
    expect(yes).toHaveLength(1);
    expect(yes[0]!.pts).toHaveLength(6);
    expect(no).toHaveLength(2);
    for (const s of no) expect(s.pts).toHaveLength(4);
  });
});

describe('burst plans', () => {
  it('map every hazard element to its contract fx and its own parts', () => {
    const els: HazardElement[] = ['ember', 'frost', 'iron'];
    for (const el of els) {
      const p = BURST_PLAN[el];
      expect(p.fx).toBe(BURST_FOR[el]);
      expect(p.particle.startsWith(`fx2.${el}.`)).toBe(true);
      expect(p.accent.startsWith(`fx2.${el}.`)).toBe(true);
      expect(p.count).toBeGreaterThan(REDUCED_PARTICLES);
    }
    expect(new Set(els.map((e) => BURST_PLAN[e].accentMotion)).size).toBe(3);
  });

  it('particle counts respect reduced motion and the low-power budget', () => {
    for (const n of [1, 2, 3, 6, 10]) {
      expect(particleCount(n, true)).toBeLessThanOrEqual(REDUCED_PARTICLES);
      expect(particleCount(n, false)).toBe(n);
    }
    setParticleBudget(0.5);
    expect(particleCount(10, false)).toBe(5);
    expect(particleCount(10, true)).toBeLessThanOrEqual(2);
    expect(particleCount(1, false)).toBe(1);
  });
});

describe('scout marker selection', () => {
  it('blocked and clear use different parts', () => {
    expect(scoutMarkerPart('blocked')).not.toBe(scoutMarkerPart('clear'));
  });

  it('a mask maps bit i to fork i', () => {
    for (let mask = 0; mask < 8; mask++) {
      const parts = scoutRowParts(mask);
      const marks = scoutResultFromMask(mask);
      parts.forEach((p, i) => {
        expect(p).toBe(scoutMarkerPart(marks[i]!));
        expect(p === SCOUT_MARKER_PART.blocked).toBe(((mask >> i) & 1) === 1);
      });
    }
  });
});

describe('stamp lettering', () => {
  const { w, h, letterW, letterH, gap } = FX_GEO.stamp;

  it('has strokes for every letter of REVENGE and nothing for unknown letters', () => {
    for (const ch of REVENGE_WORD) expect(stampLetterStrokes(ch, letterW, letterH).length, ch).toBeGreaterThan(0);
    expect(stampLetterStrokes('?', letterW, letterH)).toEqual([]);
  });

  it('keeps each letter inside its box, upright', () => {
    for (const ch of REVENGE_WORD) {
      for (const s of stampLetterStrokes(ch, letterW, letterH)) {
        for (let i = 0; i < s.length; i += 2) {
          expect(Math.abs(s[i]!)).toBeLessThanOrEqual(letterW / 2 + 1e-9);
          expect(Math.abs(s[i + 1]!)).toBeLessThanOrEqual(letterH / 2 + 1e-9);
        }
      }
    }
    // E's spine is vertical: no slant.
    const spine = stampLetterStrokes('E', letterW, letterH)[0]!;
    expect(spine[2]).toBe(spine[4]);
  });

  it('fits the word inside the inner border with a margin', () => {
    const width = stampWordWidth(REVENGE_WORD, letterW, gap);
    const inner = w - 14;
    expect(width).toBeLessThan(inner - 8);
    expect(letterH).toBeLessThan(h - 14 - 6);
    const xs = stampWordStrokes(REVENGE_WORD, letterW, letterH, gap).flatMap((s) => s.filter((_, i) => i % 2 === 0));
    expect(Math.min(...xs)).toBeCloseTo(-width / 2, 6);
    expect(Math.max(...xs)).toBeCloseTo(width / 2, 6);
  });
});

describe('brokenLoop', () => {
  const loop = centredRoundRect(40, 20, 4);
  const n = loop.length / 2;

  it('with no gaps returns one closed run', () => {
    const runs = brokenLoop(loop, []);
    expect(runs).toHaveLength(1);
    expect(runs[0]!.length / 2).toBe(n + 1);
    expect(runs[0]!.slice(-2)).toEqual(loop.slice(0, 2));
  });

  it('drops the vertices inside each gap and splits there', () => {
    const runs = brokenLoop(loop, [
      [0.2, 0.3],
      [0.6, 0.65],
    ]);
    expect(runs).toHaveLength(2);
    const kept = runs.reduce((a, r) => a + r.length / 2, 0);
    const dropped = [...Array(n).keys()].filter((i) => (i / n >= 0.2 && i / n < 0.3) || (i / n >= 0.6 && i / n < 0.65)).length;
    // The run across the seam is joined into one, so every kept vertex appears exactly once.
    expect(kept).toBe(n - dropped);
    for (const r of runs) expect(r.length).toBeGreaterThanOrEqual(4);
  });
});
