'use client';
import { Graphics, Rectangle, Sprite, type Renderer, type Texture } from 'pixi.js';
import { BOIL_PX, BOIL_VARIANTS, BoilClock, type BoilTarget } from './boil';
import { Pen } from './pen';
import { hashSeed, rng } from './rng';

export interface PartDef {
  /** Unique key, namespaced: "mouse.head", "trap.spike.armed", ... */
  key: string;
  /**
   * Draw the part around its origin (0, 0) = the pivot the rig attaches it by.
   * Called once per variant at bake time; must be deterministic apart from pen jitter.
   */
  draw(pen: Pen): void;
  /** Bake boil variants (default true). Set false for large/soft shapes (fog, cones, glows). */
  boil?: boolean;
  /** Extra transparent padding around the bounds, px (default 4). */
  pad?: number;
}

interface Baked {
  variants: Texture[];
}

export interface ArtKitOptions {
  resolution: number;
  /** Bake jittered variants (false in lowPower: halves bake time and memory). */
  boilVariants: boolean;
}

/**
 * Bakes every part to textures once (SPEC §7.3) and hands out sprites.
 * Never redraw Graphics per frame: animate PartSprites instead.
 */
export class ArtKit {
  readonly boil = new BoilClock();
  private readonly parts = new Map<string, Baked>();

  private constructor(private readonly renderer: Renderer) {}

  static bake(renderer: Renderer, defs: readonly PartDef[], opts: ArtKitOptions): ArtKit {
    const kit = new ArtKit(renderer);
    for (const def of defs) {
      if (kit.parts.has(def.key)) throw new Error(`ArtKit: duplicate part "${def.key}"`);
      const count = def.boil === false || !opts.boilVariants ? 1 : 1 + BOIL_VARIANTS;
      const variants: Texture[] = [];
      for (let v = 0; v < count; v++) variants.push(kit.bakeOne(def, v, opts.resolution));
      kit.parts.set(def.key, { variants });
    }
    return kit;
  }

  private bakeOne(def: PartDef, variant: number, resolution: number): Texture {
    const g = new Graphics();
    const pen = new Pen(g, variant === 0 ? 0 : BOIL_PX, rng(hashSeed(def.key) + variant * 7919));
    def.draw(pen);
    const b = g.getLocalBounds();
    const pad = def.pad ?? 4;
    const x = Math.floor(b.minX - pad);
    const y = Math.floor(b.minY - pad);
    const w = Math.max(1, Math.ceil(b.maxX + pad) - x);
    const h = Math.max(1, Math.ceil(b.maxY + pad) - y);
    const tex = this.renderer.generateTexture({
      target: g,
      frame: new Rectangle(x, y, w, h),
      resolution,
      antialias: true,
      // Anchor at the part's origin so sprites attach by their pivot.
      defaultAnchor: { x: -x / w, y: -y / h },
    });
    g.destroy();
    return tex;
  }

  has(key: string): boolean {
    return this.parts.has(key);
  }

  keys(): string[] {
    return [...this.parts.keys()];
  }

  /** Texture for a part; boil frame 1..3 falls back to 0 when the part has no variants. */
  texture(key: string, frame = 0): Texture {
    const p = this.parts.get(key);
    if (!p) throw new Error(`ArtKit: unknown part "${key}"`);
    return p.variants[frame] ?? p.variants[0]!;
  }

  /** A sprite of a baked part that follows the shared boil clock. */
  sprite(key: string): PartSprite {
    return new PartSprite(this, key);
  }

  destroy(): void {
    for (const p of this.parts.values()) for (const t of p.variants) t.destroy(true);
    this.parts.clear();
  }
}

/** Sprite bound to a part key; swap `part` for faces/states, boil swaps variants. */
export class PartSprite extends Sprite implements BoilTarget {
  private _part: string;
  private boilFrame = 0;

  constructor(
    private readonly kit: ArtKit,
    key: string,
  ) {
    super(kit.texture(key));
    this._part = key;
    this.label = key;
    kit.boil.add(this);
    this.once('destroyed', () => kit.boil.remove(this));
  }

  get part(): string {
    return this._part;
  }

  set part(key: string) {
    if (key === this._part) return;
    this._part = key;
    this.label = key;
    this.show(this.kit.texture(key, this.boilFrame));
  }

  applyBoil(frame: number): void {
    this.boilFrame = frame;
    this.show(this.kit.texture(this._part, frame));
  }

  /** Swap texture and re-anchor: each baked texture carries its own origin. */
  private show(tex: Texture): void {
    if (tex === this.texture) return;
    this.texture = tex;
    const a = tex.defaultAnchor;
    if (a) this.anchor.set(a.x, a.y);
  }
}
