'use client';
import { Container, Graphics } from 'pixi.js';
import gsap from 'gsap';
import { Squad, type Pt } from '@/art/Squad';
import { C } from '@/art/tokens';
import type { GalleryAction, GalleryCtx, GalleryEntry, SilhouetteUnit } from '@/dev/gallery/types';

/** Tracks tweens per gallery item so destroy() kills exactly what the item started. */
class Tweens {
  private readonly list = new Set<gsap.core.Animation>();

  add<T extends gsap.core.Animation>(a: T): T {
    this.list.add(a);
    a.eventCallback('onComplete', () => this.list.delete(a));
    return a;
  }

  kill(): void {
    for (const a of this.list) a.kill();
    this.list.clear();
  }
}

const SPEED = 160; // px/s, about one landscape cell per `enter` beat
const HOME: Pt = { x: -110, y: 0 };
const WALK_X = 150;
const STEP_H = 34;
/** Path with a step up and back down; starts at HOME so the squad sets off without a U-turn. */
const PATH: Pt[] = [
  { x: HOME.x, y: 0 },
  { x: -30, y: 0 },
  { x: -30, y: -STEP_H },
  { x: 110, y: -STEP_H },
  { x: 110, y: 0 },
  { x: 215, y: 0 },
];

function guide(): Graphics {
  const g = new Graphics();
  g.moveTo(-250, 0).lineTo(250, 0).stroke({ width: 1, color: C.outline, alpha: 0.18 });
  g.moveTo(PATH[0]!.x, 0);
  for (const p of PATH) g.lineTo(p.x, p.y);
  g.stroke({ width: 2, color: C.outline, alpha: 0.12 });
  return g;
}

function squadEntry(): GalleryEntry {
  return {
    id: 'squad-follow',
    section: 'Squad',
    label: 'Squad · follow-the-leader',
    width: 520,
    height: 170,
    create(ctx: GalleryCtx) {
      const view = new Container({ label: 'squad-follow' });
      view.addChild(guide());
      const squad = view.addChild(new Squad(ctx.kit));
      squad.place(HOME.x, HOME.y, 1);
      const tw = new Tweens();
      let current: gsap.core.Animation | null = null;

      /** Interrupt whatever runs, settle the rig, then start `build()`. */
      const start = (build: () => gsap.core.Animation) => {
        current?.kill();
        squad.restore();
        squad.syncPlan();
        squad.reducedMotion = ctx.settings.reducedMotion;
        current = tw.add(build());
      };

      const actions: GalleryAction[] = [
        {
          label: 'Walk',
          run: () =>
            start(() => {
              const far = squad.leader.x < 0 ? WALK_X : -WALK_X;
              return squad.walkPath([{ x: far, y: 0 }, { x: -far, y: 0 }], SPEED * 1.2);
            }),
        },
        {
          label: 'Path',
          run: () =>
            start(() => {
              // Walk it from whichever end is nearer.
              const l = squad.leader;
              const near = (p: Pt) => Math.hypot(p.x - l.x, p.y - l.y);
              const forward = near(PATH[0]!) <= near(PATH[PATH.length - 1]!);
              return squad.walkPath(forward ? PATH : [...PATH].reverse(), SPEED);
            }),
        },
        { label: 'Celebrate', run: () => start(() => squad.celebrate()) },
        { label: 'Sad', run: () => start(() => squad.sadDroop()) },
        { label: 'Trap hit', run: () => start(() => squad.hurtFront(squad.leader.facing)) },
        {
          label: 'Fall in pit',
          run: () => start(() => squad.fallInPit().call(() => void squad.restore(), undefined, 1.2)),
        },
        {
          label: 'Reset',
          run: () => {
            current?.kill();
            current = null;
            squad.restore();
            squad.place(HOME.x, HOME.y, 1);
          },
        },
      ];

      return { view, actions, destroy: () => tw.kill() };
    },
  };
}

const STRESS_ROWS = 4;
const STRESS_ROW_DY = 46;
const STRESS_SCALE = 0.85;

function stressEntry(): GalleryEntry {
  return {
    id: 'squad-stress',
    section: 'Squad',
    label: 'Squad · stress (4 squads, 16 mice)',
    width: 520,
    height: 250,
    create(ctx: GalleryCtx) {
      const view = new Container({ label: 'squad-stress' });
      const loops: gsap.core.Animation[] = [];
      for (let i = 0; i < STRESS_ROWS; i++) {
        // Back rows first so nearer rows draw over them.
        const row = STRESS_ROWS - 1 - i;
        const squad = view.addChild(new Squad(ctx.kit, { seed: 11 + row }));
        squad.scale.set(STRESS_SCALE);
        squad.position.set(0, -row * STRESS_ROW_DY);
        const x0 = -WALK_X + 20 * row;
        squad.place(x0, 0, 1);
        const leg = (delay: number) => {
          squad.syncPlan();
          squad.reducedMotion = ctx.settings.reducedMotion;
          const far = squad.leader.x < 0 ? WALK_X : -WALK_X;
          // Re-plan each leg from where the squad actually is (keeps the loop seamless).
          const tl = gsap.timeline({ delay, onComplete: () => void (loops[i] = leg(0)) });
          return tl.add(squad.walkPath([{ x: far, y: 0 }], SPEED * (1 + 0.1 * row)));
        };
        loops[i] = leg(row * 0.35);
      }
      return {
        view,
        destroy: () => loops.forEach((l) => l.kill()),
      };
    },
  };
}

export const squadEntries: GalleryEntry[] = [squadEntry(), stressEntry()];
export const squadSilhouetteUnits: SilhouetteUnit[] = [];
