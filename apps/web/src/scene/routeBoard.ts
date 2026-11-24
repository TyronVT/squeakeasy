'use client';
// The raid route picker's board (SPEC §6 /raid, §8.3 route mode): every cell sealed (nothing is
// ever drawn underneath: the raider can't see the defender's layout), ghost paw prints on the
// lanes the player picked, and intel dots from their last raid on this target.
//
// Privacy (SPEC §9.3/§9.4): the board takes only the player's own picks, their intel (lanes
// they walked in columns they reached) and their own sniff answers (PIVOT §2.9: a paid reveal to the
// asker). It has no input that could describe the hidden layout beyond what those answers say.
import { Container, Graphics, Sprite } from 'pixi.js';
import type { Lane } from '@squeakeasy/rules';
import { EMPTY_PICKS, intelPlacements, normalisePicks, type IntelKind, type IntelPlacement, type RoutePicks } from './routePicks';
import { GATE_COL, hintKey, type HintMark, type SniffHints } from './sniffHints';
import type { ArtKit } from '@/art/ArtKit';
import { ScoutMarker, SniffPuff } from '@/art/v2/fx';
import { TRAP_GEO } from '@/art/parts/traps';
import { hashSeed, rng } from '@/art/rng';
import { C } from '@/art/tokens';
import { SealedCell } from '@/art/Trap';
import type { IntelDot } from '@/client/GameClient';
import { FOG, FogAmbience } from './fog';
import { cellRect, COLS, LANES, type SceneLayout } from './layout';
import type { SceneMode, TunnelScene } from './TunnelScene';

// -----------------------------------------------------------------------------
// Pure helpers (unit-tested)
// -----------------------------------------------------------------------------

export {
  completeRoute,
  EMPTY_PICKS,
  intelPlacements,
  intelWords,
  normalisePicks,
  pickedCount,
  pickLane,
  randomRoute,
  type IntelInput,
  type IntelKind,
  type IntelPlacement,
  type RoutePicks,
} from './routePicks';

export type IntelGlyph = 'bang' | 'cross' | 'check' | 'shield';

/**
 * Dot look: red with a "!" or ✕ = bad, green with a shield = countered (a piece is there, your lead
 * beat it), teal with a check = clear (SPEC §8.3; icons, not just colour).
 */
export function intelLook(kind: IntelKind): { fill: number; glyph: IntelGlyph } {
  switch (kind) {
    case 'trapped':
      return { fill: C.trapRed, glyph: 'bang' };
    case 'countered':
      return { fill: C.good, glyph: 'shield' };
    case 'noVault':
      return { fill: C.trapRed, glyph: 'cross' };
    case 'clear':
    case 'vault':
      return { fill: C.cipher, glyph: 'check' };
  }
}

/**
 * Ghost paw prints on a picked cell, in sealed-cell units (origin = cell centre, 150 × 110 box):
 * a short trail under the padlock, alternating left and right paws.
 */
export const PRINT_TRAIL: readonly { x: number; y: number }[] = [
  { x: -36, y: 33 },
  { x: -12, y: 25 },
  { x: 12, y: 33 },
  { x: 36, y: 25 },
];

/** Three short hex pairs per cell, deterministic in (col, lane): the same glyphs as the replay. */
export function glyphsFor(col: number, lane: number): string[] {
  const r = rng(hashSeed(`glyph:${col}:${lane}`));
  const hex = () => Math.floor(r() * 256).toString(16).padStart(2, '0');
  return [hex(), hex(), hex()];
}

// -----------------------------------------------------------------------------
// Board
// -----------------------------------------------------------------------------

/** Sealed fog alpha on a picked cell: a touch brighter, "your crew will walk here". */
const PICKED_FOG = 0.78;
/** Ghost paw print alpha ("softly"). */
const PRINT_ALPHA = 0.55;
/** Intel dot radius (content units). */
const DOT_R = 15;

interface Cell {
  col: number;
  lane: Lane;
  /** fog layer; origin = cell centre, scaled to the cell (placement only). */
  holder: Container;
  sealed: SealedCell;
  /** Inside the fog holder, above the sealed cell. */
  prints: Container;
  /** fx layer; origin = the cell's top corner, scaled by the cell. */
  dot: Container;
}

const key = (col: number, lane: number) => `${col}:${lane}`;

/** A scout's mark pinned in a cell's bottom-left corner. */
interface MarkerHint {
  col: number;
  lane: Lane;
  mark: HintMark;
  view: ScoutMarker;
}

/** The vault answer's tag, hung over the top two doors. */
interface VaultTag {
  upper: boolean;
  view: SniffPuff;
}

/** A little heater shield (dot units, origin = dot centre). */
const SHIELD = [0, -9, 7.5, -6, 7, 1.5, 0, 9, -7, 1.5, -7.5, -6];

function drawDot(kind: IntelKind): Graphics {
  const { fill, glyph } = intelLook(kind);
  const g = new Graphics({ label: `intel.${kind}` });
  // Soft drop shadow, body, outline.
  g.circle(0, 2.5, DOT_R + 1).fill({ color: C.outline, alpha: 0.35 });
  g.circle(0, 0, DOT_R).fill(fill).stroke({ width: 3, color: C.outline });
  const ink = glyph === 'check' || glyph === 'shield' ? C.outline : C.uiPaper;
  if (glyph === 'bang') {
    g.roundRect(-2.6, -9.5, 5.2, 12, 2.6).fill(ink);
    g.circle(0, 7, 2.9).fill(ink);
  } else if (glyph === 'cross') {
    g.moveTo(-6, -6).lineTo(6, 6).moveTo(6, -6).lineTo(-6, 6).stroke({ width: 4.2, color: ink, cap: 'round' });
  } else if (glyph === 'shield') {
    g.poly(SHIELD, true).fill(C.uiPaper).stroke({ width: 2.6, color: ink, join: 'round' });
  } else {
    g.moveTo(-6.5, 0.5).lineTo(-2, 5.5).lineTo(7, -5.5).stroke({ width: 4.2, color: ink, cap: 'round', join: 'round' });
  }
  return g;
}

export class RouteBoard {
  private readonly kit: ArtKit;
  private readonly layers: { fog: Container; fx: Container; hints: Container };
  private readonly cells = new Map<string, Cell>();
  private readonly ambience = new FogAmbience();
  private readonly offLayout: () => void;
  private readonly prevMode: SceneMode;
  private readonly prevFit: boolean;
  private picks: (Lane | null)[] = [...EMPTY_PICKS];
  private intel: IntelPlacement[] = [];
  private readonly markers = new Map<string, MarkerHint>();
  private vaultTag: VaultTag | null = null;
  /** After the first `setHints`, new hints play their FX; the first batch is pinned up still. */
  private hintsPrimed = false;
  private reduced = false;
  private destroyed = false;

  constructor(readonly scene: TunnelScene) {
    if (!scene.kit) throw new Error('RouteBoard: the art kit failed to bake');
    this.kit = scene.kit;
    this.prevMode = scene.mode;
    this.prevFit = scene.cameraFit;
    scene.mode = 'route';
    this.layers = {
      fog: new Container({ label: 'route.fog' }),
      fx: new Container({ label: 'route.fx' }),
      hints: new Container({ label: 'route.hints' }),
    };
    scene.fog.addChild(this.layers.fog);
    scene.fx.addChild(this.layers.fx, this.layers.hints);

    for (let col = 0; col < COLS; col++) {
      for (let lane = 0 as Lane; lane < LANES; lane = (lane + 1) as Lane) {
        const k = key(col, lane);
        const holder = new Container({ label: `route.fog.${k}` });
        const seed = hashSeed(k);
        const sealed = new SealedCell(this.kit, { glyphs: glyphsFor(col, lane), seed });
        const prints = new Container({ label: `route.prints.${k}` });
        for (const p of PRINT_TRAIL) {
          // Plain sprite of the baked part: no boil (the trail is static), one shared texture.
          const tex = this.kit.texture('route.paw');
          const paw = new Sprite({ texture: tex, anchor: tex.defaultAnchor ?? 0.5 });
          paw.position.set(p.x, p.y);
          paw.rotation = Math.PI / 2; // toes point along the floor, the way the crew walks
          prints.addChild(paw);
        }
        prints.alpha = PRINT_ALPHA;
        prints.visible = false;
        holder.addChild(sealed, prints);
        this.layers.fog.addChild(holder);
        this.ambience.add(sealed, hashSeed(`drift:${k}`));

        const dot = new Container({ label: `route.dot.${k}` });
        dot.visible = false;
        this.layers.fx.addChild(dot);
        this.cells.set(k, { col, lane, holder, sealed, prints, dot });
      }
    }
    // Fit the whole board in view (portrait worlds are taller than the screen).
    scene.cameraFit = true;
    this.offLayout = scene.onLayout((l) => this.relayout(l));
    if (scene.layout) this.relayout(scene.layout);
  }

  /** Show ghost paw prints on the picked lanes. */
  setPicks(picks: RoutePicks): void {
    if (this.destroyed) return;
    this.picks = normalisePicks(picks);
    for (const c of this.cells.values()) {
      const on = this.picks[c.col] === c.lane;
      c.prints.visible = on;
      c.sealed.fog.alpha = on ? PICKED_FOG : FOG.alpha;
    }
  }

  /** Intel dots from the player's last raid on this target (their own walked lanes only). */
  setIntel(intel: readonly IntelDot[]): void {
    if (this.destroyed) return;
    this.intel = intelPlacements(intel);
    for (const c of this.cells.values()) {
      for (const ch of c.dot.removeChildren()) ch.destroy();
      c.dot.visible = false;
    }
    for (const p of this.intel) {
      const c = this.cells.get(key(p.col, p.lane));
      if (!c) continue;
      c.dot.addChild(drawDot(p.kind));
      c.dot.visible = true;
    }
  }

  /**
   * The player's own sniff answers as FX on the board: a stop sign or a chalk tick on each fork a
   * scout walked, and the vault question's yes / no tag over the top two doors. Hints that are new
   * since the last call play (the answer just came in); the first batch is pinned up still.
   */
  setHints(hints: SniffHints): void {
    if (this.destroyed) return;
    const play = this.hintsPrimed;
    this.hintsPrimed = true;
    const want = new Map(hints.scouts.map((h) => [hintKey(h.col, h.lane), h]));
    for (const [k, m] of this.markers) {
      if (want.get(k)?.mark === m.mark) continue;
      m.view.destroy();
      this.markers.delete(k);
    }
    for (const [k, h] of want) {
      if (this.markers.has(k) || !this.cells.has(key(h.col, h.lane))) continue;
      const view = new ScoutMarker(this.kit);
      this.layers.hints.addChild(view);
      this.markers.set(k, { col: h.col, lane: h.lane, mark: h.mark, view });
      if (play) view.play(h.mark, { reducedMotion: this.reduced });
      else view.show(h.mark);
    }
    if (this.vaultTag && this.vaultTag.upper !== hints.vault?.upper) {
      this.vaultTag.view.destroy();
      this.vaultTag = null;
    }
    if (hints.vault && !this.vaultTag) {
      const view = new SniffPuff(this.kit);
      this.layers.hints.addChild(view);
      this.vaultTag = { upper: hints.vault.upper, view };
      if (play) view.play(hints.vault.upper ? 'yes' : 'no', { reducedMotion: this.reduced });
      else view.show(hints.vault.upper ? 'yes' : 'no');
    }
    if (this.scene.layout) this.relayout(this.scene.layout);
  }

  /** Hints on the board now (tests). */
  get hintCount(): number {
    return this.markers.size + (this.vaultTag ? 1 : 0);
  }

  set reducedMotion(on: boolean) {
    this.ambience.reducedMotion = on;
    this.reduced = on;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.offLayout();
    this.ambience.destroy();
    this.cells.clear();
    this.markers.clear();
    this.vaultTag = null;
    for (const layer of Object.values(this.layers)) {
      layer.parent?.removeChild(layer);
      layer.destroy({ children: true });
    }
    this.scene.cameraFit = this.prevFit;
    this.scene.mode = this.prevMode;
  }

  private relayout(layout: SceneLayout): void {
    for (const c of this.cells.values()) {
      const r = cellRect(layout, c.col, c.lane);
      const kf = Math.min(r.w / TRAP_GEO.cellW, r.h / TRAP_GEO.cellH);
      c.holder.position.set(r.x + r.w / 2, r.y + r.h / 2);
      c.holder.scale.set(kf);
      c.sealed.resize(r.w / kf, r.h / kf);


      // Dot in the cell's top-right corner, clear of the padlock.
      const kd = Math.max(0.55, Math.min(1.2, Math.min(r.w, r.h) / 110));
      const inset = (DOT_R + 6) * kd;
      c.dot.position.set(r.x + r.w - inset, r.y + inset);
      c.dot.scale.set(kd);
    }
    // Scout marks: pinned in the cell's bottom-left corner, clear of the padlock and the intel dot.
    for (const m of this.markers.values()) {
      const r = cellRect(layout, m.col, m.lane);
      const k = Math.max(0.55, Math.min(1.2, Math.min(r.w, r.h) / 110));
      m.view.position.set(r.x + 20 * k, r.y + r.h - 8 * k);
      m.view.scale.set(k);
    }
    // The vault tag hangs over the line between the top two doors (yes: it's up here; no: it isn't).
    if (this.vaultTag) {
      const a = cellRect(layout, GATE_COL, 0);
      const b = cellRect(layout, GATE_COL, 1);
      const k = Math.max(0.7, Math.min(1.4, Math.min(a.w, a.h) / 90));
      this.vaultTag.view.position.set(a.x + a.w / 2, (a.y + a.h + b.y) / 2 + 27 * k);
      this.vaultTag.view.scale.set(k);
    }
  }
}
