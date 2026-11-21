'use client';
import { ColorMatrixFilter, Container, Rectangle, type Renderer } from 'pixi.js';
import type { ArtKit } from '@/art/ArtKit';
import { C, UNIT } from '@/art/tokens';
import type { SilhouetteUnit } from './types';

/** Paints everything in `outline`, keeping alpha: a true silhouette. */
export function silhouetteFilter(): ColorMatrixFilter {
  const f = new ColorMatrixFilter();
  const r = ((C.outline >> 16) & 0xff) / 255;
  const g = ((C.outline >> 8) & 0xff) / 255;
  const b = (C.outline & 0xff) / 255;
  f.matrix = [0, 0, 0, 0, r, 0, 0, 0, 0, g, 0, 0, 0, 0, b, 0, 0, 0, 1, 0];
  return f;
}

export const CHECK_PX = 32;
/** Minimum share of differing pixels (XOR / union) between any two units at 32 px. */
export const MIN_DIFF = 0.1;

export interface SilhouettePair {
  a: string;
  b: string;
  diff: number;
}

export interface SilhouetteResult {
  pairs: SilhouettePair[];
  min: SilhouettePair | null;
  pass: boolean;
}

/**
 * Render each unit at 32 px height, feet aligned, and compare alpha masks pairwise.
 * Two units "look the same" when few pixels differ.
 */
export function checkSilhouettes(renderer: Renderer, kit: ArtKit, units: readonly SilhouetteUnit[]): SilhouetteResult {
  const scale = CHECK_PX / UNIT;
  const frame = new Rectangle(-48, -56, 96, 60);
  const masks = units.map((u) => {
    const wrap = new Container();
    const view = u.create(kit);
    view.scale.set(scale * view.scale.x, scale * view.scale.y);
    wrap.addChild(view);
    const { pixels } = renderer.extract.pixels({ target: wrap, frame, resolution: 1, antialias: false });
    wrap.destroy({ children: true });
    const mask = new Uint8Array(pixels.length / 4);
    for (let i = 0; i < mask.length; i++) mask[i] = (pixels[i * 4 + 3] ?? 0) > 127 ? 1 : 0;
    return { id: u.id, mask };
  });

  const pairs: SilhouettePair[] = [];
  for (let i = 0; i < masks.length; i++) {
    for (let j = i + 1; j < masks.length; j++) {
      const a = masks[i]!, b = masks[j]!;
      let xor = 0, union = 0;
      for (let k = 0; k < a.mask.length; k++) {
        const x = a.mask[k]!, y = b.mask[k]!;
        if (x | y) union++;
        if (x ^ y) xor++;
      }
      pairs.push({ a: a.id, b: b.id, diff: union ? xor / union : 0 });
    }
  }
  const min = pairs.reduce<SilhouettePair | null>((m, p) => (!m || p.diff < m.diff ? p : m), null);
  return { pairs, min, pass: !min || min.diff >= MIN_DIFF };
}
