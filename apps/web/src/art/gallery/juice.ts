'use client';
// Gallery cards for SPEC §9.5 juice: pooled particle bursts (trap dust, safe sparkles, vault
// coin fountain). The trauma shake moves the whole scene, so it is shown on /dev/replay.
import { Container } from 'pixi.js';
import type gsap from 'gsap';
import { FOUNTAIN_COINS, SPARKLE_COUNT } from '@/scene/juice';
import { ParticlePool, type BurstOptions } from '@/scene/particles';
import type { GalleryEntry, SilhouetteUnit } from '@/dev/gallery/types';

const SECTION = 'Juice';

interface BurstCard {
  id: string;
  label: string;
  part: string;
  count: number;
  opts: Omit<BurstOptions, 'reducedMotion' | 'seed'>;
}

const CARDS: BurstCard[] = [
  {
    id: 'juice-dust',
    label: 'Trap hit · dust puff',
    part: 'fx.poof',
    count: 5,
    opts: { x: 0, y: -8, angle: [-Math.PI * 0.95, -Math.PI * 0.05], speed: [40, 110], gravity: 60, life: [0.4, 0.6], scale: [0.45, 0.8], spin: [-0.6, 0.6], fade: 0.25, spread: 10 },
  },
  {
    id: 'juice-sparkles',
    label: 'Safe step · sparkles',
    part: 'fx.sparkle',
    count: 6,
    opts: { x: 0, y: -40, angle: [-Math.PI, 0], speed: [30, 80], gravity: -20, life: [0.45, 0.6], scale: [1, 0.2], spin: [-3, 3], fade: 0.2, stagger: 0.05, spread: 14 },
  },
  {
    id: 'juice-fountain',
    label: `Vault open · ${FOUNTAIN_COINS}-coin fountain`,
    part: 'coin.face',
    count: FOUNTAIN_COINS,
    opts: { x: 0, y: -24, angle: [-Math.PI * 0.8, -Math.PI * 0.2], speed: [300, 460], gravity: 900, life: [0.8, 1.1], scale: [0.75, 0.6], spin: [-6, 6], fade: 0.25, stagger: 0.018, spread: 12 },
  },
];

export const juiceEntries: GalleryEntry[] = CARDS.map((card) => ({
  id: card.id,
  section: SECTION,
  label: card.label,
  width: card.id === 'juice-fountain' ? 260 : 160,
  height: card.id === 'juice-fountain' ? 200 : 140,
  create(ctx) {
    const view = new Container({ label: `gallery.${card.id}` });
    const pool = new ParticlePool(ctx.kit, view);
    let seed = 1;
    let current: gsap.core.Timeline | null = null;
    const fire = () => {
      const reduced = ctx.settings.reducedMotion;
      current = pool.emit(card.part, reduced ? SPARKLE_COUNT.reduced : card.count, {
        ...card.opts,
        seed: seed++,
        reducedMotion: reduced,
      });
    };
    return {
      view,
      actions: [{ label: 'Burst', run: fire }],
      destroy() {
        current?.kill();
        pool.destroy();
      },
    };
  },
}));

export const juiceSilhouetteUnits: SilhouetteUnit[] = [];
