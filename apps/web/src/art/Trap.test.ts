import { describe, expect, it } from 'vitest';
import { clipConvex, hazardStripes, HEX_DIGITS, hexDigitStrokes, rectPts, softLayerAlphas, trapsParts } from './parts/traps';
import { boundsOf } from './shapes';
import { TRAP_TYPES, trapTypeFor } from './Trap';

describe('trapTypeFor', () => {
  it('is deterministic and always a known type', () => {
    for (let i = 0; i < 50; i++) {
      const t = trapTypeFor('0xdefender', i);
      expect(TRAP_TYPES).toContain(t);
      expect(trapTypeFor('0xdefender', i)).toBe(t);
    }
  });

  it('uses every type across forks and defenders', () => {
    const seen = new Set<string>();
    for (const d of ['alice', 'bob', 'carol']) for (let i = 0; i < 12; i++) seen.add(trapTypeFor(d, i));
    expect(seen.size).toBe(3);
  });
});

describe('clipConvex', () => {
  it('clips a square to a smaller square (either winding)', () => {
    const big = rectPts(-10, -10, 20, 20);
    const small = rectPts(0, 0, 5, 5);
    for (const clip of [small, [0, 0, 0, 5, 5, 5, 5, 0]]) {
      const b = boundsOf(clipConvex(big, clip));
      expect(b).toEqual({ minX: 0, minY: 0, maxX: 5, maxY: 5 });
    }
  });

  it('returns [] when there is no overlap', () => {
    expect(clipConvex(rectPts(0, 0, 1, 1), rectPts(5, 5, 1, 1))).toEqual([]);
  });
});

describe('hazardStripes', () => {
  it('keeps every stripe inside the rectangle', () => {
    const stripes = hazardStripes(5, -4, 72, 8, 5, 0.9);
    expect(stripes.length).toBeGreaterThan(4);
    for (const s of stripes) {
      const b = boundsOf(s);
      expect(b.minX).toBeGreaterThanOrEqual(5 - 1e-9);
      expect(b.maxX).toBeLessThanOrEqual(77 + 1e-9);
      expect(b.minY).toBeGreaterThanOrEqual(-4 - 1e-9);
      expect(b.maxY).toBeLessThanOrEqual(4 + 1e-9);
    }
  });
});

describe('softLayerAlphas', () => {
  it('stacks to a linear ramp ending fully opaque', () => {
    const a = softLayerAlphas(5);
    let cover = 0;
    a.forEach((x, i) => {
      cover = 1 - (1 - cover) * (1 - x);
      expect(cover).toBeCloseTo((i + 1) / 5);
    });
  });
});

describe('hex glyphs and part keys', () => {
  it('has strokes for every hex digit', () => {
    for (const ch of HEX_DIGITS) expect(hexDigitStrokes(ch).length).toBeGreaterThan(1);
    expect(hexDigitStrokes('z')).toEqual([]);
  });

  it('uses unique, namespaced keys', () => {
    const keys = trapsParts.map((p) => p.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of keys) expect(k).toMatch(/^(trap|fog|decal)\./);
  });
});
