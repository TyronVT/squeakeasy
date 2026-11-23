import { describe, expect, it } from 'vitest';
import { C } from '@/art/tokens';
import { ELEMENT_TONE } from '@/art/v2/contracts';
import { boundsOf } from '@/art/shapes';
import { dome, ribbon, spikePts, spline, starPts, teardrop } from './geom';
import { GUARD_ELEMENTS, GUARD_GEO, guardKey, packBParts } from './parts';
import { recordPartFull } from './testRaster';

const byKey = new Map(packBParts.map((p) => [p.key, p]));

function partBounds(key: string) {
  const def = byKey.get(key);
  if (!def) throw new Error(`missing ${key}`);
  const pts = recordPartFull(def).shapes.flatMap((s) => s.pts);
  return boundsOf(pts);
}

describe('pack B parts', () => {
  it('uses unique keys in the guard namespace', () => {
    const keys = packBParts.map((p) => p.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of keys) expect(k).toMatch(/^guard\./);
  });

  it('has every per-element part', () => {
    for (const el of GUARD_ELEMENTS) {
      for (const make of Object.values(guardKey)) expect(byKey.has(make(el)), make(el)).toBe(true);
    }
  });

  it('draws every part with shapes and no reserved colours', () => {
    const reserved = new Set<number>([C.trapRed, C.vaultGold, C.vaultLight, C.vaultDeep, C.cipher]);
    for (const def of packBParts) {
      const { shapes, colors } = recordPartFull(def);
      expect(shapes.length, def.key).toBeGreaterThan(0);
      for (const c of colors) expect(reserved.has(c), `${def.key} uses 0x${c.toString(16)}`).toBe(false);
    }
  });

  it('colours each element part from its own tone', () => {
    for (const el of GUARD_ELEMENTS) {
      const tone = ELEMENT_TONE[el];
      const mine = new Set([tone.main, tone.light, tone.deep]);
      for (const key of [guardKey.crest(el), guardKey.flash(el), guardKey.vest(el)]) {
        const { colors } = recordPartFull(byKey.get(key)!);
        expect([...colors].some((c) => mine.has(c)), key).toBe(true);
      }
    }
  });

  it('crests stand tall above the head (head top at neck -32)', () => {
    const headTop = GUARD_GEO.headCy - GUARD_GEO.headR;
    for (const el of GUARD_ELEMENTS) {
      const crest = partBounds(guardKey.crest(el));
      expect(crest.minY, el).toBeLessThan(headTop - 20);
      // Spent crest is low: the element is gone.
      const out = partBounds(guardKey.crestOut(el));
      expect(out.minY, `${el} out`).toBeGreaterThan(crest.minY + 6);
    }
  });

  it('weapons are held upright from the grip', () => {
    for (const el of GUARD_ELEMENTS) {
      const b = partBounds(guardKey.weapon(el));
      expect(b.minY, el).toBeLessThan(-50);
      expect(b.maxY, el).toBeGreaterThan(5);
      expect(b.maxX - b.minX, el).toBeLessThan(32);
      const head = GUARD_GEO.weaponHead[el];
      expect(head.y).toBeGreaterThan(b.minY);
    }
  });
});

describe('guard geometry helpers', () => {
  it('spikePts has its tip at (x + lean, y - h) and its base on y', () => {
    const p = spikePts(2, -10, 4, 20, 3);
    const b = boundsOf(p);
    expect(b.minY).toBe(-30);
    expect(b.maxY).toBe(-10);
    expect(p[4]).toBe(5);
    expect(p[5]).toBe(-30);
    expect(p[0]).toBe(-2);
    expect(p[8]).toBe(6);
  });

  it('starPts alternates outer and inner radius, first point up', () => {
    const p = starPts(5, 10, 4, 1, 2);
    expect(p.length).toBe(20);
    expect(p[0]).toBeCloseTo(1);
    expect(p[1]).toBeCloseTo(-8);
    expect(Math.hypot(p[2]! - 1, p[3]! - 2)).toBeCloseTo(4);
  });

  it('spline passes through its control points', () => {
    const ctrl = [0, 0, 10, -5, 20, 0];
    const s = spline(ctrl, 4);
    expect(s.slice(0, 2)).toEqual([0, 0]);
    expect(s.slice(8, 10)).toEqual([10, -5]);
    expect(s.slice(-2)).toEqual([20, 0]);
  });

  it('ribbon is a closed band of the given width', () => {
    const r = ribbon([0, 0, 10, 0], 4, 2);
    expect(r.length).toBe(8);
    const b = boundsOf(r);
    expect(b.maxY - b.minY).toBeCloseTo(4);
  });

  it('dome and teardrop stay on their side of the base', () => {
    expect(boundsOf(dome(0, -5, 10, 6)).maxY).toBeCloseTo(-5);
    expect(boundsOf(dome(0, -5, 10, 6)).minY).toBeCloseTo(-11);
    expect(boundsOf(teardrop(0, 0, 0, -10, 3)).minY).toBeCloseTo(-10);
  });
});
