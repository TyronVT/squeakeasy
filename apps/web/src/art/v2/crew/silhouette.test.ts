import { describe, expect, it } from 'vitest';
import type { Container } from 'pixi.js';
import { fxParts } from '@/art/parts/fx';
import { mouseParts } from '@/art/parts/mouse';
import { MOUSE_ROLES, Mouse } from '@/art/Mouse';
import { MIN_DIFF } from '@/dev/gallery/silhouette';
import { packB } from '../guards/gallery';
import { packBParts } from '../guards/parts';
import { CHECK_FRAME, maskDiff, rasterize, stubKit } from '../guards/testRaster';
import { packC } from './gallery';
import { packCParts } from './parts';

// Software twin of the gallery's WebGL 32 px check (`dev/gallery/silhouette.ts`), using pack B's
// test rasterizer: crew mice and the scout against the raider roles, the guards and each other.
// A small margin over MIN_DIFF absorbs the difference between this point sampler and the GPU.
const MARGIN = 0.03;
const parts = new Map([...mouseParts, ...fxParts, ...packBParts, ...packCParts].map((p) => [p.key, p]));
const kit = stubKit();

function mask(view: Container): Uint8Array {
  const m = rasterize(view, parts, CHECK_FRAME);
  view.destroy({ children: true });
  return m;
}

const ours = packC.silhouetteUnits.map((u) => ({ id: u.id, mask: mask(u.create(kit)) }));
const others = [
  ...MOUSE_ROLES.map((role) => {
    const m = new Mouse(kit, role);
    m.reducedMotion = true;
    if (m.lampCone) m.lampCone.visible = false;
    return { id: `mouse-${role}`, mask: mask(m) };
  }),
  ...packB.silhouetteUnits.map((u) => ({ id: u.id, mask: mask(u.create(kit)) })),
];

describe('crew and scout silhouettes at 32 px', () => {
  it('registers the four crew mice and the scout', () => {
    expect(ours.map((u) => u.id)).toEqual(['crew-plain', 'crew-ember', 'crew-frost', 'crew-iron', 'scout-runner']);
  });

  it('is deterministic (no idle bob or breathe in the rest pose)', () => {
    for (const u of packC.silhouetteUnits) {
      const again = mask(u.create(kit));
      expect(maskDiff(again, ours.find((o) => o.id === u.id)!.mask), u.id).toBe(0);
    }
  });

  it('stands on its feet inside the frame', () => {
    for (const u of ours) {
      let top = Infinity, bottom = -Infinity;
      for (let k = 0; k < u.mask.length; k++) {
        if (!u.mask[k]) continue;
        const r = Math.floor(k / CHECK_FRAME.w);
        top = Math.min(top, r);
        bottom = Math.max(bottom, r);
      }
      expect(Math.abs(CHECK_FRAME.y + bottom + 1), u.id).toBeLessThanOrEqual(1);
      expect(top, u.id).toBeGreaterThan(0);
    }
  });

  const pairs: [string, Uint8Array, string, Uint8Array][] = [];
  for (let i = 0; i < ours.length; i++) {
    for (let j = i + 1; j < ours.length; j++) pairs.push([ours[i]!.id, ours[i]!.mask, ours[j]!.id, ours[j]!.mask]);
    for (const o of others) pairs.push([ours[i]!.id, ours[i]!.mask, o.id, o.mask]);
  }
  for (const [a, ma, b, mb] of pairs) {
    it(`${a} vs ${b} differ by at least MIN_DIFF`, () => {
      expect(maskDiff(ma, mb)).toBeGreaterThanOrEqual(MIN_DIFF + MARGIN);
    });
  }
});
