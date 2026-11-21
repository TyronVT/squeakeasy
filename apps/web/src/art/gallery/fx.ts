'use client';
import { Container } from 'pixi.js';
import gsap from 'gsap';
import { EMOTE_KINDS, Emote, isBubbleKind, type EmoteKind } from '@/art/Emote';
import { BUBBLE_CENTER } from '@/art/parts/fx';
import type { GalleryEntry, SilhouetteUnit } from '@/dev/gallery/types';

const SECTION = 'Emotes & FX';

const LABELS: Record<EmoteKind, string> = {
  question: '? bubble',
  exclaim: '! bubble',
  heart: '♥ bubble',
  dots: '… bubble',
  star: 'Dizzy star',
  poof: 'Poof',
  sparkle: 'Sparkle',
  sweat: 'Sweat drop',
};

/** Shown larger than in-game so the construction reads; the in-game size is 1x. */
const SHOW_SCALE = 2;
const MID_Y = -40;

export const fxEntries: GalleryEntry[] = EMOTE_KINDS.map((kind) => ({
  id: `fx-${kind}`,
  section: SECTION,
  label: `${LABELS[kind]} · ${SHOW_SCALE}x`,
  width: 110,
  height: 100,
  create(ctx) {
    const view = new Container({ label: `gallery.fx.${kind}` });
    const emote = new Emote(ctx.kit, kind);
    const holder = new Container();
    holder.scale.set(SHOW_SCALE);
    holder.y = MID_Y;
    // Centre bubbles on their body (their origin is the tail tip).
    if (isBubbleKind(kind)) emote.position.set(-BUBBLE_CENTER.x, -BUBBLE_CENTER.y);
    holder.addChild(emote);
    view.addChild(holder);
    let current: gsap.core.Timeline | null = null;
    return {
      view,
      actions: [
        {
          label: 'Pop',
          run() {
            current?.kill();
            current = emote.pop({ reducedMotion: ctx.settings.reducedMotion });
          },
        },
      ],
      destroy() {
        current?.kill();
        current = null;
      },
    };
  },
}));

export const fxSilhouetteUnits: SilhouetteUnit[] = [];
