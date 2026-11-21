'use client';
import gsap from 'gsap';
import { Mole, type MoleState } from '@/art/Mole';
import type { GalleryEntry, SilhouetteUnit } from '@/dev/gallery/types';

const SECTION = 'Mole';
const W = 180;
const H = 140;

const STATES: { state: MoleState; label: string }[] = [
  { state: 'hidden', label: 'Hidden (in mound)' },
  { state: 'up', label: 'Up' },
  { state: 'bonk', label: 'Bonk (swing frame)' },
  { state: 'smug', label: 'Smug (idle bob)' },
];

const stateEntries: GalleryEntry[] = STATES.map(({ state, label }) => ({
  id: `mole-${state}`,
  section: SECTION,
  label,
  width: W,
  height: H,
  create(ctx) {
    const mole = new Mole(ctx.kit, 'up');
    mole.reducedMotion = ctx.settings.reducedMotion;
    mole.setState(state);
    return { view: mole };
  },
}));

const liveEntry: GalleryEntry = {
  id: 'mole-live',
  section: SECTION,
  label: 'Live mole',
  width: W,
  height: H,
  create(ctx) {
    const mole = new Mole(ctx.kit, 'up');
    let current: gsap.core.Timeline | null = null;
    const run = (make: (m: Mole) => gsap.core.Timeline) => () => {
      current?.kill();
      mole.reducedMotion = ctx.settings.reducedMotion;
      current = make(mole);
    };
    return {
      view: mole,
      actions: [
        { label: 'Pop up', run: run((m) => m.popUp()) },
        { label: 'Bonk', run: run((m) => m.bonk()) },
        { label: 'Smug', run: run((m) => m.smug()) },
        { label: 'Hide', run: run((m) => m.hide()) },
      ],
      destroy() {
        current?.kill();
        current = null;
      },
    };
  },
};

export const moleEntries: GalleryEntry[] = [...stateEntries, liveEntry];

export const moleSilhouetteUnits: SilhouetteUnit[] = [
  { id: 'mole', label: 'Mole', create: (kit) => new Mole(kit, 'up') },
];
