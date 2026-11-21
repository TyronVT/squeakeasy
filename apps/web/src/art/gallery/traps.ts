'use client';
import { Container, Graphics } from 'pixi.js';
import type { GalleryCtx, GalleryEntry, GalleryItem, SilhouetteUnit } from '@/dev/gallery/types';
import { Pen } from '../pen';
import { C } from '../tokens';
import { TRAP_GEO } from '../parts/traps';
import { TRAP_TYPES, Trap, type TrapState, type TrapType } from '../Trap';

const W = 190;
const H = 160;
/** Lift the lane floor off the slot ground so the pit fits inside the slot. */
const FLOOR = -26;

const TYPE_LABEL: Record<TrapType, string> = { spike: 'Spike strip', trapdoor: 'Trapdoor pit', boulder: 'Boulder' };

/** A slice of lane tunnel (laneFloor hollow inside laneWall soil), drawn once. Floor at y = 0. */
function laneSlice(): Graphics {
  const g = new Graphics({ label: 'lane' });
  const pen = new Pen(g, 0, () => 0.5);
  const top = -TRAP_GEO.laneH;
  pen.roundRect(-W / 2 + 4, top - 12, W - 8, TRAP_GEO.laneH + 12 + 36, 12, { fill: C.laneWall, outline: 0 });
  pen.roundRect(-W / 2 + 10, top, W - 20, TRAP_GEO.laneH, 18, { fill: C.laneFloor, outline: 0 });
  return g;
}

function stage(trap: Trap): Container {
  const view = new Container({ label: `gallery-${trap.label}` });
  const lane = laneSlice();
  lane.y = FLOOR;
  trap.y = FLOOR;
  view.addChild(lane, trap);
  return view;
}

type StaticKind = TrapState | 'scorch';

const STATIC: { kind: StaticKind; label: string }[] = [
  { kind: 'sealed', label: 'sealed' },
  { kind: 'armed', label: 'armed' },
  { kind: 'triggered', label: 'triggered' },
  { kind: 'scorch', label: 'armed + scorch' },
];

function staticEntry(type: TrapType, kind: StaticKind, label: string): GalleryEntry {
  return {
    id: `trap-${type}-${kind}`,
    section: 'Traps',
    label: `${TYPE_LABEL[type]} · ${label}`,
    width: W,
    height: H,
    create(ctx: GalleryCtx): GalleryItem {
      const trap = new Trap(ctx.kit, type);
      if (kind === 'scorch') {
        trap.setState('armed');
        trap.showScorch(true);
      } else {
        trap.setState(kind);
        trap.showScorch(kind === 'triggered');
      }
      return { view: stage(trap) };
    },
  };
}

function liveEntry(type: TrapType): GalleryEntry {
  return {
    id: `trap-${type}-live`,
    section: 'Traps',
    label: `${TYPE_LABEL[type]} · live`,
    width: W,
    height: H,
    create(ctx: GalleryCtx): GalleryItem {
      const trap = new Trap(ctx.kit, type);
      return {
        view: stage(trap),
        actions: [
          {
            label: 'Trigger',
            run: () => {
              trap.trigger({ reducedMotion: ctx.settings.reducedMotion });
            },
          },
          { label: 'Reset', run: () => trap.reset() },
        ],
        destroy: () => trap.stop(),
      };
    },
  };
}

export const trapsEntries: GalleryEntry[] = TRAP_TYPES.flatMap((type) => [
  ...STATIC.map((s) => staticEntry(type, s.kind, s.label)),
  liveEntry(type),
]);

export const trapsSilhouetteUnits: SilhouetteUnit[] = [];
