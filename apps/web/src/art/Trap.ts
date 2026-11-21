'use client';
import { Container, Graphics, type DestroyOptions } from 'pixi.js';
import gsap from 'gsap';
import type { ArtKit, PartSprite } from './ArtKit';
import { BOULDER_FLOOR_Y, BOULDER_HANG_Y, TRAP_GEO } from './parts/traps';
import { hashSeed, rng } from './rng';

export type TrapType = 'spike' | 'trapdoor' | 'boulder';
export type TrapState = 'sealed' | 'armed' | 'triggered';

export const TRAP_TYPES: readonly TrapType[] = ['spike', 'trapdoor', 'boulder'];

/** Cosmetic trap type per fork, deterministic in (defenderId, forkIndex) (SPEC §7.4). */
export function trapTypeFor(defenderId: string, forkIndex: number): TrapType {
  return TRAP_TYPES[hashSeed(`${defenderId}#${forkIndex}`) % TRAP_TYPES.length]!;
}

// ---------------------------------------------------------------------------
// Sealed cell (fog + faint hex glyphs + padlock). Reused by scene/fog.ts in M4.
// ---------------------------------------------------------------------------

export interface SealedCellOptions {
  /** Cell box in px (default 150 x 110). The fog stretches; glyphs and padlock keep their size. */
  width?: number;
  height?: number;
  /** Glyph strings, 2-3 short hex pairs (default "7f", "3a", "c1"). */
  glyphs?: readonly string[];
  /** Seed for glyph placement. */
  seed?: number;
}

/** Static sealed look (SPEC §9.3), centred on its origin. Drift and reveal wipe are M4. */
export class SealedCell extends Container {
  readonly fog: PartSprite;
  readonly padlock: PartSprite;
  /** One container per glyph (alpha 0.25), children are `fog.hex.*` sprites. */
  readonly glyphs: Container[] = [];
  private _w: number;
  private _h: number;
  private readonly seed: number;

  constructor(kit: ArtKit, opts: SealedCellOptions = {}) {
    super({ label: 'sealed-cell' });
    this._w = opts.width ?? TRAP_GEO.cellW;
    this._h = opts.height ?? TRAP_GEO.cellH;
    this.seed = opts.seed ?? 0x5ea1;
    this.fog = kit.sprite('fog.cell');
    this.fog.alpha = 0.55;
    this.addChild(this.fog);
    for (const text of opts.glyphs ?? ['7f', '3a', 'c1']) {
      const g = new Container({ label: `glyph-${text}` });
      [...text].forEach((ch, i) => {
        const s = kit.sprite(`fog.hex.${ch.toLowerCase()}`);
        s.x = (i - (text.length - 1) / 2) * 12;
        g.addChild(s);
      });
      g.alpha = 0.25;
      this.glyphs.push(g);
      this.addChild(g);
    }
    this.padlock = kit.sprite('fog.padlock');
    this.addChild(this.padlock);
    this.layout();
  }

  get cellWidth(): number {
    return this._w;
  }

  get cellHeight(): number {
    return this._h;
  }

  resize(width: number, height: number): void {
    this._w = width;
    this._h = height;
    this.layout();
  }

  private layout(): void {
    const w = this._w, h = this._h;
    this.fog.scale.set(w / TRAP_GEO.cellW, h / TRAP_GEO.cellH);
    this.padlock.position.set(0, 2);
    // Glyphs sit in a loose ring around the padlock, jittered by seed.
    const rand = rng(this.seed);
    const n = this.glyphs.length;
    this.glyphs.forEach((g, i) => {
      const a = -Math.PI * 0.85 + (i / Math.max(1, n)) * Math.PI * 2 + (rand() - 0.5) * 0.5;
      g.position.set(Math.cos(a) * w * 0.3, Math.sin(a) * h * 0.26 + (rand() - 0.5) * 6);
    });
  }
}

// ---------------------------------------------------------------------------
// Trap bodies
// ---------------------------------------------------------------------------

type Pose = 'armed' | 'triggered';

interface TrapBody {
  root: Container;
  pose(p: Pose): void;
  /** Append the armed -> triggered motion (anticipation, then a fast action). */
  animate(tl: gsap.core.Timeline): void;
  /** Objects tweened by animate(), for killTweensOf. */
  targets: object[];
}

/** Static clip shape: drawn once, never per frame. */
function clipMask(rects: [number, number, number, number][]): Graphics {
  const g = new Graphics({ label: 'clip' });
  for (const [x, y, w, h] of rects) g.rect(x, y, w, h);
  g.fill(0xffffff);
  return g;
}

function spikeBody(kit: ArtKit): TrapBody {
  const G = TRAP_GEO.spike;
  const root = new Container({ label: 'spike' });
  const wrap = new Container();
  const row = kit.sprite('trap.spike.row');
  wrap.addChild(row);
  const mask = clipMask([[-60, -140, 120, 140 + G.clipY]]);
  wrap.mask = mask;
  const plate = kit.sprite('trap.spike.plate');
  root.addChild(mask, wrap, plate);
  return {
    root,
    targets: [row, plate],
    pose(p) {
      row.y = p === 'armed' ? G.armedY : G.triggeredY;
      plate.x = 0;
    },
    animate(tl) {
      // Rattle and pull back, then shoot up past the rest height and settle.
      tl.to(plate, { x: 1.5, duration: 0.035, repeat: 3, yoyo: true, ease: 'sine.inOut' }, 0)
        .to(row, { y: G.armedY + 6, duration: 0.14, ease: 'power2.out' }, 0)
        .to(row, { y: G.triggeredY - 6, duration: 0.06, ease: 'power4.out' })
        .to(row, { y: G.triggeredY, duration: 0.18, ease: 'back.out(3)' });
    },
  };
}

function trapdoorBody(kit: ArtKit): TrapBody {
  const G = TRAP_GEO.trapdoor;
  const root = new Container({ label: 'trapdoor' });
  const hole = kit.sprite('trap.trapdoor.hole');
  const sign = kit.sprite('trap.trapdoor.sign');
  sign.position.set(-G.hingeX - 18, 0);
  const wrap = new Container();
  const left = kit.sprite('trap.trapdoor.plate');
  left.position.set(-G.hingeX, G.hingeY);
  const right = kit.sprite('trap.trapdoor.plate');
  right.position.set(G.hingeX, G.hingeY);
  right.scale.x = -1;
  wrap.addChild(left, right);
  const mask = clipMask([
    [-90, -140, 180, 140],
    [-G.holeW / 2, 0, G.holeW, G.clipDepth],
  ]);
  wrap.mask = mask;
  root.addChild(sign, hole, mask, wrap);
  // The right door is mirrored, so its rotation runs the other way.
  const doors = { a: 0 };
  const sync = () => {
    left.rotation = doors.a;
    right.rotation = -doors.a;
  };
  return {
    root,
    targets: [doors],
    pose(p) {
      doors.a = p === 'armed' ? 0 : G.openRot;
      sync();
    },
    animate(tl) {
      // Rattle on the hinges, then drop open and swing.
      const step = (a: number, duration: number, ease: string) => tl.to(doors, { a, duration, ease, onUpdate: sync });
      step(-0.09, 0.06, 'power2.out');
      step(0.02, 0.05, 'sine.inOut');
      step(-0.1, 0.06, 'power2.out');
      step(G.openRot + 0.18, 0.1, 'power3.in');
      step(G.openRot, 0.5, 'elastic.out(1, 0.35)');
    },
  };
}

function boulderBody(kit: ArtKit): TrapBody {
  const G = TRAP_GEO.boulder;
  const root = new Container({ label: 'boulder' });
  const mount = kit.sprite('trap.boulder.mount');
  mount.y = G.mountY;
  const swing = new Container({ label: 'swing' });
  swing.y = G.mountY;
  const chain = kit.sprite('trap.boulder.chain');
  chain.y = G.chainTop;
  const rock = kit.sprite('trap.boulder.rock');
  swing.addChild(chain, rock);
  root.addChild(swing, mount);
  const restRock = () => {
    rock.scale.set(1);
    rock.rotation = 0;
  };
  return {
    root,
    targets: [swing, rock, rock.scale],
    pose(p) {
      swing.rotation = 0;
      restRock();
      chain.part = p === 'armed' ? 'trap.boulder.chain' : 'trap.boulder.chainSnapped';
      rock.y = p === 'armed' ? BOULDER_HANG_Y : BOULDER_FLOOR_Y;
      if (p === 'triggered') rock.rotation = 0.12;
    },
    animate(tl) {
      // Sway and strain on the chain, snap, drop, squash on landing.
      tl.to(swing, { rotation: 0.07, duration: 0.06, repeat: 3, yoyo: true, ease: 'sine.inOut' }, 0)
        .to(rock, { y: BOULDER_HANG_Y + 3, duration: 0.08, ease: 'power2.in' })
        .call(() => {
          chain.part = 'trap.boulder.chainSnapped';
        })
        .to(rock, { y: BOULDER_FLOOR_Y, rotation: 0.12, duration: 0.2, ease: 'power2.in' })
        .to(rock.scale, { x: 1.2, y: 0.78, duration: 0.05, ease: 'power2.out' })
        .to(rock.scale, { x: 1, y: 1, duration: 0.3, ease: 'back.out(3)' });
    },
  };
}

const BODIES: Record<TrapType, (kit: ArtKit) => TrapBody> = {
  spike: spikeBody,
  trapdoor: trapdoorBody,
  boulder: boulderBody,
};

// ---------------------------------------------------------------------------
// Trap
// ---------------------------------------------------------------------------

export interface TriggerOptions {
  /** SPEC §9.6: no motion, cross-fade to the triggered pose instead. */
  reducedMotion?: boolean;
}

/**
 * A trap on a lane floor, origin = floor centre of its cell (~150 x 110).
 * Sealed hides the trap entirely (nothing leaks through the fog, SPEC §9.4).
 */
export class Trap extends Container {
  readonly type: TrapType;
  readonly sealed: SealedCell;
  private readonly kit: ArtKit;
  private readonly body: TrapBody;
  private readonly scorch: PartSprite;
  private _state: TrapState = 'armed';
  private scorchOn = false;
  private tl: gsap.core.Timeline | null = null;
  private ghost: TrapBody | null = null;

  constructor(kit: ArtKit, type: TrapType, sealed: SealedCellOptions = {}) {
    super({ label: `trap-${type}` });
    this.kit = kit;
    this.type = type;
    this.scorch = kit.sprite('decal.scorch');
    this.body = BODIES[type](kit);
    this.sealed = new SealedCell(kit, sealed);
    this.sealed.y = TRAP_GEO.cellCy;
    this.addChild(this.scorch, this.body.root, this.sealed);
    this.apply('armed');
  }

  get state(): TrapState {
    return this._state;
  }

  /** Instant state change; kills any running trigger. */
  setState(state: TrapState): void {
    this.stop();
    this.apply(state);
  }

  /** Persistent scorch decal (hidden while sealed). */
  showScorch(on: boolean): void {
    this.scorchOn = on;
    gsap.killTweensOf(this.scorch);
    this.scorch.alpha = 1;
    this.scorch.visible = on && this._state !== 'sealed';
  }

  /** Back to armed with no scorch. */
  reset(): void {
    this.setState('armed');
    this.showScorch(false);
  }

  /** armed -> triggered (from any state; it re-arms first). Ends with the scorch shown. */
  trigger(opts: TriggerOptions = {}): gsap.core.Timeline {
    this.setState('armed');
    this._state = 'triggered';
    const tl = gsap.timeline({ onComplete: () => this.finish() });
    this.tl = tl;
    if (opts.reducedMotion) {
      const ghost = BODIES[this.type](this.kit);
      ghost.pose('triggered');
      ghost.root.alpha = 0;
      this.addChildAt(ghost.root, this.getChildIndex(this.body.root) + 1);
      this.ghost = ghost;
      tl.to(ghost.root, { alpha: 1, duration: 0.2, ease: 'none' }, 0).to(
        this.body.root,
        { alpha: 0, duration: 0.2, ease: 'none' },
        0,
      );
    } else {
      this.body.animate(tl);
    }
    if (!this.scorchOn) {
      tl.set(this.scorch, { visible: true, alpha: 0 }).to(this.scorch, { alpha: 1, duration: 0.25, ease: 'power1.out' });
    }
    return tl;
  }

  override destroy(options?: DestroyOptions): void {
    this.stop();
    super.destroy(options);
  }

  private finish(): void {
    this.tl = null;
    this.clearGhost();
    this.scorchOn = true;
    this.apply('triggered');
  }

  /** Kill a running trigger (leaves the current pose as is until the next setState). */
  stop(): void {
    if (this.tl) {
      this.tl.kill();
      this.tl = null;
    }
    gsap.killTweensOf(this.body.targets);
    gsap.killTweensOf(this.body.root);
    this.clearGhost();
  }

  private clearGhost(): void {
    if (!this.ghost) return;
    gsap.killTweensOf(this.ghost.root);
    this.ghost.root.destroy({ children: true });
    this.ghost = null;
  }

  private apply(state: TrapState): void {
    this._state = state;
    const hidden = state === 'sealed';
    this.body.root.visible = !hidden;
    this.body.root.alpha = 1;
    if (!hidden) this.body.pose(state);
    this.sealed.visible = hidden;
    this.showScorch(this.scorchOn);
  }
}
