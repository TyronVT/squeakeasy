'use client';
import { Container, type DestroyOptions } from 'pixi.js';
import gsap from 'gsap';
import type { ArtKit, PartSprite } from './ArtKit';
import { BUBBLE_CENTER } from './parts/fx';

/** Speech-bubble emotes: origin at the bubble's tail tip (park it just above a head). */
export const BUBBLE_KINDS = ['question', 'exclaim', 'heart', 'dots'] as const;
/** Loose FX: origin at their centre. */
export const FX_KINDS = ['star', 'poof', 'sparkle', 'sweat'] as const;

export type BubbleKind = (typeof BUBBLE_KINDS)[number];
export type FxKind = (typeof FX_KINDS)[number];
export type EmoteKind = BubbleKind | FxKind;

export const EMOTE_KINDS: readonly EmoteKind[] = [...BUBBLE_KINDS, ...FX_KINDS];

export interface EmotePopOptions {
  /** Fade in instead of scaling (SPEC §9.6). */
  reducedMotion?: boolean;
}

export function isBubbleKind(kind: EmoteKind): kind is BubbleKind {
  return (BUBBLE_KINDS as readonly string[]).includes(kind);
}

/**
 * One emote or FX sprite (SPEC §9.1, §9.5): `?`/`!`/`♥`/`…` bubbles, dizzy star, poof,
 * sparkle, sweat drop. Built from baked parts; animate the container.
 */
export class Emote extends Container {
  readonly kind: EmoteKind;
  /** Bubble background (bubble kinds only). */
  readonly bubble: PartSprite | null;
  /** Glyph or FX sprite. */
  readonly glyph: PartSprite;

  constructor(kit: ArtKit, kind: EmoteKind) {
    super({ label: `emote.${kind}` });
    this.kind = kind;
    if (isBubbleKind(kind)) {
      this.bubble = kit.sprite('fx.bubble');
      this.glyph = kit.sprite(`fx.glyph.${kind}`);
      this.glyph.position.set(BUBBLE_CENTER.x, BUBBLE_CENTER.y);
      this.addChild(this.bubble, this.glyph);
    } else {
      this.bubble = null;
      this.glyph = kit.sprite(`fx.${kind}`);
      this.addChild(this.glyph);
    }
  }

  /** Scale 0 → 1.2 → 1 (back.out, 150 ms); reduced motion: 150 ms fade at full size. */
  pop(opts: EmotePopOptions = {}): gsap.core.Timeline {
    const tl = gsap.timeline();
    if (opts.reducedMotion) {
      tl.set(this.scale, { x: 1, y: 1 }).fromTo(this, { alpha: 0 }, { alpha: 1, duration: 0.15, ease: 'none' });
      return tl;
    }
    tl.set(this, { alpha: 1 })
      .fromTo(this.scale, { x: 0, y: 0 }, { x: 1.2, y: 1.2, duration: 0.09, ease: 'back.out(2)' })
      .to(this.scale, { x: 1, y: 1, duration: 0.06, ease: 'power1.out' });
    return tl;
  }

  override destroy(options?: DestroyOptions): void {
    gsap.killTweensOf([this, this.scale]);
    super.destroy(options);
  }
}
