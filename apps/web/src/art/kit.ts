'use client';
import type { Renderer } from 'pixi.js';
import { ArtKit, type ArtKitOptions } from './ArtKit';
import { allParts } from './parts';

/** One baked ArtKit per renderer (SPEC §8.4: load the kit once, module-level cache). */
const kits = new WeakMap<Renderer, ArtKit>();

export function defaultKitOptions(): ArtKitOptions {
  const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
  return { resolution: Math.min(dpr, 2), boilVariants: false };
}

/** Bake `allParts` on first use for this renderer, then return the cached kit. */
export function getArtKit(renderer: Renderer, opts?: Partial<ArtKitOptions>): ArtKit {
  let kit = kits.get(renderer);
  if (!kit) {
    kit = ArtKit.bake(renderer, allParts, { ...defaultKitOptions(), ...opts });
    kits.set(renderer, kit);
  }
  return kit;
}

/** Destroy and forget the renderer's kit (call before destroying the renderer). */
export function releaseArtKit(renderer: Renderer): void {
  const kit = kits.get(renderer);
  if (!kit) return;
  kits.delete(renderer);
  kit.destroy();
}
