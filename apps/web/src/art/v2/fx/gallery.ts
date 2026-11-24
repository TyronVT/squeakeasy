'use client';
// Pack D (one-shot FX) gallery entries. Owned by pack D; listed in art/v2/gallery.ts.
import { Container, Graphics } from 'pixi.js';
import gsap from 'gsap';
import { Pen } from '@/art/pen';
import { C } from '@/art/tokens';
import {
  ELEMENT_LABEL,
  scoutResultFromMask,
  type GalleryPack,
  type HazardElement,
  type ScoutMark,
  type SniffResult,
  type Timeline,
} from '@/art/v2/contracts';
import type { GalleryAction, GalleryCtx, GalleryEntry, GalleryItem } from '@/dev/gallery/types';
import { ElementBurst } from './ElementBurst';
import { RevengeStamp } from './RevengeStamp';
import { ScoutMarker } from './ScoutMarker';
import { SniffPuff } from './SniffPuff';

const SECTION = 'FX v2';
const W = 190;
const H = 160;
/** Lane floor height above the slot's ground point. */
const FLOOR = -22;
/** Burst cards open on this frame, so the card shows the effect before anyone presses Play. */
const BURST_STILL_AT = 0.14;
/** Scout row: fork spacing and the stagger between markers, s. */
const ROW_DX = 52;
const ROW_STAGGER = 0.18;
/** Masks the scout-row card has buttons for (bit i = fork i blocked). */
export const ROW_MASKS = [0b000, 0b101, 0b010, 0b111] as const;

const HAZARD_ELEMENTS: readonly HazardElement[] = ['ember', 'frost', 'iron'];

/** A slice of lane tunnel (laneFloor hollow inside laneWall soil), drawn once. Floor at y = 0. */
function laneSlice(width: number): Graphics {
  const g = new Graphics({ label: 'lane' });
  const pen = new Pen(g, 0, () => 0.5);
  const laneH = 96;
  pen.roundRect(-width / 2 + 4, -laneH - 10, width - 8, laneH + 10 + 26, 12, { fill: C.laneWall, outline: 0 });
  pen.roundRect(-width / 2 + 10, -laneH, width - 20, laneH, 18, { fill: C.laneFloor, outline: 0 });
  return g;
}

/** A defense-report card for the stamp to land on, drawn once. Centre at (0, 0). */
function reportCard(): Graphics {
  const g = new Graphics({ label: 'report' });
  const pen = new Pen(g, 0, () => 0.5);
  pen.roundRect(-82, -48, 164, 96, 6, { fill: C.uiPaper, outline: 2 });
  pen.line([-70, -32, 10, -32], { width: 3, color: C.uiInk, alpha: 0.7 });
  for (const [y, len] of [[-18, 120], [-6, 96], [6, 128], [18, 84], [30, 110]] as const) {
    pen.line([-70, y, -70 + len, y], { width: 1.6, color: C.uiInk, alpha: 0.22 });
  }
  return g;
}

function onLane(fx: Container, width = W): Container {
  const view = new Container({ label: `gallery-${fx.label}` });
  const lane = laneSlice(width);
  lane.y = FLOOR;
  fx.y = FLOOR;
  view.addChild(lane, fx);
  return view;
}

const reduced = (ctx: GalleryCtx) => ({ reducedMotion: ctx.settings.reducedMotion });

function burstEntry(element: HazardElement): GalleryEntry {
  return {
    id: `fx2-burst-${element}`,
    section: SECTION,
    label: `${ELEMENT_LABEL[element]} burst`,
    width: W,
    height: H,
    create(ctx): GalleryItem {
      const burst = new ElementBurst(ctx.kit, element);
      let tl: Timeline = burst.play();
      tl.pause(BURST_STILL_AT);
      return {
        view: onLane(burst),
        actions: [
          { label: 'Play', run: () => void (tl = burst.play(reduced(ctx))) },
          { label: 'Reset', run: () => burst.reset() },
        ],
        destroy() {
          tl.kill();
          burst.stop();
        },
      };
    },
  };
}

function sniffEntry(result: SniffResult): GalleryEntry {
  return {
    id: `fx2-sniff-${result}`,
    section: SECTION,
    label: `Sniff puff · ${result}`,
    width: W,
    height: H,
    create(ctx): GalleryItem {
      const puff = new SniffPuff(ctx.kit);
      puff.show(result);
      return {
        view: onLane(puff),
        actions: [
          { label: 'Play', run: () => void puff.play(result, reduced(ctx)) },
          { label: 'Reset', run: () => puff.reset() },
        ],
        destroy: () => puff.stop(),
      };
    },
  };
}

function scoutEntry(mark: ScoutMark): GalleryEntry {
  return {
    id: `fx2-scout-${mark}`,
    section: SECTION,
    label: `Scout marker · ${mark}`,
    width: W,
    height: H,
    create(ctx): GalleryItem {
      const marker = new ScoutMarker(ctx.kit);
      marker.show(mark);
      return {
        view: onLane(marker),
        actions: [
          { label: 'Play', run: () => void marker.play(mark, reduced(ctx)) },
          { label: 'Reset', run: () => marker.reset() },
        ],
        destroy: () => marker.stop(),
      };
    },
  };
}

const maskLabel = (mask: number) => mask.toString(2).padStart(3, '0').split('').reverse().join('');

const scoutRowEntry: GalleryEntry = {
  id: 'fx2-scout-row',
  section: SECTION,
  label: 'Scout row · three forks from a mask',
  width: 240,
  height: H,
  create(ctx): GalleryItem {
    const row = new Container({ label: 'scout-row' });
    const markers = [-1, 0, 1].map((k) => {
      const m = new ScoutMarker(ctx.kit);
      m.x = k * ROW_DX;
      return m;
    });
    row.addChild(...markers);
    let mask: number = ROW_MASKS[1];
    let tl: Timeline | null = null;
    const stop = () => {
      tl?.kill();
      tl = null;
      for (const m of markers) m.stop();
    };
    const play = () => {
      stop();
      const result = scoutResultFromMask(mask);
      const opts = reduced(ctx);
      const t = gsap.timeline();
      markers.forEach((m, i) => {
        m.reset();
        t.add(m.play(result[i]!, opts), i * ROW_STAGGER);
      });
      tl = t;
    };
    const show = () => {
      stop();
      scoutResultFromMask(mask).forEach((mark, i) => markers[i]!.show(mark));
    };
    show();
    const maskActions: GalleryAction[] = ROW_MASKS.map((m) => ({
      label: `F1–F3 ${maskLabel(m)}`,
      run: () => {
        mask = m;
        play();
      },
    }));
    return {
      view: onLane(row, 240),
      actions: [
        { label: 'Play', run: play },
        ...maskActions,
        {
          label: 'Reset',
          run: () => {
            stop();
            for (const m of markers) m.reset();
          },
        },
      ],
      destroy: stop,
    };
  },
};

const revengeEntry: GalleryEntry = {
  id: 'fx2-revenge-stamp',
  section: SECTION,
  label: 'Revenge stamp',
  width: W,
  height: H,
  create(ctx): GalleryItem {
    const view = new Container({ label: 'gallery-revenge' });
    const card = reportCard();
    const stamp = new RevengeStamp(ctx.kit);
    card.y = stamp.y = -62;
    view.addChild(card, stamp);
    stamp.show();
    return {
      view,
      actions: [
        { label: 'Play', run: () => void stamp.play(reduced(ctx)) },
        { label: 'Reset', run: () => stamp.reset() },
      ],
      destroy: () => stamp.stop(),
    };
  },
};

export const fxV2Entries: readonly GalleryEntry[] = [
  ...HAZARD_ELEMENTS.map(burstEntry),
  sniffEntry('yes'),
  sniffEntry('no'),
  scoutEntry('blocked'),
  scoutEntry('clear'),
  scoutRowEntry,
  revengeEntry,
];

export const packD: GalleryPack = { id: 'D', entries: fxV2Entries, silhouetteUnits: [], domEntries: [] };
