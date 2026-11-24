import { describe, expect, it } from 'vitest';
import type { Container } from 'pixi.js';
import { fxParts } from '@/art/parts/fx';
import { mouseParts } from '@/art/parts/mouse';
import { MOUSE_ROLES, Mouse } from '@/art/Mouse';
import { MIN_DIFF } from '@/dev/gallery/silhouette';
import { packB } from './gallery';
import { packBParts } from './parts';
import { CHECK_FRAME, maskDiff, rasterize, stubKit } from './testRaster';

// The gallery runs the real 32 px check on WebGL (`dev/gallery/silhouette.ts`); this is its
// software twin for the guards, so a head-top regression fails in `vitest` too.
const parts = new Map([...mouseParts, ...fxParts, ...packBParts].map((p) => [p.key, p]));
const kit = stubKit();

function mask(view: Container): Uint8Array {
  const m = rasterize(view, parts, CHECK_FRAME);
  view.destroy({ children: true });
  return m;
}

const guards = packB.silhouetteUnits.map((u) => ({ id: u.id, mask: mask(u.create(kit)) }));
const raiders = MOUSE_ROLES.map((role) => {
  const m = new Mouse(kit, role);
  m.reducedMotion = true;
  if (m.lampCone) m.lampCone.visible = false;
  return { id: `mouse-${role}`, mask: mask(m) };
});

describe('guard silhouettes at 32 px', () => {
  it('has one unit per element', () => {
    expect(guards.map((g) => g.id)).toEqual(['guard-ember', 'guard-iron', 'guard-frost']);
  });

  it('stands on its feet and is taller than a raider (crest)', () => {
    const rows = (m: Uint8Array) => {
      let top = Infinity, bottom = -Infinity;
      for (let k = 0; k < m.length; k++) {
        if (!m[k]) continue;
        const r = Math.floor(k / CHECK_FRAME.w);
        top = Math.min(top, r);
        bottom = Math.max(bottom, r);
      }
      return { top: CHECK_FRAME.y + top, bottom: CHECK_FRAME.y + bottom + 1 };
    };
    const leader = rows(raiders[0]!.mask);
    for (const g of guards) {
      const r = rows(g.mask);
      expect(Math.abs(r.bottom), g.id).toBeLessThanOrEqual(1);
      expect(r.top, g.id).toBeLessThan(leader.top - 3);
      expect(r.top, g.id).toBeGreaterThan(CHECK_FRAME.y);
    }
  });

  const pairs: [string, Uint8Array, string, Uint8Array][] = [];
  for (let i = 0; i < guards.length; i++) {
    for (let j = i + 1; j < guards.length; j++) pairs.push([guards[i]!.id, guards[i]!.mask, guards[j]!.id, guards[j]!.mask]);
    for (const r of raiders) pairs.push([guards[i]!.id, guards[i]!.mask, r.id, r.mask]);
  }
  for (const [a, ma, b, mb] of pairs) {
    it(`${a} vs ${b} differ by at least MIN_DIFF`, () => {
      expect(maskDiff(ma, mb)).toBeGreaterThanOrEqual(MIN_DIFF);
    });
  }
});
