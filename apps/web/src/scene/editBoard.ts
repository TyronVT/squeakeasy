'use client';
// The burrow editor's board (SPEC §6 /burrow, §9.3 seal animation): the owner's layout drawn in
// `edit` mode, sealing into fog with "Encrypt & seal", and the chain observer view.
// CONTRACT (written first; the fog work fills in the bodies). M5 adds input on top.
// P4 (PIVOT §2.2): `setPieces` draws a v2 layout, hazards and guard mice through scene/pieces.ts;
// `setLayout(lanes, trapTypes)` still draws the v1 look (P6: the tutorial moved to `setPieces`).
//
// The seal is a user-triggered runtime animation (not part of a seekable replay), so it may use
// calls for sounds, particles and the chip launch.
import { Container } from 'pixi.js';
import gsap from 'gsap';
import { COLUMNS, type Lane, type Layout } from '@squeakeasy/rules';
import { FORKS, type Layout as PieceLayout, type PlacedKind } from '@squeakeasy/rules/v2';
import type { ArtKit, PartSprite } from '@/art/ArtKit';
import type { GuardView, HazardView } from '@/art/v2/contracts';
import { HEX_DIGITS, TRAP_GEO } from '@/art/parts/traps';
import { hashSeed, rng } from '@/art/rng';
import { SealedCell, Trap, type TrapType } from '@/art/Trap';
import { Vault } from '@/art/Vault';
import { sfx } from '@/audio/sfx';
import { FogAmbience, SEAL_CELL, SEAL_CELL_DURATION, sealInTimeline, setSealed } from './fog';
import { cellRect, COLS, floorPoint, GATE_COL, LANES, type Point, type SceneLayout } from './layout';
import { ParticlePool } from './particles';
import { createPiece, guardLanes, isGuardKind, pieceAnchor } from './pieces';
import { contentScale, gateSpots } from './replayStage';
import type { SceneMode, TunnelScene } from './TunnelScene';

export interface SealOptions {
  reducedMotion: boolean;
  /**
   * The handle chip should launch now, from this point (CSS px relative to the canvas element's
   * top-left). The page flies a DOM chip from there to the packed-bits panel.
   */
  onChip?: (from: { x: number; y: number }) => void;
}

// -----------------------------------------------------------------------------
// Pure helpers (unit-tested)
// -----------------------------------------------------------------------------

/** Seal choreography (s from "Encrypt & seal"). SPEC §9.3. */
export const SEAL = {
  /** Traps (and the vault) glow first. */
  glowAt: 0,
  glow: 0.35,
  /** Then the fog rolls in, column by column. */
  fogAt: 0.5,
  colStagger: 0.06,
  /** A softer edge to each column: lanes follow each other by this much. */
  laneStagger: 0.025,
  /** Each column's glyph burst, after its fog starts. */
  burstAfter: 0.16,
  /** Each column's glow dims as its fog arrives. */
  glowOutAfter: 0.05,
  glowOut: 0.35,
  /** Glyph burst particles per column (reduced motion: 3 in total, SPEC §9.6). */
  burstPerCol: 4,
  burstReduced: 3,
} as const;

/** When cell (col, lane) starts sealing. Columns run left→right (landscape) or top→bottom (portrait). */
export function sealCellAt(col: number, lane: number): number {
  return SEAL.fogAt + col * SEAL.colStagger + lane * SEAL.laneStagger;
}

/** When the last padlock has clicked on: the handle chip launches then. */
export const SEAL_CHIP_AT = sealCellAt(COLS - 1, LANES - 1) + SEAL_CELL.padlockAt + SEAL_CELL.padlock;
/** Whole seal length. */
export const SEAL_DURATION = sealCellAt(COLS - 1, LANES - 1) + SEAL_CELL_DURATION;

/** Three short hex pairs per cell, deterministic in (col, lane): the same glyphs as the replay. */
export function glyphsFor(col: number, lane: number): string[] {
  const r = rng(hashSeed(`glyph:${col}:${lane}`));
  const hex = () => Math.floor(r() * 256).toString(16).padStart(2, '0');
  return [hex(), hex(), hex()];
}

/** Fog roll direction: along the column axis. */
export function rollDir(layout: Pick<SceneLayout, 'orientation'>): Point {
  return layout.orientation === 'landscape' ? { x: 1, y: 0 } : { x: 0, y: 1 };
}

/** World-space centre of the whole grid (where the handle chip launches from). */
export function boardCentre(layout: Pick<SceneLayout, 'grid'>): Point {
  const g = layout.grid;
  return { x: g.x + g.w / 2, y: g.y + g.h / 2 };
}

/** World point → canvas CSS px for a camera pose (`cameraRig` position + uniform scale). */
export function worldToCanvas(p: Point, camera: { x: number; y: number; scale: number }): Point {
  return { x: camera.x + p.x * camera.scale, y: camera.y + p.y * camera.scale };
}

/** What one column of the board shows. */
export type DrawSpec =
  | { what: 'trap'; lane: Lane; type: TrapType }
  | { what: 'piece'; lane: Lane; kind: PlacedKind }
  | { what: 'vault'; lane: Lane };

/** A guard mouse is drawn a little larger than its 64 px rig so it reads against a trap cell. */
export const GUARD_SCALE = 1.15;
/** The faint second self a wrapping guard shows on its far lane (lane 1). */
export const WRAP_HINT_ALPHA = 0.32;
/** The hover ghost of the picked piece. */
export const GHOST_ALPHA = 0.42;
/** A placed piece dims to this while the ghost previews a change in its column. */
export const DIM_ALPHA = 0.55;

/** Stable text for a spec: a column whose key changes pops in. */
export function specKey(spec: DrawSpec | null): string {
  if (!spec) return '-';
  switch (spec.what) {
    case 'trap':
      return `trap:${spec.type}:${spec.lane}`;
    case 'piece':
      return `piece:${spec.kind}:${spec.lane}`;
    case 'vault':
      return `vault:${spec.lane}`;
  }
}

/** Columns of a v1 lane layout: a trap of `trapTypes[col]` per fork (`null` leaves it bare), the vault last. */
export function laneSpecs(layout: readonly (Lane | null)[], trapTypes: readonly TrapType[]): (DrawSpec | null)[] {
  return layout.map((lane, col) => {
    if (lane === null) return null;
    return col === GATE_COL ? { what: 'vault', lane } : { what: 'trap', lane, type: trapTypes[col] ?? 'spike' };
  });
}

/** A v2 layout whose vault may not be hidden yet (the tutorial rigs a burrow from scratch). */
export type PieceDraft = Omit<PieceLayout, 'vault'> & { vault: Lane | null };

/** Columns of a v2 layout: a hazard or guard per fork (a bare fork shows nothing), the vault last (none while `null`). */
export function pieceSpecs(layout: PieceDraft): (DrawSpec | null)[] {
  if (layout.forks.length !== FORKS) throw new RangeError(`EditBoard: a layout needs ${FORKS} forks`);
  const forks: (DrawSpec | null)[] = layout.forks.map((f) => (f.kind === 'empty' ? null : { what: 'piece', lane: f.lane, kind: f.kind }));
  return [...forks, layout.vault === null ? null : { what: 'vault', lane: layout.vault }];
}

/** Which columns changed between two draws (none on the first draw, or when `pop` is off). */
export function changedColumns(prev: readonly string[] | null, next: readonly string[], pop = true): boolean[] {
  return next.map((k, col) => pop && prev !== null && prev[col] !== k);
}

// -----------------------------------------------------------------------------
// Board
// -----------------------------------------------------------------------------

interface FogCell {
  col: number;
  lane: Lane;
  /** fog layer; origin = cell centre, scaled to the cell (placement only). */
  holder: Container;
  /** Animated by the seal (its own x/y/scale/alpha). */
  sealed: SealedCell;
  seed: number;
}

type Body = Trap | Vault | HazardView | GuardView;

interface Content {
  col: number;
  lane: Lane;
  spec: DrawSpec;
  /** props layer; origin = floor point (or a guard's anchor), scaled by contentScale (placement only). */
  prop: Container;
  /** The trap, hazard, guard or vault itself (pulsed while glowing). */
  body: Body;
  glow: PartSprite;
  /** A guard on lane 4 also covers lane 1: a faint copy of it stands there (props layer). */
  hint: { prop: Container; body: GuardView } | null;
}

/** The picked palette piece the hover ghost previews in piece mode (`empty` previews a clear). */
export type BoardTool = PlacedKind | 'empty' | null;

const GLOW = {
  /** Glow centre above the floor, and its scale, in content units. */
  trap: { y: -46, sx: 1.35, sy: 0.95 },
  vault: { y: -56, sx: 1.9, sy: 1.6 },
  alpha: 0.8,
} as const;

const key = (col: number, lane: number) => `${col}:${lane}`;

export class EditBoard {
  private readonly kit: ArtKit;
  private readonly layers: { props: Container; fog: Container; fx: Container };
  private readonly cells = new Map<string, FogCell>();
  private contents: Content[] = [];
  private readonly ambience = new FogAmbience();
  private readonly pool: ParticlePool;
  private readonly offLayout: () => void;
  private readonly prevMode: SceneMode;
  private tl: gsap.core.Timeline | null = null;
  /** The chip callback of a seal still running (fired early if the seal is cut short). */
  private pendingChip: (() => void) | null = null;
  private _sealed = false;
  private _observer = false;
  private _reduced = false;
  private destroyed = false;
  /** Spec keys of the last draw (columns that change on the next draw pop in). */
  private lastKeys: string[] | null = null;
  private lastTypes: readonly TrapType[] = [];
  /** `setLayout` (v1 traps) or `setPieces` (v2 hazards and guards). */
  private mode: 'traps' | 'pieces' = 'traps';
  /** The picked piece (piece mode): what the hover ghost shows. */
  private tool: BoardTool = null;
  /** Hover / keyboard-focus preview (M5): a faint ghost of what a tap would place. */
  private hoverCell: { col: number; lane: Lane } | null = null;
  private ghost: { col: number; lane: Lane; key: string; spec: DrawSpec; prop: Container; body: Body } | null = null;

  constructor(readonly scene: TunnelScene) {
    if (!scene.kit) throw new Error('EditBoard: the art kit failed to bake');
    this.kit = scene.kit;
    this.prevMode = scene.mode;
    scene.mode = 'edit';
    this.layers = {
      props: new Container({ label: 'edit.props' }),
      fog: new Container({ label: 'edit.fog' }),
      fx: new Container({ label: 'edit.fx' }),
    };
    scene.props.addChild(this.layers.props);
    scene.fog.addChild(this.layers.fog);
    scene.fx.addChild(this.layers.fx);
    this.pool = new ParticlePool(this.kit, this.layers.fx);

    for (let col = 0; col < COLS; col++) {
      for (let lane = 0 as Lane; lane < LANES; lane = (lane + 1) as Lane) {
        const k = key(col, lane);
        const holder = new Container({ label: `edit.fog.${k}` });
        const seed = hashSeed(k);
        const sealed = new SealedCell(this.kit, { glyphs: glyphsFor(col, lane), seed });
        holder.addChild(sealed);
        holder.visible = false;
        this.layers.fog.addChild(holder);
        this.cells.set(k, { col, lane, holder, sealed, seed });
      }
    }
    this.offLayout = scene.onLayout((l) => this.relayout(l));
    if (scene.layout) this.relayout(scene.layout);
  }

  /**
   * Show the owner's layout: armed traps at `layout[0..5]`, the vault door at `layout[6]` (under
   * fog when sealed). Columns whose lane changed since the last call pop in (M5 editor feedback).
   * A `null` lane leaves that column empty (the tutorial rigs a burrow from scratch).
   */
  setLayout(layout: Layout | readonly (Lane | null)[], trapTypes: readonly TrapType[]): void {
    if (layout.length !== COLUMNS) throw new RangeError(`EditBoard: layout needs ${COLUMNS} lanes`);
    const sameTypes = this.lastTypes.length === trapTypes.length && this.lastTypes.every((t, i) => t === trapTypes[i]);
    const pop = this.mode === 'traps' && sameTypes;
    this.mode = 'traps';
    this.lastTypes = [...trapTypes];
    this.draw(laneSpecs(layout, trapTypes), pop);
  }

  /**
   * Show a v2 layout (PIVOT §2.2): each fork's hazard (armed) or guard mouse (idle) through
   * scene/pieces.ts, a guard between its two lanes (`pieceAnchor`) with a faint copy on lane 1
   * when it wraps from lane 4, a bare fork empty, and the vault at the back door. Columns that
   * changed since the last call pop in. A `null` vault leaves the back door empty (the tutorial).
   */
  setPieces(layout: PieceDraft): void {
    const specs = pieceSpecs(layout);
    const pop = this.mode === 'pieces';
    this.mode = 'pieces';
    this.draw(specs, pop);
  }

  /** The palette's pick (piece mode): the hover ghost previews it, or a clear for `empty`. */
  setTool(tool: BoardTool): void {
    if (tool === this.tool) return;
    this.tool = tool;
    this.syncGhost();
  }

  private draw(specs: readonly (DrawSpec | null)[], pop: boolean): void {
    const keys = specs.map(specKey);
    const changed = changedColumns(this.lastKeys, keys, pop);
    this.lastKeys = keys;
    this.clearContents();
    specs.forEach((spec, col) => {
      if (!spec) return;
      const prop = new Container({ label: `edit.cell.${key(col, spec.lane)}` });
      const glow = this.kit.sprite('fog.glow');
      const g = spec.what === 'vault' ? GLOW.vault : GLOW.trap;
      glow.position.set(0, g.y);
      glow.scale.set(g.sx, g.sy);
      glow.blendMode = 'add';
      glow.alpha = 0;
      glow.visible = false;
      const body = this.makeBody(spec);
      prop.addChild(glow, body);
      this.layers.props.addChild(prop);
      let hint: Content['hint'] = null;
      if (spec.what === 'piece' && isGuardKind(spec.kind) && guardLanes(spec.lane)[1] < spec.lane) {
        const hp = new Container({ label: `edit.wrap.${col}` });
        const hb = createPiece(this.kit, spec.kind).view as GuardView;
        this.applyReduced(hb);
        hp.alpha = WRAP_HINT_ALPHA;
        hp.addChild(hb);
        this.layers.props.addChild(hp);
        hint = { prop: hp, body: hb };
      }
      this.contents.push({ col, lane: spec.lane, spec, prop, body, glow, hint });
    });
    if (this.scene.layout) this.relayout(this.scene.layout);
    this.applyStatic();
    this.clearGhost();
    this.syncGhost();
    if (!this._observer) for (const c of this.contents) if (changed[c.col]) this.popIn(c);
  }

  private makeBody(spec: DrawSpec): Body {
    switch (spec.what) {
      case 'vault': {
        const v = new Vault(this.kit);
        v.reducedMotion = this._reduced;
        return v;
      }
      case 'trap':
        return new Trap(this.kit, spec.type);
      case 'piece': {
        const view = createPiece(this.kit, spec.kind).view;
        this.applyReduced(view);
        return view;
      }
    }
  }

  /** Vaults and guard mice pause their idle loops under reduced motion (SPEC §9.6). */
  private applyReduced(body: Body): void {
    if ('reducedMotion' in body) (body as { reducedMotion: boolean }).reducedMotion = this._reduced;
  }

  /**
   * Instant sealed look (fog over the owner's traps), no animation: a slot that is already sealed
   * on chain, or "Discard changes" back to the sealed layout.
   */
  showSealed(): void {
    this.stopSeal(false);
    this._sealed = true;
    this.applyStatic();
  }

  /**
   * Hover or keyboard-focus preview (SPEC §8.3 "hover highlight"): a faint ghost of the column's
   * trap (or the vault, on the back door) in the pointed cell. Owner view only; null clears it.
   */
  setHover(cell: { col: number; lane: number } | null): void {
    const next = cell && cell.col >= 0 && cell.col < COLS && cell.lane >= 0 && cell.lane < LANES ? { col: cell.col, lane: cell.lane as Lane } : null;
    const cur = this.hoverCell;
    if (next?.col === cur?.col && next?.lane === cur?.lane) return;
    this.hoverCell = next;
    this.syncGhost();
  }

  get sealed(): boolean {
    return this._sealed;
  }

  /** A seal animation is running. */
  get sealing(): boolean {
    return this.tl !== null;
  }

  /**
   * "Encrypt & seal" (SPEC §9.3, the demo's opening shot): traps glow, fog rolls in column by
   * column (60 ms stagger), glyph burst, padlocks click on (pop in 120 ms each), and a handle chip
   * launches toward the packed-bits panel (`onChip`). The returned timeline is already playing.
   */
  seal(opts: SealOptions): gsap.core.Timeline {
    this.stopSeal(false);
    this._sealed = true;
    this.syncGhost();
    const reduced = opts.reducedMotion;
    this.reducedMotion = reduced;
    const layout = this.scene.layout;
    const dir = layout ? rollDir(layout) : { x: 1, y: 0 };

    // Start from the open owner view (fog hidden, glows off).
    this.ambience.destroy();
    for (const c of this.cells.values()) {
      c.holder.visible = this._observer;
      if (this._observer) setSealed(c.sealed);
    }
    const tl = gsap.timeline({
      onComplete: () => {
        if (this.tl !== tl) return;
        this.tl = null;
        this.finishSeal();
      },
    });
    this.tl = tl;

    if (!this._observer) {
      // 1. The traps glow (warm, about the traps; never cipher teal).
      for (const c of this.contents) this.addGlow(tl, c, reduced);

      // 2. Fog rolls in column by column; padlocks click on.
      for (const c of this.cells.values()) {
        c.holder.visible = true;
        c.sealed.visible = false;
        tl.add(sealInTimeline(c.sealed, { reducedMotion: reduced, dir }), sealCellAt(c.col, c.lane));
      }
    }

    // Sounds and glyph bursts, per column.
    tl.call(() => sfx.play('fogWhoosh'), [], SEAL.fogAt);
    for (let col = 0; col < COLS; col++) {
      const at = sealCellAt(col, 0);
      tl.call(() => sfx.play('padlockPop', { rate: 1 + col * 0.035, volume: 0.8 }), [], at + SEAL_CELL.padlockAt);
      if (!reduced) tl.call(() => this.burst(col, SEAL.burstPerCol, false), [], at + SEAL.burstAfter);
    }
    if (reduced) tl.call(() => this.burst(Math.floor(COLS / 2), SEAL.burstReduced, true), [], sealCellAt(3, 0) + SEAL.burstAfter);

    // 3. The handle chip launches once the last padlock is on.
    const chip = () => {
      this.pendingChip = null;
      opts.onChip?.(this.chipPoint());
    };
    this.pendingChip = chip;
    tl.call(chip, [], SEAL_CHIP_AT);
    tl.to({}, { duration: SEAL_DURATION }, 0);
    return tl;
  }

  /** Back to the open owner view (Discard / edit again). Instant. */
  unseal(): void {
    this.stopSeal(false);
    this._sealed = false;
    this.applyStatic();
    this.syncGhost();
  }

  /** Chain observer view: every cell sealed, nothing drawn underneath. */
  get observer(): boolean {
    return this._observer;
  }

  set observer(on: boolean) {
    if (on === this._observer) return;
    this._observer = on;
    // A running seal is cut to its end state (the chip still launches).
    if (this.tl) this.stopSeal(true);
    this.applyStatic();
    this.syncGhost();
  }

  set reducedMotion(on: boolean) {
    this._reduced = on;
    this.ambience.reducedMotion = on;
    for (const c of this.contents) {
      this.applyReduced(c.body);
      if (c.hint) this.applyReduced(c.hint.body);
    }
    if (this.ghost) this.applyReduced(this.ghost.body);
  }

  /** Canvas CSS px of the board centre (the chip's launch point), camera included. */
  chipPoint(): Point {
    const l = this.scene.layout;
    if (!l) return { x: 0, y: 0 };
    const rig = this.scene.cameraRig;
    return worldToCanvas(boardCentre(l), { x: rig.position.x, y: rig.position.y, scale: rig.scale.x });
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.pendingChip = null;
    this.stopSeal(false);
    this.clearGhost();
    this.offLayout();
    this.ambience.destroy();
    this.pool.destroy();
    this.clearContents();
    for (const c of this.cells.values()) {
      gsap.killTweensOf([c.sealed, c.sealed.scale, c.sealed.padlock, c.sealed.padlock.scale, ...c.sealed.glyphs]);
    }
    this.cells.clear();
    for (const layer of Object.values(this.layers)) {
      layer.parent?.removeChild(layer);
      layer.destroy({ children: true });
    }
    this.scene.mode = this.prevMode;
  }

  // ---------------------------------------------------------------------------
  // Internals
  // ---------------------------------------------------------------------------

  /** Kill a running seal. `complete`: fire its chip (if not yet) and land in the sealed look. */
  private stopSeal(complete: boolean): void {
    const tl = this.tl;
    this.tl = null;
    if (tl) tl.kill();
    const chip = this.pendingChip;
    this.pendingChip = null;
    for (const c of this.contents) this.restGlow(c);
    if (complete) {
      this.finishSeal();
      chip?.();
    }
  }

  /** Sealed look on every cell, drifting. */
  private finishSeal(): void {
    if (this.destroyed) return;
    this.applyStatic();
    this.syncGhost();
  }

  /** Instant state from (sealed, observer). */
  private applyStatic(): void {
    if (this.tl) return; // the seal owns the look while it runs
    const fog = this._observer || this._sealed;
    for (const c of this.contents) {
      c.prop.visible = !this._observer;
      if (c.hint) c.hint.prop.visible = !this._observer;
      this.restGlow(c);
    }
    for (const c of this.cells.values()) {
      c.holder.visible = fog;
      if (fog) {
        setSealed(c.sealed);
        this.ambience.add(c.sealed, c.seed);
      } else {
        this.ambience.remove(c.sealed);
      }
    }
  }

  private addGlow(tl: gsap.core.Timeline, c: Content, reduced: boolean): void {
    const g = c.glow;
    const base = c.col === GATE_COL ? GLOW.vault : GLOW.trap;
    tl.set(g, { visible: true, alpha: 0 }, SEAL.glowAt);
    tl.to(g, { alpha: GLOW.alpha, duration: SEAL.glow, ease: 'power2.out' }, SEAL.glowAt);
    if (!reduced) {
      tl.fromTo(
        g.scale,
        { x: base.sx * 0.55, y: base.sy * 0.55 },
        { x: base.sx, y: base.sy, duration: SEAL.glow + 0.1, ease: 'back.out(2)' },
        SEAL.glowAt,
      );
      // A small proud swell of the trap itself.
      tl.to(c.body.scale, { x: 1.07, y: 1.07, duration: 0.14, ease: 'power2.out', yoyo: true, repeat: 1 }, SEAL.glowAt + 0.08);
    }
    const out = sealCellAt(c.col, c.lane) + SEAL.glowOutAfter;
    tl.to(g, { alpha: 0, duration: SEAL.glowOut, ease: 'power1.in' }, out);
    tl.set(g, { visible: false }, out + SEAL.glowOut);
  }

  private restGlow(c: Content): void {
    gsap.killTweensOf([c.glow, c.glow.scale, c.body, c.body.scale]);
    const base = c.col === GATE_COL ? GLOW.vault : GLOW.trap;
    c.glow.alpha = 0;
    c.glow.visible = false;
    c.glow.scale.set(base.sx, base.sy);
    c.body.scale.set(1);
    c.body.alpha = 1;
  }

  /** Teal glyphs puffing up out of a column as its fog lands (fire-and-forget particles). */
  private burst(col: number, n: number, reduced: boolean): void {
    const l = this.scene.layout;
    if (!l || this.destroyed) return;
    const top = cellRect(l, col, 0);
    const bottom = cellRect(l, col, LANES - 1);
    const x0 = Math.min(top.x, bottom.x);
    const y0 = Math.min(top.y, bottom.y);
    const w = Math.max(top.x + top.w, bottom.x + bottom.w) - x0;
    const h = Math.max(top.y + top.h, bottom.y + bottom.h) - y0;
    const r = rng(hashSeed(`burst:${col}`));
    const k = Math.min(top.w, top.h) / 110;
    const cx = x0 + w / 2;
    for (let i = 0; i < n; i++) {
      const digit = HEX_DIGITS[Math.floor(r() * HEX_DIGITS.length)]!;
      // Spread along the column, puffing up and out of the fog as it lands.
      this.pool.emit(`fog.hex.${digit}`, 1, {
        x: reduced ? cx : x0 + w * (0.2 + r() * 0.6),
        y: y0 + h * ((i + 0.5) / n),
        angle: [-Math.PI * 0.75, -Math.PI * 0.25],
        speed: [90 * k, 160 * k],
        gravity: 60,
        life: [0.5, 0.75],
        scale: [1.15 * Math.max(0.75, k), 0.35],
        spin: [-1.2, 1.2],
        fade: 0.3,
        spread: 8,
        seed: hashSeed(`burst:${col}:${i}`),
        reducedMotion: reduced,
      });
    }
  }

  /** A placed trap (or the vault) pops in: squash-and-settle, or a short fade in reduced motion. */
  private popIn(c: Content): void {
    gsap.killTweensOf([c.body, c.body.scale]);
    if (this._reduced) {
      gsap.fromTo(c.body, { alpha: 0.2 }, { alpha: 1, duration: 0.18, ease: 'none' });
      return;
    }
    gsap.fromTo(c.body.scale, { x: 0.55, y: 0.35 }, { x: 1, y: 1, duration: 0.32, ease: 'back.out(2.6)' });
  }

  /** What a tap on the hovered cell would draw there, or null when it changes nothing visible. */
  private ghostSpec(h: { col: number; lane: Lane }): DrawSpec | null {
    const placed = this.contents.find((c) => c.col === h.col);
    if (h.col === GATE_COL) return placed?.lane === h.lane ? null : { what: 'vault', lane: h.lane };
    if (this.mode === 'traps') return placed?.lane === h.lane ? null : { what: 'trap', lane: h.lane, type: this.lastTypes[h.col] ?? 'spike' };
    const tool = this.tool;
    if (!tool || tool === 'empty') return null;
    if (placed?.spec.what === 'piece' && placed.spec.kind === tool && placed.lane === h.lane) return null;
    return { what: 'piece', lane: h.lane, kind: tool };
  }

  /** Show, move or hide the hover ghost for the current (hover, tool, sealed, observer) state. */
  private syncGhost(): void {
    if (this.destroyed) return;
    const h = this.hoverCell;
    const owner = !this._sealed && !this._observer && this.tl === null;
    const want = owner && h ? this.ghostSpec(h) : null;
    // The empty tag previews a clear: the fork's piece fades further.
    const clearing = owner && h && h.col !== GATE_COL && this.mode === 'pieces' && this.tool === 'empty' ? h.col : -1;
    for (const c of this.contents) {
      const a = c.col === clearing ? DIM_ALPHA * 0.6 : want && h && c.col === h.col ? DIM_ALPHA : 1;
      c.prop.alpha = a;
      if (c.hint) c.hint.prop.alpha = WRAP_HINT_ALPHA * a;
    }
    if (!want || !h) {
      this.clearGhost();
      return;
    }
    const look = want.what === 'trap' ? `trap:${want.type}` : want.what === 'piece' ? `piece:${want.kind}` : 'vault';
    if (!this.ghost || this.ghost.col !== h.col || this.ghost.key !== look) {
      this.clearGhost();
      const prop = new Container({ label: 'edit.ghost' });
      const body = this.makeBody(want);
      prop.alpha = GHOST_ALPHA;
      prop.addChild(body);
      this.layers.props.addChild(prop);
      this.ghost = { col: h.col, lane: h.lane, key: look, spec: want, prop, body };
    }
    this.ghost.lane = h.lane;
    this.ghost.spec = want;
    if (this.scene.layout) this.placeGhost(this.scene.layout);
  }

  /** Floor point (or a guard's anchor) of a spec in column `col`, and its scale. */
  private placement(layout: SceneLayout, col: number, spec: DrawSpec): { x: number; y: number; scale: number } {
    const k = contentScale(layout, col);
    if (spec.what === 'vault') return { ...gateSpots(layout, spec.lane).vault, scale: k };
    if (spec.what === 'trap') return { ...floorPoint(layout, col, spec.lane), scale: k };
    const a = pieceAnchor(layout, col, { kind: spec.kind, lane: spec.lane });
    return { x: a.x, y: a.y, scale: isGuardKind(spec.kind) ? k * GUARD_SCALE : k };
  }

  private placeGhost(layout: SceneLayout): void {
    const g = this.ghost;
    if (!g) return;
    const p = this.placement(layout, g.col, g.spec);
    g.prop.position.set(p.x, p.y);
    g.prop.scale.set(p.scale);
  }

  private stopBody(body: Body): void {
    if (!(body instanceof Vault)) body.stop();
  }

  private clearGhost(): void {
    const g = this.ghost;
    this.ghost = null;
    if (!g) return;
    this.stopBody(g.body);
    g.prop.destroy({ children: true });
  }

  private clearContents(): void {
    for (const c of this.contents) {
      this.restGlow(c);
      this.stopBody(c.body);
      c.prop.destroy({ children: true });
      if (c.hint) {
        c.hint.body.stop();
        c.hint.prop.destroy({ children: true });
      }
    }
    this.contents = [];
  }

  /** Same placement as the replay board (replayStage.relayout). */
  private relayout(layout: SceneLayout): void {
    for (const c of this.cells.values()) {
      const r = cellRect(layout, c.col, c.lane);
      const kf = Math.min(r.w / TRAP_GEO.cellW, r.h / TRAP_GEO.cellH);
      c.holder.position.set(r.x + r.w / 2, r.y + r.h / 2);
      c.holder.scale.set(kf);
      c.sealed.resize(r.w / kf, r.h / kf);
    }
    for (const c of this.contents) {
      const p = this.placement(layout, c.col, c.spec);
      c.prop.position.set(p.x, p.y);
      c.prop.scale.set(p.scale);
      if (c.hint) {
        // The far lane's floor, as big as the guard itself.
        const far = floorPoint(layout, c.col, guardLanes(c.lane)[1]);
        c.hint.prop.position.set(far.x, far.y);
        c.hint.prop.scale.set(p.scale);
      }
    }
    this.placeGhost(layout);
  }
}
