'use client';
// Pack D: small helpers shared by the FX views.
import type { Container } from 'pixi.js';
import type { ArtKit, PartSprite } from '@/art/ArtKit';

export function part(kit: ArtKit, key: string, x = 0, y = 0): PartSprite {
  const s = kit.sprite(key);
  s.position.set(x, y);
  return s;
}

/** Hide and park display objects at rest so every pose starts exact, whatever ran before. */
export function park(items: readonly Container[]): void {
  for (const s of items) {
    s.visible = false;
    s.alpha = 0;
    s.rotation = 0;
    s.scale.set(1);
  }
}

/** Every object a view's tweens might touch (the object and its scale point), for killTweensOf. */
export function tweenTargets(items: readonly Container[]): object[] {
  return items.flatMap((s) => [s, s.scale]);
}
