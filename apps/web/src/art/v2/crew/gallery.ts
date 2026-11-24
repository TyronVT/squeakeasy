'use client';
// Pack C (crew gear and scout mouse) gallery entries. Owned by pack C; listed in art/v2/gallery.ts.
import { Container, Graphics } from 'pixi.js';
import type { ArtKit } from '@/art/ArtKit';
import type { Mouse } from '@/art/Mouse';
import { Pen } from '@/art/pen';
import { C } from '@/art/tokens';
import {
  CREW_GEAR_STATES,
  ELEMENT_LABEL,
  scoutResultFromMask,
  type CrewGearState,
  type Element,
  type GalleryEntry,
  type GalleryPack,
  type ScoutMark,
  type SilhouetteUnit,
} from '@/art/v2/contracts';
import type { GalleryCtx, GalleryItem } from '@/dev/gallery/types';
import { createCrewMouse, type EquippedGear } from './CrewGear';
import { ScoutMouse } from './ScoutMouse';
import { SCOUT_RUN } from './scoutPlan';

/** Gallery order: plain first, then the three elements. */
export const CREW_ELEMENTS = ['plain', 'ember', 'frost', 'iron'] as const satisfies readonly Element[];

const GEAR_SECTION = 'Crew gear';
const SCOUT_SECTION = 'Scout';
const W = 220;
const H = 160;
const SCALE = 1.4;

const WEAPON_LABEL: Record<Element, string> = {
  plain: 'cloth cap',
  ember: 'torch',
  frost: 'ice spear',
  iron: 'iron shield',
};

const STATE_LABEL: Record<CrewGearState, string> = { idle: 'idle', use: 'use (counter)', hurt: 'hurt' };

function label(el: Element, what: string): string {
  return `${ELEMENT_LABEL[el]} · ${WEAPON_LABEL[el]} · ${what}`;
}

/** A soft ground shadow under the feet, drawn once. */
function shadow(rx: number): Graphics {
  const g = new Graphics({ label: 'shadow' });
  new Pen(g, 0, () => 0.5).ellipse(0, 0, rx, 4.5, { fill: { color: C.outline, alpha: 0.14 }, outline: 0, rigid: true });
  return g;
}

/** Keep the mouse's idle loops in step with the gallery's reduced-motion toggle. */
function syncReducedMotion(ctx: GalleryCtx, m: Mouse): () => void {
  const sync = () => {
    if (!m.destroyed && m.reducedMotion !== ctx.settings.reducedMotion) m.reducedMotion = ctx.settings.reducedMotion;
  };
  sync();
  ctx.ticker.add(sync);
  return () => void ctx.ticker.remove(sync);
}

interface CrewStage {
  view: Container;
  mouse: Mouse;
  gear: EquippedGear;
  done(): void;
}

function crewStage(ctx: GalleryCtx, el: Element): CrewStage {
  const view = new Container({ label: `gallery-crew-${el}` });
  // The mouse sits in a wrapper so its knockback moves inside the slot.
  const wrap = new Container({ label: 'wrap' });
  wrap.scale.set(SCALE);
  const { mouse, gear } = createCrewMouse(ctx.kit, el);
  wrap.addChild(mouse);
  view.addChild(shadow(26), wrap);
  const unsync = syncReducedMotion(ctx, mouse);
  return {
    view,
    mouse,
    gear,
    done() {
      unsync();
      gear.stop();
      mouse.restore();
    },
  };
}

function staticEntry(el: Element, state: CrewGearState): GalleryEntry {
  return {
    id: `crew-${el}-${state}`,
    section: GEAR_SECTION,
    label: label(el, STATE_LABEL[state]),
    width: W,
    height: H,
    create(ctx): GalleryItem {
      const s = crewStage(ctx, el);
      s.gear.setState(state);
      if (state === 'hurt') s.mouse.setFace('panic');
      if (state === 'use') s.mouse.setFace('happy');
      return { view: s.view, destroy: () => s.done() };
    },
  };
}

function liveEntry(el: Element): GalleryEntry {
  return {
    id: `crew-${el}-live`,
    section: GEAR_SECTION,
    label: label(el, 'live'),
    width: W,
    height: H,
    create(ctx): GalleryItem {
      const s = crewStage(ctx, el);
      // Read the toggle at action time (SPEC §9.6).
      const opts = () => {
        s.mouse.reducedMotion = ctx.settings.reducedMotion;
        return { reducedMotion: ctx.settings.reducedMotion };
      };
      return {
        view: s.view,
        actions: [
          {
            label: 'Use',
            run() {
              const o = opts();
              s.mouse.restore();
              s.gear.stop();
              s.gear.use(o);
            },
          },
          {
            label: 'Hurt',
            run() {
              const o = opts();
              s.mouse.restore();
              s.gear.stop();
              s.mouse.hurt(1);
              s.gear.hurt(1, o);
            },
          },
          {
            label: 'Reset',
            run() {
              s.mouse.restore();
              s.gear.setState('idle');
            },
          },
        ],
        destroy: () => s.done(),
      };
    },
  };
}

// ---------------------------------------------------------------- scout

const SCOUT_W = 520;
const SCOUT_H = 170;
const FORK_XS = [-150, -10, 130] as const;
/** Lane floor above the slot's ground point, so the hops and ticks fit. */
const LANE_Y = -6;
const POST_H = 50;
const SCOUT_VIEW_SCALE = 1.3;

/** The lane guide: a floor strip and three numbered fork posts, drawn once. */
function laneGuide(): Graphics {
  const g = new Graphics({ label: 'lane-guide' });
  const pen = new Pen(g, 0, () => 0.5);
  pen.capsule(0, LANE_Y + 3, SCOUT_W - 30, 7, { fill: C.laneFloor, outline: 2 });
  FORK_XS.forEach((x, i) => {
    pen.roundRect(x - 2.5, LANE_Y - POST_H, 5, POST_H + 2, 2, { fill: C.root, outline: 2 });
    pen.circle(x, LANE_Y - POST_H, 9, { fill: C.uiPaper, outline: 2 });
    for (let k = 0; k <= i; k++) pen.dot(x + (k - i / 2) * 4.5, LANE_Y - POST_H, 1.6, C.uiInk);
  });
  return g;
}

/** Placeholder answer tick over a fork post (pack D's marker replaces it in P4): ✓ clear, ✗ blocked. */
function tick(mark: ScoutMark): Graphics {
  const g = new Graphics({ label: `tick-${mark}` });
  const pen = new Pen(g, 0, () => 0.5);
  pen.circle(0, 0, 9, { fill: C.uiPaper, outline: 2 });
  if (mark === 'clear') {
    pen.line([-4.5, 0, -1.2, 3.5, 4.5, -3.5], { width: 2.6, color: C.good, rigid: true });
  } else {
    pen.line([-3.8, -3.8, 3.8, 3.8], { width: 2.6, color: C.bad, rigid: true });
    pen.line([3.8, -3.8, -3.8, 3.8], { width: 2.6, color: C.bad, rigid: true });
  }
  g.visible = false;
  return g;
}

const scoutRunEntry: GalleryEntry = {
  id: 'scout-run',
  section: SCOUT_SECTION,
  label: 'Scout · runs a lane through three forks',
  width: SCOUT_W,
  height: SCOUT_H,
  create(ctx): GalleryItem {
    const view = new Container({ label: 'gallery-scout-run' });
    view.addChild(laneGuide());
    const ticks = FORK_XS.map((x) => {
      const pair = { clear: tick('clear'), blocked: tick('blocked') } satisfies Record<ScoutMark, Graphics>;
      for (const t of Object.values(pair)) {
        t.position.set(x, LANE_Y - POST_H - 22);
        view.addChild(t);
      }
      return pair;
    });
    const hideTicks = () => {
      for (const p of ticks) p.clear.visible = p.blocked.visible = false;
    };
    // The scout lives in a scaled layer: lane x in that layer's space.
    const layer = view.addChild(new Container({ label: 'scout-layer' }));
    layer.scale.set(SCOUT_VIEW_SCALE);
    const scout = layer.addChild(new ScoutMouse(ctx.kit));
    const forkXs = FORK_XS.map((x) => x / SCOUT_VIEW_SCALE) as unknown as [number, number, number];
    const y = LANE_Y / SCOUT_VIEW_SCALE;
    scout.position.set(forkXs[0] - SCOUT_RUN.lead, y);

    const runWith = (mask: number) => () => {
      hideTicks();
      scout.run({
        forkXs,
        y,
        result: scoutResultFromMask(mask),
        reducedMotion: ctx.settings.reducedMotion,
        onFork: (i, mark) => {
          const p = ticks[i];
          if (p) p[mark].visible = true;
        },
      });
    };
    return {
      view,
      actions: [
        { label: 'Run: clear, blocked, clear', run: runWith(0b010) },
        { label: 'Run: all clear', run: runWith(0b000) },
        { label: 'Run: all blocked', run: runWith(0b111) },
        {
          label: 'Reset',
          run() {
            hideTicks();
            scout.reset();
          },
        },
      ],
      destroy: () => scout.stop(),
    };
  },
};

// ---------------------------------------------------------------- pack

const entries: GalleryEntry[] = [
  ...CREW_ELEMENTS.flatMap((el) => [...CREW_GEAR_STATES.map((st) => staticEntry(el, st)), liveEntry(el)]),
  scoutRunEntry,
];

/** Crew mice at rest for the 32 px check (reduced motion zeroes the breathe, so the pose is deterministic). */
const silhouetteUnits: SilhouetteUnit[] = [
  ...CREW_ELEMENTS.map(
    (el): SilhouetteUnit => ({
      id: `crew-${el}`,
      label: `${ELEMENT_LABEL[el]} crew`,
      create(kit: ArtKit) {
        const { mouse, gear } = createCrewMouse(kit, el);
        mouse.reducedMotion = true;
        gear.setState('idle'); // re-apply now the breathe is zeroed: no bob
        return mouse;
      },
    }),
  ),
  { id: 'scout-runner', label: 'Scout', create: (kit: ArtKit) => new ScoutMouse(kit) },
];

export const packC: GalleryPack = { id: 'C', entries, silhouetteUnits, domEntries: [] };
