'use client';
// Pack B (guard mice) gallery entries. Owned by pack B; listed in art/v2/gallery.ts.
import { Container, Graphics } from 'pixi.js';
import type { ArtKit } from '@/art/ArtKit';
import { Pen } from '@/art/pen';
import { C } from '@/art/tokens';
import {
  ELEMENT_LABEL,
  GUARD_ELEMENT,
  GUARD_KINDS,
  GUARD_STATES,
  type GalleryEntry,
  type GalleryPack,
  type GuardKind,
  type GuardState,
  type SilhouetteUnit,
} from '@/art/v2/contracts';
import type { GalleryCtx, GalleryItem } from '@/dev/gallery/types';
import { GuardMouse } from './Guard';

const SECTION = 'Guards';
const W = 240;
const H = 170;
const SCALE = 1.25;

const STATE_LABEL: Record<GuardState, string> = {
  idle: 'idle · patrol',
  alert: 'alert',
  strike: 'strike',
  beaten: 'beaten',
};

function label(kind: GuardKind, what: string): string {
  return `${ELEMENT_LABEL[GUARD_ELEMENT[kind]]} guard · ${what}`;
}

/** A soft ground shadow under the feet, drawn once. */
function shadow(): Graphics {
  const g = new Graphics({ label: 'shadow' });
  new Pen(g, 0, () => 0.5).ellipse(0, 0, 26, 4.5, { fill: { color: C.outline, alpha: 0.14 }, outline: 0, rigid: true });
  return g;
}

/** Keep the guard's ambient loops in step with the gallery's reduced-motion toggle. */
function syncReducedMotion(ctx: GalleryCtx, guard: GuardMouse): () => void {
  const sync = () => {
    if (guard.reducedMotion !== ctx.settings.reducedMotion) guard.reducedMotion = ctx.settings.reducedMotion;
  };
  sync();
  ctx.ticker.add(sync);
  return () => void ctx.ticker.remove(sync);
}

function stage(ctx: GalleryCtx, kind: GuardKind): { view: Container; guard: GuardMouse; unsync: () => void } {
  const view = new Container({ label: `gallery-guard-${GUARD_ELEMENT[kind]}` });
  const guard = new GuardMouse(ctx.kit, kind);
  guard.scale.set(SCALE);
  view.addChild(shadow(), guard);
  return { view, guard, unsync: syncReducedMotion(ctx, guard) };
}

function staticEntry(kind: GuardKind, state: GuardState): GalleryEntry {
  return {
    id: `guard-${GUARD_ELEMENT[kind]}-${state}`,
    section: SECTION,
    label: label(kind, STATE_LABEL[state]),
    width: W,
    height: H,
    create(ctx): GalleryItem {
      const { view, guard, unsync } = stage(ctx, kind);
      guard.setState(state);
      return {
        view,
        destroy() {
          unsync();
          guard.stop();
        },
      };
    },
  };
}

function liveEntry(kind: GuardKind): GalleryEntry {
  return {
    id: `guard-${GUARD_ELEMENT[kind]}-live`,
    section: SECTION,
    label: label(kind, 'live'),
    width: W,
    height: H,
    create(ctx): GalleryItem {
      const { view, guard, unsync } = stage(ctx, kind);
      // Read the toggle at action time (SPEC §9.6); stop() hands the rig to the new motion.
      const opts = () => ({ reducedMotion: ctx.settings.reducedMotion });
      return {
        view,
        actions: [
          {
            label: 'Alert',
            run() {
              guard.reset();
              guard.alert(opts());
            },
          },
          {
            label: 'Strike',
            run() {
              guard.stop();
              guard.strike(1, opts());
            },
          },
          {
            label: 'Beaten',
            run() {
              guard.stop();
              guard.beaten(opts());
            },
          },
          {
            label: 'Reset',
            run() {
              guard.reset();
            },
          },
        ],
        destroy() {
          unsync();
          guard.stop();
        },
      };
    },
  };
}

const entries: GalleryEntry[] = GUARD_KINDS.flatMap((kind) => [
  ...GUARD_STATES.map((state) => staticEntry(kind, state)),
  liveEntry(kind),
]);

/** One idle guard per element for the 32 px check: at the feet, ~UNIT tall, rest pose. */
const silhouetteUnits: SilhouetteUnit[] = GUARD_KINDS.map((kind) => ({
  id: `guard-${GUARD_ELEMENT[kind]}`,
  label: `${ELEMENT_LABEL[GUARD_ELEMENT[kind]]} guard`,
  create(kit: ArtKit) {
    const guard = new GuardMouse(kit, kind);
    // Reduced motion zeroes the breathe and patrol loops (random phase), so the check is deterministic.
    guard.reducedMotion = true;
    return guard;
  },
}));

export const packB: GalleryPack = { id: 'B', entries, silhouetteUnits, domEntries: [] };
