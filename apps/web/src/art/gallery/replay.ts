'use client';
import { Container } from 'pixi.js';
import gsap from 'gsap';
import type { GalleryEntry, SilhouetteUnit } from '@/dev/gallery/types';

const SECTION = 'Replay';
const SHOW_SCALE = 2;

export const replayEntries: GalleryEntry[] = [
  {
    id: 'replay-safe',
    section: SECTION,
    label: `Safe mark · ${SHOW_SCALE}x`,
    width: 110,
    height: 100,
    create(ctx) {
      const view = new Container({ label: 'gallery.replay.safe' });
      const mark = ctx.kit.sprite('replay.safe');
      mark.y = -38;
      mark.scale.set(SHOW_SCALE);
      view.addChild(mark);
      let current: gsap.core.Timeline | null = null;
      return {
        view,
        actions: [
          {
            label: 'Reveal',
            run() {
              current?.kill();
              current = ctx.settings.reducedMotion
                ? gsap.timeline().fromTo(mark, { alpha: 0 }, { alpha: 1, duration: 0.2, ease: 'none' })
                : gsap
                    .timeline()
                    .set(mark, { alpha: 1 })
                    .fromTo(
                      mark.scale,
                      { x: 0, y: 0 },
                      { x: SHOW_SCALE * 1.2, y: SHOW_SCALE * 1.2, duration: 0.12, ease: 'back.out(2)' },
                    )
                    .to(mark.scale, { x: SHOW_SCALE, y: SHOW_SCALE, duration: 0.1, ease: 'power1.out' });
            },
          },
        ],
        destroy() {
          current?.kill();
          current = null;
        },
      };
    },
  },
];

export const replaySilhouetteUnits: SilhouetteUnit[] = [];
