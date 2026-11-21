'use client';
// Gallery cards for SPEC §9.3 encryption visuals (drift, reveal, seal). Owned by the fog work.
import { Container, Graphics } from 'pixi.js';
import gsap from 'gsap';
import type { GalleryCtx, GalleryEntry, GalleryItem, SilhouetteUnit } from '@/dev/gallery/types';
import {
  FogAmbience,
  REVEAL_CONTENT_AT,
  REVEAL_DURATION,
  SEAL_CELL,
  prepareReveal,
  revealTimeline,
  sealInTimeline,
  setSealed,
  type RevealRig,
} from '@/scene/fog';
import type { PartSprite } from '../ArtKit';
import { Pen } from '../pen';
import { C } from '../tokens';
import { TRAP_GEO } from '../parts/traps';
import { SealedCell, Trap, type TrapType } from '../Trap';
import { Vault } from '../Vault';

const SECTION = 'Fog';
const W = 190;
const H = 160;
/** Lift the lane floor off the slot ground (as in the Traps cards). */
const FLOOR = -26;

/** A slice of lane tunnel, floor at y = 0. Drawn once. */
function laneSlice(w = W): Graphics {
  const g = new Graphics({ label: 'lane' });
  const pen = new Pen(g, 0, () => 0.5);
  const top = -TRAP_GEO.laneH;
  pen.roundRect(-w / 2 + 4, top - 12, w - 8, TRAP_GEO.laneH + 12 + 36, 12, { fill: C.laneWall, outline: 0 });
  pen.roundRect(-w / 2 + 10, top, w - 20, TRAP_GEO.laneH, 18, { fill: C.laneFloor, outline: 0 });
  return g;
}

/** One lane cell: a floor (y = FLOOR), content at the floor, and a sealed cell over it. */
function laneCell(ctx: GalleryCtx, content: Container | null, seed: number, glyphs?: string[]) {
  const view = new Container();
  const floor = new Container();
  floor.y = FLOOR;
  floor.addChild(laneSlice());
  if (content) floor.addChild(content);
  const sealed = new SealedCell(ctx.kit, { seed, glyphs });
  sealed.y = TRAP_GEO.cellCy;
  floor.addChild(sealed);
  view.addChild(floor);
  return { view, sealed };
}

// -----------------------------------------------------------------------------
// Drift
// -----------------------------------------------------------------------------

const driftEntry: GalleryEntry = {
  id: 'fog-drift',
  section: SECTION,
  label: 'Sealed cell · drift',
  width: W,
  height: H,
  create(ctx) {
    const { view, sealed } = laneCell(ctx, null, 0x5ea1);
    const ambience = new FogAmbience();
    ambience.reducedMotion = ctx.settings.reducedMotion;
    ambience.add(sealed, 0x5ea1);
    let frozen = false;
    return {
      view,
      actions: [
        {
          label: 'Freeze',
          run() {
            frozen = !frozen;
            ambience.frozen = frozen;
          },
        },
        {
          label: 'Restart',
          run() {
            ambience.reducedMotion = ctx.settings.reducedMotion;
            ambience.add(sealed, 0x5ea1);
          },
        },
      ],
      destroy: () => ambience.destroy(),
    };
  },
};

// -----------------------------------------------------------------------------
// Reveal
// -----------------------------------------------------------------------------

type RevealKind = 'trap' | 'safe' | 'door';

const REVEAL_LABEL: Record<RevealKind, string> = { trap: 'trap', safe: 'safe', door: 'vault door' };

function revealContent(ctx: GalleryCtx, kind: RevealKind, trapType: TrapType): Container {
  if (kind === 'trap') return new Trap(ctx.kit, trapType);
  if (kind === 'door') {
    const v = new Vault(ctx.kit);
    v.scale.set(0.8);
    return v;
  }
  const holder = new Container();
  const mark: PartSprite = ctx.kit.sprite('replay.safe');
  mark.position.set(0, -46);
  mark.scale.set(1.35);
  holder.addChild(mark);
  return holder;
}

/**
 * The cell's true icon fades in at REVEAL_CONTENT_AT (what the replay stage does): seek-safe
 * sets and tweens only, so the card's Scrub / Seek / Reset exercise the reveal's seek-safety.
 */
function revealMaster(rig: RevealRig, content: Container, reduced: boolean): gsap.core.Timeline {
  const master = gsap.timeline({ paused: true });
  // Feet on the lane floor: floor point minus cell centre, in cell units.
  master.add(revealTimeline(rig, { from: { x: 0, y: -TRAP_GEO.cellCy }, reducedMotion: reduced }), 0);
  const base = content.scale.x;
  master.set(content, { visible: true, alpha: 0 }, REVEAL_CONTENT_AT - 0.02);
  master.to(content, { alpha: 1, duration: reduced ? 0.2 : 0.15, ease: 'none' }, REVEAL_CONTENT_AT);
  if (!reduced) {
    master.fromTo(
      content.scale,
      { x: base * 0.7, y: base * 0.7 },
      { x: base, y: base, duration: 0.24, ease: 'back.out(2)', immediateRender: false },
      REVEAL_CONTENT_AT,
    );
  }
  return master;
}

function revealEntry(kind: RevealKind, trapType: TrapType = 'spike'): GalleryEntry {
  return {
    id: `fog-reveal-${kind}`,
    section: SECTION,
    label: `Reveal → ${REVEAL_LABEL[kind]}`,
    width: W,
    height: H,
    create(ctx): GalleryItem {
      const content = revealContent(ctx, kind, trapType);
      content.visible = false;
      const seed = 0x51ed + kind.length * 97;
      const { view, sealed } = laneCell(ctx, content, seed);
      const rig = prepareReveal(ctx.kit, sealed, sealed.parent!, seed);
      const ambience = new FogAmbience();
      ambience.reducedMotion = ctx.settings.reducedMotion;
      ambience.add(sealed, seed);
      let reduced = ctx.settings.reducedMotion;
      let master = revealMaster(rig, content, reduced);
      /** Rebuild when the reduced-motion setting changed since the last build (from sealed). */
      const fresh = () => {
        if (reduced === ctx.settings.reducedMotion) return master;
        master.pause(0);
        master.kill();
        reduced = ctx.settings.reducedMotion;
        ambience.reducedMotion = reduced;
        master = revealMaster(rig, content, reduced);
        return master;
      };
      return {
        view,
        actions: [
          { label: 'Reveal', run: () => void fresh().restart() },
          // Pause mid-wipe (seek with events suppressed, as the replay does).
          { label: 'Scrub', run: () => void fresh().pause().seek(REVEAL_DURATION * 0.4) },
          { label: 'Seek end', run: () => void fresh().pause().seek(master.duration()) },
          { label: 'Reset', run: () => void fresh().pause().seek(0) },
        ],
        destroy() {
          master.kill();
          ambience.destroy();
        },
      };
    },
  };
}

// -----------------------------------------------------------------------------
// Seal (mini board: one row of three cells)
// -----------------------------------------------------------------------------

const SEAL_W = 470;
const SEAL_TYPES: TrapType[] = ['spike', 'trapdoor', 'boulder'];
const SEAL_SCALE = 0.95;

const sealEntry: GalleryEntry = {
  id: 'fog-seal',
  section: SECTION,
  label: 'Encrypt & seal · mini board',
  width: SEAL_W,
  height: H,
  create(ctx): GalleryItem {
    const view = new Container();
    const step = TRAP_GEO.cellW * SEAL_SCALE;
    const cells: { sealed: SealedCell; trap: Trap; glow: PartSprite; seed: number }[] = [];
    const ambience = new FogAmbience();
    SEAL_TYPES.forEach((type, i) => {
      const col = new Container();
      col.position.set((i - 1) * step, FLOOR);
      col.scale.set(SEAL_SCALE);
      const glow = ctx.kit.sprite('fog.glow');
      glow.position.set(0, -46);
      glow.scale.set(1.35, 0.95);
      glow.blendMode = 'add';
      glow.alpha = 0;
      const trap = new Trap(ctx.kit, type);
      const holder = new Container();
      holder.y = TRAP_GEO.cellCy;
      const seed = 0x5ea1 + i * 31;
      const sealed = new SealedCell(ctx.kit, { seed });
      sealed.visible = false;
      holder.addChild(sealed);
      col.addChild(laneSlice(TRAP_GEO.cellW + 14), glow, trap, holder);
      view.addChild(col);
      cells.push({ sealed, trap, glow, seed });
    });
    let tl: gsap.core.Timeline | null = null;
    const reset = () => {
      tl?.kill();
      tl = null;
      ambience.destroy();
      for (const c of cells) {
        gsap.killTweensOf([c.glow, c.glow.scale, c.trap.scale]);
        c.glow.alpha = 0;
        c.glow.scale.set(1.35, 0.95);
        c.trap.scale.set(1);
        setSealed(c.sealed);
        c.sealed.visible = false;
      }
    };
    return {
      view,
      actions: [
        {
          label: 'Seal',
          run() {
            reset();
            const reduced = ctx.settings.reducedMotion;
            ambience.reducedMotion = reduced;
            const t = gsap.timeline({
              onComplete: () => cells.forEach((c) => ambience.add(c.sealed, c.seed)),
            });
            cells.forEach((c, i) => {
              t.to(c.glow, { alpha: 0.95, duration: 0.35, ease: 'power2.out' }, 0);
              if (!reduced) {
                t.fromTo(c.glow.scale, { x: 0.74, y: 0.52 }, { x: 1.35, y: 0.95, duration: 0.45, ease: 'back.out(2)' }, 0);
                t.to(c.trap.scale, { x: 1.07, y: 1.07, duration: 0.14, ease: 'power2.out', yoyo: true, repeat: 1 }, 0.08);
              }
              const at = 0.5 + i * 0.06;
              t.add(sealInTimeline(c.sealed, { reducedMotion: reduced, dir: { x: 1, y: 0 } }), at);
              t.to(c.glow, { alpha: 0, duration: 0.35, ease: 'power1.in' }, at + 0.05);
            });
            t.to({}, { duration: 0.5 + 2 * 0.06 + SEAL_CELL.glyphsAt + SEAL_CELL.glyphs }, 0);
            tl = t;
          },
        },
        { label: 'Unseal', run: reset },
      ],
      destroy() {
        reset();
      },
    };
  },
};

export const fogEntries: GalleryEntry[] = [driftEntry, revealEntry('trap'), revealEntry('safe'), revealEntry('door'), sealEntry];
export const fogSilhouetteUnits: SilhouetteUnit[] = [];
