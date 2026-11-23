'use client';
// The scene side of the replay engine (SPEC §9.2, §9.3): builds the board for one replay and
// hands the compiler finite, seekable timelines for each beat. See `replay/stage.ts`.
//
// Seek-safety rules followed here:
// - every display object is created in `setup()`, hidden; beats only tween them;
// - state changes are zero-length `set`s (they revert when the playhead moves back), never calls;
// - art timelines that use calls internally (Trap.trigger, Vault.open) are wrapped in a
//   rewind guard that snapshots the object tree when the playhead first crosses the beat start
//   and restores it whenever the playhead moves back before it.
import { Container, Text } from 'pixi.js';
import gsap from 'gsap';
import type { Element, ForkPiece, HazardElement, Lane, PlacedKind } from '@squeakeasy/rules/v2';
import { PartSprite, type ArtKit } from '../art/ArtKit';
import { Emote } from '../art/Emote';
import { TRAP_GEO } from '../art/parts/traps';
import { VAULT } from '../art/parts/vault';
import { Squad, SQUAD_STAGGER } from '../art/Squad';
import type { MouseRole } from '../art/Mouse';
import type { GuardView, HazardView } from '../art/v2/contracts';
import { equipCrew, type EquippedGear } from '../art/v2/crew/CrewGear';
import { createElementBurst, type ElementBurst } from '../art/v2/fx/ElementBurst';
import { GuardMouse } from '../art/v2/guards/Guard';
import { forkLooks } from '../replay/looks';
import { SealedCell, Trap } from '../art/Trap';
import { C } from '../art/tokens';
import { Vault } from '../art/Vault';
import { hashSeed, rng } from '../art/rng';
import type { ReplayStage, StagePoint } from '../replay/stage';
import type { ReplayInput, ReplayTrapType } from '../replay/types';
import { cellRect, COLS, FORK_COLS, GATE_COL, LANES, floorPoint, hollowRect, type Point, type Rect, type SceneLayout } from './layout';
import type { CameraPose, SceneMode, TunnelScene } from './TunnelScene';
import { addShake, FOUNTAIN_COINS, SPARKLE_COUNT } from './juice';
import { addBurst, budgeted, ParticlePool } from './particles';
import { FollowCamera } from './camera';
import { FogAmbience, prepareReveal, REVEAL_CONTENT_AT, REVEAL_DURATION, revealTimeline, type RevealRig } from './fog';
import { createPiece, pieceAnchor } from './pieces';

// -----------------------------------------------------------------------------
// Pure helpers (unit-tested)
// -----------------------------------------------------------------------------

/** Width of a 4-mouse squad at scale 1 (3 × 24 px spacing + one mouse), and its height. */
export const SQUAD_SPAN = 118;
export const SQUAD_HEIGHT = 64;
/** Nominal size of a trap (floor-to-ceiling 100) and of the vault arch, at scale 1. */
const TRAP_BOX = { w: 140, h: TRAP_GEO.laneH } as const;
const VAULT_BOX = { w: 124, h: 114 } as const;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Mouse scale so the whole squad fits a fork cell's hollow, in either orientation. */
export function squadScale(layout: SceneLayout): number {
  const h = hollowRect(layout, 0, 0);
  return clamp(Math.min((h.w * 0.95) / SQUAD_SPAN, (h.h * 0.9) / SQUAD_HEIGHT), 0.35, 1);
}

/** Scale of a cell's content (trap or vault) so it fits that cell's hollow. */
export function contentScale(layout: SceneLayout, col: number): number {
  const h = hollowRect(layout, col, 0);
  const box = col === GATE_COL ? VAULT_BOX : TRAP_BOX;
  return clamp(Math.min(h.h / box.h, h.w / box.w), 0.3, 1.3);
}

/**
 * Gate chamber spots: in landscape the vault sits right of centre and the crew stands at the
 * left, so the door (and the rattle, the open) stays in view. Portrait chambers are too narrow:
 * both use the floor centre.
 */
export function gateSpots(layout: SceneLayout, lane: number): { stand: Point; vault: Point } {
  const f = floorPoint(layout, GATE_COL, lane);
  if (layout.orientation !== 'landscape') return { stand: f, vault: f };
  const r = hollowRect(layout, GATE_COL, lane);
  return { stand: { x: r.x + r.w * 0.18, y: f.y }, vault: { x: r.x + r.w * 0.62, y: f.y } };
}

export interface BuildCell {
  col: number;
  lane: Lane;
}

/** A v2 piece the stage draws: a placed kind, or a guard whose element the raider cannot know. */
export type PieceArt = PlacedKind | 'shadowGuard';

/** Everything `setup()` creates for a replay. */
export interface StageBuild {
  /** Raider: every cell sealed. Defender: no fog. */
  fog: boolean;
  /** Generic (v1) trap objects: the raider's plain hits. Hidden until revealed. */
  traps: (BuildCell & { type: ReplayTrapType; visible: boolean })[];
  /**
   * v2 pieces (element hazards, guards). Raider: one per walked cell whose outcome implies it, hidden
   * until revealed. Defender: their whole layout, visible (guards between their two lanes).
   */
  pieces: (BuildCell & { art: PieceArt; visible: boolean })[];
  /** Safe marks (hidden until revealed): walked forks that were clear. */
  safes: BuildCell[];
  /** Element bursts (hidden until played) on walked cells: counters and weak hits. */
  bursts: (BuildCell & { element: HazardElement })[];
  /** Vault doors at the gate, and whether they are visible from the start. */
  doors: { lane: Lane; visible: boolean }[];
  /** Cells that get sparkles and a `+N` badge: clear and countered forks, and the walked gate lane. */
  loot: BuildCell[];
  /** Crew elements, lead order: squad members 0..2 are equipped with them. */
  crew: Element[];
}

/**
 * What to build for a replay (SPEC §9.3). Raider: objects only at walked cells that the plan
 * can open, and only the art (route, crew, outcome) imply (`replay/looks.ts`); nothing at all behind
 * the fog anywhere else. Defender: their own layout, open.
 */
export function stageBuild(input: ReplayInput): StageBuild {
  const { route, layout } = input;
  const defender = input.perspective === 'defender' && layout !== undefined;
  const traps: StageBuild['traps'] = [];
  const pieces: StageBuild['pieces'] = [];
  const safes: BuildCell[] = [];
  const bursts: StageBuild['bursts'] = [];
  const loot: BuildCell[] = [];
  // Raider: `forkLooks` reads only route, crew and outcome. A layout there by mistake is never read.
  const looks = forkLooks(defender ? input : { perspective: 'raider', route, crew: input.crew, outcome: input.outcome });
  for (const look of looks) {
    const cell: BuildCell = { col: look.col, lane: look.lane };
    if (look.burst) bursts.push({ ...cell, element: look.burst });
    if (look.style === 'clear' || look.style === 'counter') loot.push(cell);
    if (defender) {
      if (look.style === 'clear') safes.push(cell);
      continue;
    }
    const show = look.show;
    if (!show) safes.push(cell);
    else if (show.as === 'trap') traps.push({ ...cell, type: input.trapTypes?.[look.col] ?? 'spike', visible: false });
    else pieces.push({ ...cell, art: show.as === 'hazard' ? show.kind : (show.kind ?? 'shadowGuard'), visible: false });
  }
  if (defender) {
    layout.forks.forEach((f, j) => {
      if (j < FORK_COLS && f.kind !== 'empty') pieces.push({ col: j, lane: f.lane, art: f.kind, visible: true });
    });
  }
  const gateLane = route[GATE_COL];
  const doors: StageBuild['doors'] = defender
    ? ([0, 1, 2, 3] as const).map((lane) => ({ lane, visible: true }))
    : gateLane !== undefined
      ? [{ lane: gateLane, visible: false }]
      : [];
  if (gateLane !== undefined) loot.push({ col: GATE_COL, lane: gateLane });
  return { fog: !defender, traps, pieces, safes, bursts, doors, loot, crew: [...input.crew] };
}

/** Rect of a whole column (all four lanes) in world space. */
export function columnRect(layout: SceneLayout, col: number): Rect {
  const a = cellRect(layout, col, 0);
  const b = cellRect(layout, col, LANES - 1);
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

/**
 * Camera pose for a push-in of `amount` toward the gate column: zoom around the column centre,
 * then shift so the column stays on screen (portrait: the gate sits at the bottom).
 */
export function pushPose(layout: SceneLayout, home: CameraPose, amount: number, margin = 8): CameraPose {
  const scale = home.scale * (1 + amount);
  const r = columnRect(layout, GATE_COL);
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  // Keep the column centre where it is on screen at home...
  let x = home.x + home.scale * cx - scale * cx;
  let y = home.y + home.scale * cy - scale * cy;
  const vw = layout.viewport.width;
  const vh = layout.viewport.height;
  // ...without showing past the world edges where the world is big enough...
  const ww = layout.world.width * scale;
  const wh = layout.world.height * scale;
  if (ww >= vw) x = clamp(x, vw - ww, 0);
  if (wh >= vh) y = clamp(y, vh - wh, 0);
  // ...and with the whole gate column in view.
  const fit = (pos: number, start: number, size: number, view: number) => {
    const hi = pos + scale * (start + size);
    if (hi > view - margin) pos -= hi - (view - margin);
    const lo = pos + scale * start;
    if (lo < margin) pos += margin - lo;
    return pos;
  };
  x = fit(x, r.x, r.w, vw);
  y = fit(y, r.y, r.h, vh);
  return { x, y, scale };
}

/** Pixi `fontFamily` for the heading font (`--font-heading`, set by next/font on <html>). */
export function headingFontFamily(): string {
  let v = '';
  try {
    if (typeof document !== 'undefined') v = getComputedStyle(document.body).getPropertyValue('--font-heading').trim();
  } catch {
    v = '';
  }
  return v ? `${v}, system-ui, sans-serif` : 'system-ui, sans-serif';
}

// -----------------------------------------------------------------------------
// Rewind guard
// -----------------------------------------------------------------------------

interface Snap {
  o: Container;
  x: number;
  y: number;
  sx: number;
  sy: number;
  r: number;
  a: number;
  v: boolean;
  part: string | null;
}

function snapshot(root: Container): Snap[] {
  const out: Snap[] = [];
  const walk = (o: Container) => {
    out.push({
      o,
      x: o.x,
      y: o.y,
      sx: o.scale.x,
      sy: o.scale.y,
      r: o.rotation,
      a: o.alpha,
      v: o.visible,
      part: o instanceof PartSprite ? o.part : null,
    });
    for (const ch of o.children) walk(ch);
  };
  walk(root);
  return out;
}

function restoreSnapshot(snaps: readonly Snap[]): void {
  for (const s of snaps) {
    const o = s.o;
    if (o.destroyed) continue;
    o.position.set(s.x, s.y);
    o.scale.set(s.sx, s.sy);
    o.rotation = s.r;
    o.alpha = s.a;
    o.visible = s.v;
    if (s.part !== null && o instanceof PartSprite) o.part = s.part;
  }
}

/**
 * Zero-length tween at `at` that snapshots `root`'s tree the first time the playhead crosses it
 * forward, and restores that snapshot whenever the playhead moves back before it. Makes art
 * timelines with internal calls (not reverted by GSAP on seek) safe to restart and rewind.
 * It works through a property setter, so it runs even when events are suppressed.
 */
function addRewindGuard(tl: gsap.core.Timeline, root: Container, at = 0, poses: readonly object[] = []): void {
  let snap: Snap[] | null = null;
  let poseSnap: Record<string, unknown>[] | null = null;
  let value = 0;
  const proxy = {
    get g(): number {
      return value;
    },
    set g(n: number) {
      if (n >= 1 && value < 1) {
        snap ??= snapshot(root);
        // Pose objects (gear, guard) that calls snap: their values come back too.
        poseSnap ??= poses.map((p) => ({ ...(p as Record<string, unknown>) }));
      } else if (n < 1 && value >= 1 && snap) {
        restoreSnapshot(snap);
        poseSnap?.forEach((v, i) => Object.assign(poses[i]!, v));
      }
      value = n;
    },
  };
  tl.set(proxy, { g: 1, immediateRender: false, lazy: false }, at);
}

/** The guard's live pose object (tweened, and snapped by calls), for the rewind guard. */
function guardPoses(g: GuardView): object[] {
  return g instanceof GuardMouse ? [g.pose] : [];
}

/** A timeline that does nothing for `duration` s (no-op beats keep their nominal length). */
function idle(duration: number): gsap.core.Timeline {
  return gsap.timeline().to({}, { duration });
}

// -----------------------------------------------------------------------------
// Stage
// -----------------------------------------------------------------------------

const SPARKLES = 6;
const SPARKLES_REDUCED = SPARKLE_COUNT.reduced;
/** Dust puffs when a trap fires (SPEC §9.5), and in reduced motion. */
const DUST = 5;
/** Footprints left along each walk into a cell. */
const PRINTS = 6;
/** Warm tint on the vault at the swing (SPEC §9.5: on the vault only, never full screen). */
const VAULT_WARM = 0xffd98a;
/** Safe mark: scale and height above the floor (content-local units). */
const SAFE_SCALE = 1.35;
const SAFE_Y = -46;
/** `+N` badge rest height above the floor (fx-local units), forks and gate. */
const BADGE_Y = { fork: -78, gate: -118 } as const;
const BADGE_DRIFT = 24;
/** Squad roles: three crew mice (lead order, equipped by element) and the hauler with the sack. */
const CREW_ROLES: readonly MouseRole[] = ['tank', 'scout', 'tank', 'hauler'];
/** Guards stand a little ahead of where the crew lands (fraction of the cell hollow's width). */
const GUARD_AHEAD = 0.3;
/** A guard whose element the raider cannot know is drawn in the dark: a lane-wall tint over every part. */
const SHADOW_TINT = C.laneWall;
/** When the guard's strike starts inside `guardFight`, and when it lands inside `GuardView.strike` (art/v2/guards/Guard.ts). */
const GUARD_STRIKE_AT = 0.3;
const STRIKE_IMPACT = { full: 0.31, reduced: 0.05 } as const;
/** Weak hit: the lead sees stars this long after the hurt starts. */
const WEAK_STARS_AT = 0.3;

interface Cell {
  col: number;
  lane: Lane;
  /** props layer; origin = floor point, scaled by contentScale. */
  prop: Container;
  trap: Trap | null;
  /** v2 element hazard (or spike), in `prop`. */
  hazard: HazardView | null;
  /** v2 guard, in its own host (squad scale) in the props layer. */
  guard: GuardView | null;
  guardHost: Container | null;
  /** Defender guards stand between their two lanes (`pieceAnchor`); null: on the cell's floor. */
  anchor: ForkPiece | null;
  /** Element burst on this cell's floor, in `fx`. */
  burst: ElementBurst | null;
  safe: PartSprite | null;
  vault: Vault | null;
  /** fog layer; origin = cell centre. */
  fog: Container | null;
  sealed: SealedCell | null;
  /** Reveal rig, for cells on the crew's route only. */
  reveal: RevealRig | null;
  /** Wipe origin (the crew's feet) in the sealed cell's local space. */
  feet: { x: number; y: number };
  /** fx layer; origin = floor point. */
  fx: Container;
  sparkles: Emote[];
  /** Rest offsets of the sparkles around the cell (fx-local). */
  sparkleAt: { x: number; y: number }[];
  badge: Container | null;
  badgeText: Text | null;
  /** Footprint decals (decals layer, world space), hidden until the crew walks in. */
  prints: PartSprite[];
}

const key = (col: number, lane: number) => `${col}:${lane}`;

/** Three short hex pairs per cell, deterministic in (col, lane). */
function glyphsFor(col: number, lane: number): string[] {
  const r = rng(hashSeed(`glyph:${col}:${lane}`));
  const hex = () => Math.floor(r() * 256).toString(16).padStart(2, '0');
  return [hex(), hex(), hex()];
}

export class TunnelReplayStage implements ReplayStage {
  private readonly kit: ArtKit;
  private readonly layers: { decals: Container; props: Container; fog: Container; fx: Container; particles: Container };
  private readonly pool: ParticlePool;
  private readonly ambience = new FogAmbience();
  /** Portrait "dig down" camera (SPEC §8.2); idle in landscape. */
  private readonly follow: FollowCamera;
  private swingAt = 0;
  private readonly cells = new Map<string, Cell>();
  /** The cell holding fork col's piece (trap, hazard or guard): one per fork at most. */
  private readonly byCol = new Map<number, Cell>();
  /** Crew gear on squad members 0..2. */
  private gears: (EquippedGear | null)[] = [];
  private strikeAt = 0;
  private readonly prevMode: SceneMode;
  private readonly offLayout: () => void;
  private _squad: Squad;
  private input: ReplayInput | null = null;
  private destroyed = false;
  private fontFamily = headingFontFamily();

  constructor(private readonly scene: TunnelScene) {
    if (!scene.kit) throw new Error('Replay stage: the art kit failed to bake');
    this.kit = scene.kit;
    this.prevMode = scene.mode;
    scene.mode = 'replay';
    this.layers = {
      decals: new Container({ label: 'replay.decals' }),
      props: new Container({ label: 'replay.props' }),
      fog: new Container({ label: 'replay.fog' }),
      fx: new Container({ label: 'replay.fx' }),
      particles: new Container({ label: 'replay.particles' }),
    };
    this.pool = new ParticlePool(this.kit, this.layers.particles);
    scene.decals.addChild(this.layers.decals);
    scene.props.addChild(this.layers.props);
    scene.fog.addChild(this.layers.fog);
    scene.fx.addChild(this.layers.fx, this.layers.particles);
    this._squad = this.makeSquad(FOLLOW_SPACING);
    this._squad.visible = false;
    this.offLayout = scene.onLayout((l) => this.relayout(l));
    const host = scene.followHost;
    this.follow = new FollowCamera(scene.ticker, { get y() { return host.get(); }, setY: host.set, bounds: host.bounds }, () => this.focusY());
    this.loadFont();
  }

  get squad(): Squad {
    return this._squad;
  }

  /** Reduced motion (SPEC §9.6): read when each beat is built. Shared with the squad. */
  get reducedMotion(): boolean {
    return this._squad.reducedMotion;
  }

  set reducedMotion(on: boolean) {
    this._squad.reducedMotion = on;
    this.ambience.reducedMotion = on;
  }

  private get layout(): SceneLayout {
    const l = this.scene.layout;
    if (!l) throw new Error('Replay stage: the scene has no layout yet');
    return l;
  }

  // ---------------------------------------------------------------------------
  // Setup
  // ---------------------------------------------------------------------------

  setup(input: ReplayInput): void {
    if (this.destroyed) throw new Error('Replay stage: setup() after destroy()');
    this.input = input;
    this.scene.mode = 'replay';
    gsap.killTweensOf([this.scene.cameraRig, this.scene.cameraRig.position, this.scene.cameraRig.scale]);
    this.scene.cameraFit = true;
    this.scene.cameraFollow = true;
    this.clear();

    const build = stageBuild(input);
    if (build.fog) {
      for (let col = 0; col < COLS; col++)
        for (let lane = 0 as Lane; lane < LANES; lane = (lane + 1) as Lane) this.cell(col, lane);
    }
    for (const t of build.traps) {
      const c = this.cell(t.col, t.lane);
      const trap = new Trap(this.kit, t.type);
      trap.visible = t.visible;
      trap.alpha = t.visible ? 1 : 0;
      c.trap = trap;
      c.prop.addChild(trap);
      this.byCol.set(t.col, c);
    }
    for (const p of build.pieces) this.addPiece(this.cell(p.col, p.lane), p.art, p.visible, !build.fog);
    for (const b of build.bursts) {
      const c = this.cell(b.col, b.lane);
      if (c.burst) continue;
      c.burst = createElementBurst(this.kit, b.element);
      c.fx.addChild(c.burst);
    }
    for (const s of build.safes) {
      const c = this.cell(s.col, s.lane);
      const safe = this.kit.sprite('replay.safe');
      safe.position.set(0, SAFE_Y);
      safe.scale.set(SAFE_SCALE);
      safe.visible = false;
      safe.alpha = 0;
      c.safe = safe;
      c.prop.addChild(safe);
    }
    for (const d of build.doors) {
      const c = this.cell(GATE_COL, d.lane);
      const vault = new Vault(this.kit);
      vault.reducedMotion = this.reducedMotion;
      vault.visible = d.visible;
      vault.alpha = d.visible ? 1 : 0;
      c.vault = vault;
      c.prop.addChild(vault);
    }
    for (const l of build.loot) this.addLoot(this.cell(l.col, l.lane));
    // Footprints along the crew's own route (shown only on the step beats it actually takes).
    input.route.forEach((lane, col) => {
      const c = this.cell(col, lane);
      this.addPrints(c);
      if (c.fog && c.sealed) c.reveal = prepareReveal(this.kit, c.sealed, c.fog, hashSeed(`reveal:${col}:${lane}`));
    });

    if (this.scene.layout) this.relayout(this.scene.layout);
    this.placeSquad();
    this.equip(build.crew);
    this.follow.snap();
  }

  /** A v2 piece in a cell (raider: hidden until revealed; defender: their own, open). */
  private addPiece(c: Cell, art: PieceArt, visible: boolean, defender: boolean): void {
    const kind: PlacedKind = art === 'shadowGuard' ? 'guardIron' : art;
    const piece = createPiece(this.kit, kind);
    const view: Container = piece.view;
    view.visible = visible;
    view.alpha = visible ? 1 : 0;
    if (piece.guard) {
      const guard = piece.view;
      guard.facing = -1;
      if (art === 'shadowGuard') guard.tint = SHADOW_TINT;
      const host = new Container({ label: `replay.guard.${c.col}` });
      host.addChild(guard);
      this.layers.props.addChild(host);
      c.guard = guard;
      c.guardHost = host;
      c.anchor = defender ? { kind, lane: c.lane } : null;
    } else {
      c.hazard = piece.view;
      c.prop.addChild(piece.view);
    }
    this.byCol.set(c.col, c);
  }

  /** Equip squad members 0..2 with the crew's elements (pack C gear). */
  private equip(crew: readonly Element[]): void {
    for (const g of this.gears) g?.destroy();
    this.gears = crew.slice(0, 3).map((el, i) => {
      const m = this._squad.members[i];
      return m && !m.destroyed ? equipCrew(m, el, this.kit) : null;
    });
  }

  /** What setup() built, for /dev/replay and its e2e checks. */
  counts(): { traps: number; hazards: number; guards: number; bursts: number; gears: number } {
    const cells = [...this.cells.values()];
    return {
      traps: cells.filter((c) => c.trap).length,
      hazards: cells.filter((c) => c.hazard).length,
      guards: cells.filter((c) => c.guard).length,
      bursts: cells.filter((c) => c.burst).length,
      gears: this.gears.filter(Boolean).length,
    };
  }

  /** World y the portrait camera follows: the leader's feet (null when not following). */
  private focusY(): number | null {
    if (this.destroyed || !this.scene.following || !this._squad.visible) return null;
    const leader = this._squad.leader;
    return this.scene.world.toLocal(leader.getGlobalPosition()).y;
  }

  /** Get or create the cell record (only during setup). */
  private cell(col: number, lane: Lane): Cell {
    const k = key(col, lane);
    let c = this.cells.get(k);
    if (c) return c;
    const prop = new Container({ label: `replay.cell.${k}` });
    const fx = new Container({ label: `replay.fx.${k}` });
    this.layers.props.addChild(prop);
    this.layers.fx.addChild(fx);
    let fog: Container | null = null;
    let sealed: SealedCell | null = null;
    if (this.input?.perspective !== 'defender' || this.input.layout === undefined) {
      fog = new Container({ label: `replay.fog.${k}` });
      sealed = new SealedCell(this.kit, { glyphs: glyphsFor(col, lane), seed: hashSeed(k) });
      fog.addChild(sealed);
      this.layers.fog.addChild(fog);
      this.ambience.add(sealed, hashSeed(`drift:${k}`));
    }
    c = { col, lane, prop, trap: null, hazard: null, guard: null, guardHost: null, anchor: null, burst: null, safe: null, vault: null, fog, sealed, reveal: null, feet: { x: 0, y: 0 }, fx, sparkles: [], sparkleAt: [], badge: null, badgeText: null, prints: [] };
    this.cells.set(k, c);
    return c;
  }

  private addLoot(c: Cell): void {
    const gate = c.col === GATE_COL;
    const r = rng(hashSeed(`sparkle:${c.col}:${c.lane}`));
    for (let i = 0; i < SPARKLES; i++) {
      const sp = new Emote(this.kit, 'sparkle');
      const a = -Math.PI / 2 + (i - (SPARKLES - 1) / 2) * 0.75 + (r() - 0.5) * 0.3;
      const rad = (gate ? 46 : 30) + r() * 10;
      const at = { x: Math.cos(a) * rad * 1.3, y: (gate ? -60 : -34) + Math.sin(a) * rad * 0.8 };
      sp.position.set(at.x, at.y);
      sp.visible = false;
      sp.alpha = 0;
      c.sparkles.push(sp);
      c.sparkleAt.push(at);
      c.fx.addChild(sp);
    }
    const badge = new Container({ label: 'replay.badge' });
    const text = new Text({
      text: '+0',
      anchor: 0.5,
      resolution: 2,
      style: {
        fontFamily: this.fontFamily,
        fontSize: gate ? 34 : 28,
        fontWeight: '600',
        fill: C.vaultGold,
        stroke: { color: C.outline, width: 6, join: 'round' },
        padding: 4,
      },
    });
    badge.addChild(text);
    badge.y = gate ? BADGE_Y.gate : BADGE_Y.fork;
    badge.visible = false;
    badge.alpha = 0;
    c.badge = badge;
    c.badgeText = text;
    c.fx.addChild(badge);
  }

  private addPrints(c: Cell): void {
    if (c.prints.length) return;
    for (let i = 0; i < PRINTS; i++) {
      const p = this.kit.sprite('decal.footprint');
      p.visible = false;
      c.prints.push(p);
      this.layers.decals.addChild(p);
    }
  }

  /** Lay a cell's footprints along junction → floor for the current layout. */
  private placePrints(c: Cell, layout: SceneLayout): void {
    if (!c.prints.length) return;
    const a = this.junction(c.col, c.lane);
    const b = this.floor(c.col, c.lane);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const k = squadScale(layout);
    const rot = Math.atan2(dy, dx) + Math.PI / 2;
    c.prints.forEach((p, i) => {
      const t = (i + 0.5) / c.prints.length;
      const side = (i % 2 === 0 ? -1 : 1) * 2.4 * k;
      // Just above the floor line so the prints read on the lane floor.
      p.position.set(a.x + dx * t + nx * side, a.y + dy * t + ny * side - 3 * k);
      p.rotation = rot;
      p.scale.set(k, k * 0.8);
    });
  }

  private loadFont(): void {
    if (typeof document === 'undefined' || !document.fonts) return;
    const family = this.fontFamily;
    void document.fonts
      .load(`600 28px ${family}`)
      .then(() => {
        if (this.destroyed) return;
        for (const c of this.cells.values()) {
          if (c.badgeText && !c.badgeText.destroyed) c.badgeText.style.fontFamily = family;
        }
      })
      .catch(() => undefined);
  }

  /** Re-place every stage object for a new layout (resize). Timelines tween cell-local values. */
  private relayout(layout: SceneLayout): void {
    for (const c of this.cells.values()) {
      const f = c.col === GATE_COL ? gateSpots(layout, c.lane).vault : floorPoint(layout, c.col, c.lane);
      const k = contentScale(layout, c.col);
      c.prop.position.set(f.x, f.y);
      c.prop.scale.set(k);
      c.fx.position.set(f.x, f.y);
      c.fx.scale.set(clamp(k, 0.7, 1.1));
      if (c.fog && c.sealed) {
        const r = cellRect(layout, c.col, c.lane);
        const kf = Math.min(r.w / TRAP_GEO.cellW, r.h / TRAP_GEO.cellH);
        c.fog.position.set(r.x + r.w / 2, r.y + r.h / 2);
        c.fog.scale.set(kf);
        c.sealed.resize(r.w / kf, r.h / kf);
        const feet = c.col === GATE_COL ? gateSpots(layout, c.lane).stand : floorPoint(layout, c.col, c.lane);
        c.feet = { x: (feet.x - c.fog.x) / kf, y: (feet.y - c.fog.y) / kf };
      }
      this.placePrints(c, layout);
      if (c.guardHost) {
        const at = c.anchor ? pieceAnchor(layout, c.col, c.anchor) : floorPoint(layout, c.col, c.lane);
        c.guardHost.position.set(at.x + hollowRect(layout, c.col, c.lane).w * GUARD_AHEAD, at.y);
        c.guardHost.scale.set(squadScale(layout));
      }
    }
    const s = squadScale(layout);
    for (const m of this._squad.members) m.scale.set(s);
    this.scene.cameraHeadroom = SQUAD_HEIGHT * s + 6 - layout.surface.skyBottom;
  }

  private makeSquad(spacing: number): Squad {
    const squad = new Squad(this.kit, { spacing, roles: CREW_ROLES });
    this.scene.actors.addChild(squad);
    return squad;
  }

  /** Squad at `start()`, mice scaled to fit a cell, facing into the burrow. */
  private placeSquad(): void {
    const layout = this.scene.layout;
    if (!layout) return;
    const s = squadScale(layout);
    const spacing = Math.max(8, Math.round(FOLLOW_SPACING * s));
    if (this._squad.spacing !== spacing) {
      const reduced = this._squad.reducedMotion;
      this._squad.destroy({ children: true });
      this._squad = this.makeSquad(spacing);
      this._squad.reducedMotion = reduced;
    }
    for (const m of this._squad.members) m.scale.set(s);
    const p = this.start();
    this._squad.place(p.x, p.y, 1);
    this._squad.restore();
    this._squad.visible = true;
  }

  // ---------------------------------------------------------------------------
  // Points
  // ---------------------------------------------------------------------------

  start(): StagePoint {
    // The compiler sets reduced motion on the squad before it asks for the start point.
    this.ambience.reducedMotion = this.reducedMotion;
    for (const c of this.cells.values()) if (c.guard instanceof GuardMouse) c.guard.reducedMotion = this.reducedMotion;
    const l = this.layout;
    const spacing = this._squad.spacing;
    // On the grass just past the hole, facing into the burrow: the last follower stands by the hole.
    const x = l.hole.x + spacing * (this._squad.size - 1) + 18 * squadScale(l);
    return { x: Math.min(x, l.world.width - 12), y: l.surface.skyBottom + 1 };
  }

  junction(col: number, lane: Lane): StagePoint {
    const l = this.layout;
    const c = clamp(Math.round(col), 0, COLS - 1);
    const j = c === 0 ? l.entry : (l.junctions[c - 1] ?? l.entry);
    const f = floorPoint(l, c, lane);
    return l.orientation === 'landscape' ? { x: j.cx, y: f.y } : { x: f.x, y: j.y + j.h };
  }

  floor(col: number, lane: Lane): StagePoint {
    const c = clamp(Math.round(col), 0, COLS - 1);
    return c === GATE_COL ? gateSpots(this.layout, lane).stand : floorPoint(this.layout, c, lane);
  }

  // ---------------------------------------------------------------------------
  // Beats
  // ---------------------------------------------------------------------------

  private get raider(): boolean {
    return this.input?.perspective !== 'defender';
  }

  commitCell(col: number, lane: Lane): gsap.core.Timeline {
    const c = this.cells.get(key(col, lane));
    const s = c?.sealed;
    if (!s || !this.raider) return idle(0.5);
    const tl = gsap.timeline();
    tl.to(s.fog, { alpha: 0.275, duration: 0.3, ease: 'power1.out' }, 0);
    tl.to(s.glyphs, { alpha: 0.14, duration: 0.3, ease: 'power1.out' }, 0);
    if (this.reducedMotion) {
      tl.to(s.padlock, { alpha: 0.55, duration: 0.15, ease: 'power1.out' }, 0.05);
      tl.to(s.padlock, { alpha: 1, duration: 0.2, ease: 'power1.in' }, 0.2);
    } else {
      [0.22, -0.2, 0.14, -0.08, 0].forEach((rotation, i) => {
        tl.to(s.padlock, { rotation, duration: 0.07, ease: 'sine.inOut' }, 0.05 + i * 0.07);
      });
    }
    tl.to({}, { duration: 0.5 }, 0);
    return tl;
  }

  revealCell(col: number, lane: Lane, kind: 'trap' | 'safe' | 'door', trapType: ReplayTrapType): gsap.core.Timeline {
    void trapType; // the trap object was built with its type in setup()
    const tl = gsap.timeline();
    tl.to({}, { duration: REVEAL_DURATION }, 0);
    const c = this.cells.get(key(col, lane));
    if (!c) return tl;
    const reduced = this.reducedMotion;
    if (c.reveal) tl.add(revealTimeline(c.reveal, { from: c.feet, reducedMotion: reduced }), 0);
    // The true icon fades in as the glyphs resolve (SPEC §9.3); same timing for every kind.
    const content: Container | null = kind === 'trap' ? (c.trap ?? c.hazard ?? c.guard) : kind === 'safe' ? c.safe : c.vault;
    if (content && !content.visible) {
      const base = content.scale.x;
      const at = REVEAL_CONTENT_AT;
      tl.set(content, { visible: true, alpha: 0 }, at);
      tl.to(content, { alpha: 1, duration: reduced ? 0.15 : 0.12, ease: 'none' }, at);
      if (!reduced) {
        tl.fromTo(
          content.scale,
          { x: base * 0.7, y: base * 0.7 },
          { x: base, y: base, duration: 0.24, ease: 'back.out(2)', immediateRender: false },
          at,
        );
      }
    }
    return tl;
  }

  triggerTrap(col: number, lane: Lane): gsap.core.Timeline {
    const c = this.pieceCell(col, lane);
    const trap = c?.trap ?? null;
    const hazard = c?.hazard ?? null;
    if (!trap && !hazard) return idle(0.9);
    const tl = gsap.timeline();
    if (trap) {
      addRewindGuard(tl, trap, 0);
      const fire = trap.trigger({ reducedMotion: this.reducedMotion });
      // Trap's own completion handler re-poses and destroys its reduced-motion ghost: on a
      // restartable master timeline that would break the second play. The end pose is the
      // timeline's own end state, so drop it.
      fire.eventCallback('onComplete', null);
      tl.add(fire, 0);
    } else if (hazard) {
      addRewindGuard(tl, hazard, 0);
      const fire = hazard.trigger({ reducedMotion: this.reducedMotion });
      fire.eventCallback('onComplete', null); // same reason as the trap's
      tl.add(fire, 0);
    }
    this.addDust(tl, col, lane, 0.12);
    return tl;
  }

  /** The cell holding fork `col`'s piece: the walked cell for the raider, the layout's lane for the defender. */
  private pieceCell(col: number, lane: Lane): Cell | undefined {
    const c = this.cells.get(key(col, lane));
    if (c && (c.trap || c.hazard || c.guard)) return c;
    return this.byCol.get(col);
  }

  crewUse(index: 0 | 1 | 2): gsap.core.Timeline {
    const g = this.gears[index];
    if (!g) return idle(0.62);
    const tl = gsap.timeline();
    addRewindGuard(tl, g.root, 0, [g.pose]);
    tl.add(g.use({ reducedMotion: this.reducedMotion }), 0);
    return tl;
  }

  crewHurt(index: 0 | 1 | 2, dir: 1 | -1, weak: boolean): gsap.core.Timeline {
    const squad = this._squad;
    const m = squad.members[index] ?? squad.leader;
    const g = this.gears[index];
    const tl = gsap.timeline();
    if (g) addRewindGuard(tl, g.root, 0, [g.pose]);
    // One hurt flash (SPEC §11): the lead's. The front mouse's hit is the v1 `hurtFront`.
    if (m === squad.leader) tl.add(squad.hurtFront(dir), 0);
    else tl.add(m.hurt(dir), 0).add(squad.flinch(dir), SQUAD_STAGGER.flinch);
    if (g) tl.add(g.hurt(dir, { reducedMotion: this.reducedMotion }), 0);
    // Double damage: the lead sees stars (no second flash).
    if (weak) tl.add(m.dizzy(), WEAK_STARS_AT);
    return tl;
  }

  counterPiece(col: number, lane: Lane): gsap.core.Timeline {
    const c = this.pieceCell(col, lane);
    const reducedMotion = this.reducedMotion;
    const tl = gsap.timeline();
    if (c?.guard) {
      addRewindGuard(tl, c.guard, 0, guardPoses(c.guard));
      tl.add(c.guard.beaten({ reducedMotion }), 0);
    } else if (c?.hazard) {
      addRewindGuard(tl, c.hazard, 0);
      const t = c.hazard.counter({ reducedMotion });
      t.eventCallback('onComplete', null);
      tl.add(t, 0);
    }
    tl.to({}, { duration: 0.6 }, 0);
    return tl;
  }

  guardFight(col: number, lane: Lane, dir: 1 | -1): gsap.core.Timeline {
    const g = this.pieceCell(col, lane)?.guard;
    const reducedMotion = this.reducedMotion;
    if (!g) {
      this.strikeAt = 0.12;
      return idle(0.9);
    }
    const tl = gsap.timeline();
    addRewindGuard(tl, g, 0, guardPoses(g));
    tl.add(g.alert({ reducedMotion }), 0);
    tl.add(g.strike(dir, { reducedMotion }), GUARD_STRIKE_AT);
    this.strikeAt = GUARD_STRIKE_AT + (reducedMotion ? STRIKE_IMPACT.reduced : STRIKE_IMPACT.full);
    return tl;
  }

  guardImpactAt(): number {
    return this.strikeAt;
  }

  elementBurst(col: number, lane: Lane, element: HazardElement): gsap.core.Timeline {
    const b = this.cells.get(key(col, lane))?.burst;
    if (!b || b.element !== element) return idle(0.5);
    return gsap.timeline().add(b.play({ reducedMotion: this.reducedMotion }), 0);
  }

  /** Dust puff on the floor of a cell (SPEC §9.5 trap hit), from the pool, seek-safe. */
  private addDust(tl: gsap.core.Timeline, col: number, lane: Lane, at: number): void {
    const layout = this.scene.layout;
    if (!layout) return;
    const reduced = this.reducedMotion;
    const dust = this.pool.reserve('fx.poof', reduced ? SPARKLE_COUNT.reduced : DUST);
    const f = floorPoint(layout, col, lane);
    const k = squadScale(layout);
    addBurst(tl, dust, at, {
      x: f.x,
      y: f.y - 6 * k,
      angle: [-Math.PI * 0.95, -Math.PI * 0.05],
      speed: [40 * k, 110 * k],
      gravity: 60,
      life: [0.4, 0.6],
      scale: [0.45 * k, 0.8 * k],
      spin: [-0.6, 0.6],
      fade: 0.25,
      spread: 10 * k,
      seed: hashSeed(`dust:${col}:${lane}`),
      reducedMotion: reduced,
    });
  }

  safeLoot(col: number, lane: Lane, amount: number): gsap.core.Timeline {
    const c = this.cells.get(key(col, lane));
    if (!c) return idle(0.7);
    const tl = gsap.timeline();
    this.addSparkles(tl, c, 0);
    this.addBadge(tl, c, amount, 0);
    tl.to({}, { duration: 0.7 }, 0);
    return tl;
  }

  vaultRattle(lane: Lane): gsap.core.Timeline {
    const c = this.cells.get(key(GATE_COL, lane));
    const v = c?.vault;
    if (!c || !v) return idle(1.2);
    const tl = gsap.timeline();
    const reduced = this.reducedMotion;
    // Our own rattle, not Vault.rattle(): Vault.open() kills the vault's previous timeline,
    // which would remove a nested rattle from the master timeline.
    const x0 = VAULT.hingeX;
    const k = c.prop.scale.x || 1;
    const tumblers = v.seal.children.slice(1);
    for (let i = 0; i < 3; i++) {
      const at = 0.1 + i * 0.36;
      if (reduced) {
        tl.to(v.seal, { alpha: 0.5, duration: 0.1, ease: 'power1.out' }, at);
        tl.to(v.seal, { alpha: 1, duration: 0.14, ease: 'power1.in' }, at + 0.1);
        continue;
      }
      // Screen amplitudes 2, 4, 6 px (SPEC §9.2), whatever the vault's scale.
      const amp = (2 * (i + 1)) / k;
      tl.to(v.door, { x: x0 + amp, duration: 0.04, ease: 'power1.out' }, at);
      tl.to(v.door, { x: x0 - amp, duration: 0.07, ease: 'sine.inOut' }, at + 0.04);
      tl.to(v.door, { x: x0 + amp * 0.45, duration: 0.06, ease: 'sine.inOut' }, at + 0.11);
      tl.to(v.door, { x: x0, duration: 0.06, ease: 'power1.in' }, at + 0.17);
      tl.to(v.seal, { rotation: 0.03 * (i + 1), duration: 0.06, yoyo: true, repeat: 1, ease: 'sine.inOut' }, at);
      tumblers.forEach((t, n) => {
        const dir = n % 2 === 0 ? 1 : -1;
        tl.to(
          t,
          { rotation: t.rotation + dir * 0.35 * (i + 1), duration: 0.06, yoyo: true, repeat: 1, ease: 'power2.out' },
          at + 0.02 * n,
        );
      });
    }
    tl.to({}, { duration: 1.2 }, 0);
    return tl;
  }

  vaultOpen(lane: Lane, amount: number): gsap.core.Timeline {
    const c = this.cells.get(key(GATE_COL, lane));
    const v = c?.vault;
    if (!c || !v) return idle(1.6);
    const tl = gsap.timeline();
    addRewindGuard(tl, v, 0);
    v.reducedMotion = this.reducedMotion;
    tl.add(v.open(true, { coins: false }), 0);
    const swing = v.swingAt;
    this.swingAt = swing;
    this.addWarmTint(tl, v, swing);
    this.addFountain(tl, c, swing + 0.12);
    this.addSparkles(tl, c, swing + 0.1);
    this.addBadge(tl, c, amount, swing + 0.1, 1.1);
    return tl;
  }

  doorSwingAt(): number {
    return this.swingAt;
  }

  /** Warm tint pulse on the vault only (never full screen), as a seek-safe proxy tween. */
  private addWarmTint(tl: gsap.core.Timeline, v: Vault, at: number): void {
    const mix = (k: number) => {
      const ch = (shift: number) => {
        const w = (VAULT_WARM >> shift) & 0xff;
        return Math.round(255 + (w - 255) * k) << shift;
      };
      return ch(16) | ch(8) | ch(0);
    };
    let p = 0;
    const proxy = {
      get p(): number {
        return p;
      },
      set p(n: number) {
        p = n;
        // Up fast, down slow: one soft warm pulse.
        const k = n <= 0 || n >= 1 ? 0 : n < 0.2 ? n / 0.2 : 1 - (n - 0.2) / 0.8;
        v.tint = mix(k);
      },
    };
    tl.fromTo(proxy, { p: 0 }, { p: 1, duration: 0.6, ease: 'none', immediateRender: false }, at);
  }

  /** Pooled coin fountain (SPEC §9.2: 40 coins; 3 in reduced motion), seek-safe. */
  private addFountain(tl: gsap.core.Timeline, c: Cell, at: number): void {
    const reduced = this.reducedMotion;
    const coins = this.pool.reserve('coin.face', reduced ? SPARKLE_COUNT.reduced : FOUNTAIN_COINS);
    const k = c.prop.scale.x || 1;
    addBurst(tl, coins, at, {
      x: c.prop.x,
      y: c.prop.y - 30 * k,
      angle: [-Math.PI * 0.8, -Math.PI * 0.2],
      speed: [380 * k, 580 * k],
      gravity: 900 * k,
      life: [0.8, 1.1],
      scale: [0.75 * k, 0.6 * k],
      spin: [-6, 6],
      fade: 0.25,
      stagger: reduced ? 0.12 : 0.018,
      spread: 12 * k,
      seed: hashSeed(`fountain:${c.lane}`),
      reducedMotion: reduced,
    });
  }

  shake(trauma: number, dir: number): gsap.core.Timeline {
    const tl = gsap.timeline();
    if (this.reducedMotion || trauma <= 0) return tl;
    addShake(tl, this.scene, trauma, 0, hashSeed(`shake:${trauma}:${dir}`), dir);
    return tl;
  }

  footprints(col: number, lane: Lane): gsap.core.Timeline {
    const tl = gsap.timeline();
    const c = this.cells.get(key(col, lane));
    if (!c?.prints.length) return tl;
    const step = 0.5 / c.prints.length;
    c.prints.forEach((p, i) => {
      tl.set(p, { visible: true, alpha: 0 }, 0.08 + i * step);
      tl.to(p, { alpha: 1, duration: 0.15, ease: 'none' }, 0.08 + i * step);
    });
    return tl;
  }

  setFrozen(on: boolean): void {
    if (this.destroyed) return;
    this.scene.frozen = on;
    this._squad.setFrozen(on);
    this.pool.frozen = on;
    this.ambience.frozen = on;
  }

  emptyChamber(lane: Lane): gsap.core.Timeline {
    const v = this.cells.get(key(GATE_COL, lane))?.vault;
    if (!v) return idle(1.4);
    const tl = gsap.timeline();
    addRewindGuard(tl, v, 0);
    v.reducedMotion = this.reducedMotion;
    tl.add(v.open(false), 0);
    this.swingAt = v.swingAt;
    return tl;
  }

  cameraPush(amount: number): gsap.core.Timeline {
    const layout = this.scene.layout;
    // Portrait: the follow camera already frames the gate; no push-in.
    if (this.reducedMotion || !layout || amount <= 0 || this.scene.following) return idle(0.4);
    const pose = pushPose(layout, this.scene.cameraHome(), amount);
    return this.cameraTo(pose, 0.4, 'power2.out');
  }

  cameraReset(): gsap.core.Timeline {
    if (this.reducedMotion || !this.scene.layout || this.scene.following) return idle(0.6);
    return this.cameraTo(this.scene.cameraHome(), 0.6, 'power2.inOut');
  }

  private cameraTo(pose: CameraPose, duration: number, ease: string): gsap.core.Timeline {
    const rig = this.scene.cameraRig;
    return gsap
      .timeline()
      .to(rig.position, { x: pose.x, y: pose.y, duration, ease }, 0)
      .to(rig.scale, { x: pose.scale, y: pose.scale, duration, ease }, 0);
  }

  /** Sparkles burst around the cell (4–6; 3 in reduced motion), all zero-length sets and tweens. */
  private addSparkles(tl: gsap.core.Timeline, c: Cell, at: number): void {
    const reduced = this.reducedMotion;
    const n = Math.min(c.sparkles.length, reduced ? SPARKLES_REDUCED : budgeted(SPARKLES));
    for (let i = 0; i < n; i++) {
      const sp = c.sparkles[i]!;
      const rest = c.sparkleAt[i]!;
      const t0 = at + i * 0.05;
      tl.set(sp, { visible: true, alpha: 1, x: rest.x, y: rest.y, rotation: 0 }, t0);
      if (reduced) {
        tl.set(sp.scale, { x: 1, y: 1 }, t0);
        tl.fromTo(sp, { alpha: 0 }, { alpha: 1, duration: 0.15, ease: 'none', immediateRender: false }, t0);
        tl.to(sp, { alpha: 0, duration: 0.2, ease: 'none' }, t0 + 0.35);
      } else {
        tl.fromTo(sp.scale, { x: 0, y: 0 }, { x: 1, y: 1, duration: 0.15, ease: 'back.out(3)', immediateRender: false }, t0);
        tl.to(sp, { y: rest.y - 12, rotation: 1.2, duration: 0.5, ease: 'power1.out' }, t0);
        tl.to(sp.scale, { x: 0, y: 0, duration: 0.2, ease: 'power1.in' }, t0 + 0.32);
      }
      tl.set(sp, { visible: false }, t0 + 0.56);
    }
  }

  /** `+N` pop (SPEC §9.5): scale 0 → 1.2 → 1, drift up 24 px over 0.7 s, fade the last 0.2 s. */
  private addBadge(tl: gsap.core.Timeline, c: Cell, amount: number, at: number, hold = 0): void {
    const badge = c.badge;
    if (!badge || !c.badgeText) return;
    c.badgeText.text = `+${Math.round(amount)}`;
    const y0 = c.col === GATE_COL ? BADGE_Y.gate : BADGE_Y.fork;
    const life = 0.7 + hold;
    tl.set(badge, { visible: true, alpha: 1, y: y0 }, at);
    if (this.reducedMotion) {
      tl.set(badge.scale, { x: 1, y: 1 }, at);
      tl.fromTo(badge, { alpha: 0 }, { alpha: 1, duration: 0.15, ease: 'none', immediateRender: false }, at);
    } else {
      tl.fromTo(badge.scale, { x: 0, y: 0 }, { x: 1.2, y: 1.2, duration: 0.1, ease: 'back.out(2)', immediateRender: false }, at);
      tl.to(badge.scale, { x: 1, y: 1, duration: 0.05, ease: 'power1.out' }, at + 0.1);
      tl.to(badge, { y: y0 - BADGE_DRIFT, duration: life, ease: 'power1.out' }, at);
    }
    tl.to(badge, { alpha: 0, duration: 0.2, ease: 'power1.in' }, at + life - 0.2);
    tl.set(badge, { visible: false }, at + life);
  }

  // ---------------------------------------------------------------------------
  // Teardown
  // ---------------------------------------------------------------------------

  /** Kill tweens on everything the stage built and destroy it (squad excluded). */
  private clear(): void {
    for (const c of this.cells.values()) if (c.sealed) this.ambience.remove(c.sealed);
    for (const layer of Object.values(this.layers)) {
      killTree(layer, false);
      if (layer === this.layers.particles) continue;
      for (const ch of layer.removeChildren()) ch.destroy({ children: true });
    }
    this.pool.destroy();
    this.layers.particles.removeChildren();
    this.cells.clear();
    this.byCol.clear();
    for (const g of this.gears) g?.destroy();
    this.gears = [];
  }


  destroy(): void {
    if (this.destroyed) return;
    this.setFrozen(false);
    this.destroyed = true;
    this.offLayout();
    this.follow.destroy();
    this.scene.cameraFollow = false;
    this.clear();
    this.ambience.destroy();
    for (const layer of Object.values(this.layers)) layer.destroy({ children: true });
    killTree(this._squad, true);
    this._squad.destroy({ children: true });
    const rig = this.scene.cameraRig;
    gsap.killTweensOf([rig, rig.position, rig.scale]);
    this.scene.setShake(0, 0, 0);
    this.scene.cameraHeadroom = 0;
    this.scene.cameraFit = false;
    this.scene.resetCamera();
    this.scene.mode = this.prevMode;
  }
}

/** Formation spacing at scale 1 (Squad's default). */
const FOLLOW_SPACING = 24;

/** Kill every tween on a display tree (positions, scales and the objects themselves). */
function killTree(root: Container, self: boolean): void {
  const targets: object[] = [];
  const walk = (o: Container, include: boolean) => {
    if (include) targets.push(o, o.position, o.scale);
    for (const ch of o.children) walk(ch, true);
  };
  walk(root, self);
  if (targets.length) gsap.killTweensOf(targets);
}

export function createReplayStage(scene: TunnelScene): ReplayStage {
  return new TunnelReplayStage(scene);
}
