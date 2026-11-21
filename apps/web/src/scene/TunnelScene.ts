'use client';
import { Container, Graphics, type Application, type Renderer, type Texture, type Ticker, type TilingSprite } from 'pixi.js';
import type { ArtKit } from '@/art/ArtKit';
import { getArtKit, releaseArtKit } from '@/art/kit';
import { C } from '@/art/tokens';
import { createPaperGrain, createPaperTexture } from '@/art/paper';
import { drawSoilForLayout, drawTunnels, placeDecor, tunnelGeometry } from '@/art/tiles';
import { computeLayout, type SceneLayout } from './layout';
import type { ShakeTarget } from './juice';

export type SceneMode = 'edit' | 'route' | 'replay' | 'report';

/** Camera transform applied to `cameraRig`: world point p lands on screen at `x + p * scale`. */
export interface CameraPose {
  x: number;
  y: number;
  scale: number;
}

export interface TunnelSceneOptions {
  /** Paper grain over the soil (SPEC §7.5); default on. */
  paperGrain?: boolean;
}

/**
 * The single Pixi scene (SPEC §8.1). M1: soil, tunnels, decorations and paper grain.
 * Static geometry is redrawn on resize only; textures are baked once per renderer.
 */
export class TunnelScene implements ShakeTarget {
  readonly cameraRig = new Container({ label: 'cameraRig' });
  /** Trauma shake offset (SPEC §9.5), between the camera pose and the world. Pivots on the world centre. */
  readonly shake = new Container({ label: 'shake' });
  readonly world = new Container({ label: 'world' });
  readonly bg = new Container({ label: 'bg' });
  readonly tunnels = new Container({ label: 'tunnels' });
  readonly decals = new Container({ label: 'decals' });
  readonly props = new Container({ label: 'props' });
  readonly fog = new Container({ label: 'fog' });
  readonly actors = new Container({ label: 'actors' });
  readonly fx = new Container({ label: 'fx' });

  mode: SceneMode = 'edit';
  private _frozen = false;

  /** Baked parts; null if baking failed (the scene still draws soil and tunnels). */
  readonly kit: ArtKit | null;

  private readonly soil = new Graphics({ label: 'soil' });
  /** Sky above the world's top edge, shown only when the replay camera leaves headroom. */
  private readonly skyCap = new Graphics({ label: 'skyCap' });
  private readonly soilDecor = new Container({ label: 'soilDecor' });
  private readonly grainTexture: Texture;
  private readonly grain: TilingSprite;
  private readonly tunnelGfx = new Graphics({ label: 'tunnelHollows' });
  private readonly floorDecals = new Container({ label: 'floorDecals' });
  private readonly chamberDecor = new Container({ label: 'chamberDecor' });
  private _layout: SceneLayout | null = null;
  private readonly layoutListeners = new Set<(layout: SceneLayout) => void>();
  private _cameraFit = false;
  private _cameraHeadroom = 0;
  private _cameraFollow = false;
  /** Follow-camera y (portrait "dig down"), written by `FollowCamera`. */
  private followPosY = 0;
  private width = 0;
  private height = 0;

  constructor(
    private readonly app: Application,
    private readonly seed: number,
    opts: TunnelSceneOptions = {},
  ) {
    let kit: ArtKit | null = null;
    try {
      kit = getArtKit(app.renderer);
    } catch (err) {
      console.error('Squeakeasy: art kit bake failed', err);
    }
    this.kit = kit;

    this.grainTexture = createPaperTexture(seed);
    this.grain = createPaperGrain(this.grainTexture);
    this.grain.visible = opts.paperGrain ?? true;

    this.bg.addChild(this.skyCap, this.soil, this.soilDecor, this.grain);
    this.tunnels.addChild(this.tunnelGfx);
    this.decals.addChild(this.floorDecals);
    this.props.addChild(this.chamberDecor);
    this.world.addChild(this.bg, this.tunnels, this.decals, this.props, this.fog, this.actors, this.fx);
    this.shake.addChild(this.world);
    this.cameraRig.addChild(this.shake);
    app.stage.addChild(this.cameraRig);
  }

  /** Hit-stop flag (SPEC §9.5): holds the boil clock; stages also freeze their own tickers. */
  get frozen(): boolean {
    return this._frozen;
  }

  set frozen(on: boolean) {
    this._frozen = on;
    if (this.kit) this.kit.boil.frozen = on;
  }

  /** Shake offset relative to rest, in screen-ish px (applied inside the camera's scale). */
  setShake(x: number, y: number, rotation: number): void {
    this.shake.position.set(this.shake.pivot.x + x, this.shake.pivot.y + y);
    this.shake.rotation = rotation;
  }

  /** Current layout (null before the first resize). */
  get layout(): SceneLayout | null {
    return this._layout;
  }

  get renderer(): Renderer {
    return this.app.renderer;
  }

  get ticker(): Ticker {
    return this.app.ticker;
  }

  /**
   * Portrait "dig down" (SPEC §8.2): with `cameraFit` on and a portrait layout, the camera stays at
   * scale 1 (the world is exactly as wide as the viewport) and scrolls vertically to `followPosY`,
   * which a `FollowCamera` eases toward the crew. Landscape ignores it and fits as before.
   */
  get cameraFollow(): boolean {
    return this._cameraFollow;
  }

  set cameraFollow(on: boolean) {
    this._cameraFollow = on;
    this.resetCamera();
  }

  /** True when the follow camera owns the view right now (portrait + fit + follow). */
  get following(): boolean {
    return this._cameraFit && this._cameraFollow && this._layout?.orientation === 'portrait';
  }

  /** Follow camera host: current y, setter, and clamp bounds. */
  readonly followHost = {
    get: () => this.followPosY,
    set: (y: number) => {
      this.followPosY = y;
      if (this.following) this.setCamera({ x: 0, y, scale: 1 });
    },
    bounds: () => {
      const l = this._layout;
      if (!l) return null;
      return { viewportHeight: l.viewport.height, worldHeight: l.world.height, headroom: this._cameraHeadroom };
    },
  };

  /**
   * Called after every re-layout (resize), with the new layout. Returns an unsubscribe.
   * The replay stage uses it to re-place its objects.
   */
  onLayout(fn: (layout: SceneLayout) => void): () => void {
    this.layoutListeners.add(fn);
    return () => {
      this.layoutListeners.delete(fn);
    };
  }

  /**
   * Replay framing: when on, the camera's rest pose scales the whole world into the viewport
   * (portrait worlds can be taller than the screen). Off (edit mode): identity, as in M0/M1.
   */
  get cameraFit(): boolean {
    return this._cameraFit;
  }

  set cameraFit(on: boolean) {
    this._cameraFit = on;
    this.resetCamera();
  }

  /**
   * Extra world px kept visible above the sky when `cameraFit` is on (the replay squad waits on
   * the grass and is taller than the sky band on short screens).
   */
  get cameraHeadroom(): number {
    return this._cameraHeadroom;
  }

  set cameraHeadroom(px: number) {
    this._cameraHeadroom = Math.max(0, px);
    if (this._cameraFit) this.resetCamera();
  }

  /** The camera's rest pose for the current layout (identity unless `cameraFit`). */
  cameraHome(): CameraPose {
    const l = this._layout;
    if (!l || !this._cameraFit) return { x: 0, y: 0, scale: 1 };
    if (this.following) return { x: 0, y: this.followPosY, scale: 1 };
    const room = this._cameraHeadroom;
    const scale = Math.min(1, l.viewport.width / l.world.width, l.viewport.height / (l.world.height + room));
    return { x: (l.viewport.width - l.world.width * scale) / 2, y: room * scale, scale };
  }

  /** Jump the camera to its rest pose. */
  resetCamera(): void {
    const home = this.cameraHome();
    this.setCamera(home);
    this.drawSkyCap();
  }

  private drawSkyCap(): void {
    this.skyCap.clear();
    const l = this._layout;
    const room = this._cameraFit ? this._cameraHeadroom : 0;
    if (!l || room <= 0) return;
    // Sky above the world's top edge (fit headroom, or the follow camera's headroom).
    this.skyCap.rect(0, -room - 2, l.world.width, room + 3).fill(C.sky);
  }

  setCamera(pose: CameraPose): void {
    this.cameraRig.position.set(pose.x, pose.y);
    this.cameraRig.scale.set(pose.scale);
  }

  get paperGrain(): boolean {
    return this.grain.visible;
  }

  set paperGrain(on: boolean) {
    this.grain.visible = on;
  }

  /** Re-layout for a new host size. Redraws static geometry; no texture reloads. */
  resize(w: number, h: number): void {
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    const layout = computeLayout(w, h);
    this._layout = layout;
    // Roll around the world centre, not its top-left corner.
    this.shake.pivot.set(layout.world.width / 2, layout.world.height / 2);
    this.setShake(0, 0, 0);

    drawSoilForLayout(this.soil, layout, this.seed);
    // Grain covers the soil only: not the sky, and it stops at the bedrock.
    this.grain.position.set(0, layout.surface.grassBottom);
    this.grain.width = layout.world.width;
    this.grain.height = Math.max(1, layout.strata[2] + 6 - layout.surface.grassBottom);

    drawTunnels(this.tunnelGfx, tunnelGeometry(layout), this.seed);
    if (this.kit) {
      placeDecor(this.kit, layout, this.seed, { bg: this.soilDecor, decals: this.floorDecals, props: this.chamberDecor });
    }
    if (this._cameraFit) this.resetCamera();
    for (const fn of this.layoutListeners) fn(layout);
  }

  destroy(): void {
    this.layoutListeners.clear();
    this.app.stage.removeChild(this.cameraRig);
    this.cameraRig.destroy({ children: true });
    this.grainTexture.destroy(true);
    if (this.kit) releaseArtKit(this.app.renderer);
  }
}
