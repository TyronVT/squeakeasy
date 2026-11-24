'use client';
// Pack A (hazards) gallery entries. Owned by pack A; listed in art/v2/gallery.ts.
import { Container, Graphics } from 'pixi.js';
import type { GalleryAction, GalleryCtx, GalleryEntry, GalleryItem } from '@/dev/gallery/types';
import { Pen } from '@/art/pen';
import { C } from '@/art/tokens';
import { TRAP_GEO } from '@/art/parts/traps';
import { COUNTER_LOOK, HAZARD_KINDS, type GalleryPack, type HazardKind, type HazardState, type HazardView } from '@/art/v2/contracts';
import { createHazard } from './Hazard';
import { isElementHazard, validHazardStates } from './geo';

const SECTION = 'Hazards v2';
const W = 190;
const H = 160;
/** Lift the lane floor off the slot ground so the grate's firebox fits inside the slot. */
const FLOOR = -26;

const KIND_LABEL: Record<HazardKind, string> = {
  spike: 'Spike strip',
  grate: 'Ember grate',
  axe: 'Swinging axe',
  vent: 'Frost vent',
};

function stateLabel(kind: HazardKind, state: HazardState): string {
  return state === 'countered' && isElementHazard(kind) ? `countered (${COUNTER_LOOK[kind]})` : state;
}

/** A slice of lane tunnel (laneFloor hollow inside laneWall soil), drawn once. Floor at y = 0. */
function laneSlice(): Graphics {
  const g = new Graphics({ label: 'lane' });
  const pen = new Pen(g, 0, () => 0.5);
  const top = -TRAP_GEO.laneH;
  pen.roundRect(-W / 2 + 4, top - 12, W - 8, TRAP_GEO.laneH + 12 + 36, 12, { fill: C.laneWall, outline: 0 });
  pen.roundRect(-W / 2 + 10, top, W - 20, TRAP_GEO.laneH, 18, { fill: C.laneFloor, outline: 0 });
  return g;
}

function stage(hazard: HazardView): Container {
  const view = new Container({ label: `gallery-${hazard.label}` });
  const lane = laneSlice();
  lane.y = FLOOR;
  hazard.y = FLOOR;
  view.addChild(lane, hazard);
  return view;
}

function staticEntry(kind: HazardKind, state: HazardState): GalleryEntry {
  return {
    id: `hz-${kind}-${state}`,
    section: SECTION,
    label: `${KIND_LABEL[kind]} · ${stateLabel(kind, state)}`,
    width: W,
    height: H,
    create(ctx: GalleryCtx): GalleryItem {
      const hazard = createHazard(ctx.kit, kind);
      hazard.setState(state);
      return { view: stage(hazard), destroy: () => hazard.stop() };
    },
  };
}

function liveEntry(kind: HazardKind): GalleryEntry {
  return {
    id: `hz-${kind}-live`,
    section: SECTION,
    label: `${KIND_LABEL[kind]} · live`,
    width: W,
    height: H,
    create(ctx: GalleryCtx): GalleryItem {
      const hazard = createHazard(ctx.kit, kind);
      const actions: GalleryAction[] = [
        { label: 'Trigger', run: () => void hazard.trigger({ reducedMotion: ctx.settings.reducedMotion }) },
      ];
      if (isElementHazard(kind)) {
        actions.push({ label: 'Counter', run: () => void hazard.counter({ reducedMotion: ctx.settings.reducedMotion }) });
      }
      actions.push({ label: 'Reset', run: () => hazard.reset() });
      return { view: stage(hazard), actions, destroy: () => hazard.stop() };
    },
  };
}

export const hazardEntries: readonly GalleryEntry[] = HAZARD_KINDS.flatMap((kind) => [
  ...validHazardStates(kind).map((state) => staticEntry(kind, state)),
  liveEntry(kind),
]);

export const packA: GalleryPack = { id: 'A', entries: hazardEntries, silhouetteUnits: [], domEntries: [] };
