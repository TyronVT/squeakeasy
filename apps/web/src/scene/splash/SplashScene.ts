'use client';
import { Container, FillGradient, Graphics, Sprite, type Application, type Ticker } from 'pixi.js';
import { ArtKit, type PartSprite } from '@/art/ArtKit';
import { Mouse } from '@/art/Mouse';
import { Pen } from '@/art/pen';
import { fxParts } from '@/art/parts/fx';
import { mouseParts } from '@/art/parts/mouse';
import { PICKAXE_PAWS, pickaxeParts } from '@/art/parts/pickaxe';
import { LANTERN_GLOW_Y, taperPts, tilesParts } from '@/art/parts/tiles';
import { rng } from '@/art/rng';
import { circlePts, ellipsePts, roundRectPts, type Pts } from '@/art/shapes';
import { C } from '@/art/tokens';
import { CEILING_Y, GROUP, HAULER, MINERS, STEP, faceX, splashLayout, type MinerRole, type SplashLayout } from './layout';
import { splashParts } from './parts';
import { ParticlePool } from './pool';
import { PROP_SCALE, REST, SHOULDER, SWING, ballistic, crossed, poseTip, restPose, swingPose, type SwingPose } from './swing';

/*
 * Home splash (UI revision): a storybook cross-section of a mine under the burrow at lantern
 * light. Three miners swing pickaxes up a dug staircase of gold-seamed rock, the hauler spins
 * round to catch nuggets in his sack. Everything is baked once (SPEC §7.3); per frame only
 * sprite transforms change. Layers, back to front:
 *
 *   root
 *   └ cam            breathing zoom + shake, pivot at the hero
 *     ├ far          cavity back wall, distant arches          parallax 0.3
 *     ├ mid          strata, ceiling lip, roots, beams, lanterns parallax 0.6
 *     ├ action       floor, rock staircase, mice, particles     parallax 1
 *     └ fore         foreground rocks, dust motes               parallax 1.5
 *   overlay          screen-space vignette + calm HUD bands (not parallaxed)
 *
 * Two looks (docs/ui-revision.md "Theming"): 'dark' is the lantern-lit night; 'light' is the
 * daylight burrow: the same art under a warmer, brighter ambient, sun shafts falling through
 * cracks in the ceiling, a sky-pale top band, a lighter vignette and softer lanterns. Only the
 * environment changes; the art tokens (mice, gold, outlines) stay the same in both.
 */

const NIGHT = 0x120a07;
/** Daylight: shade colour (warm umber, not black), haze and sun tints. */
const DAY_SHADE = 0x4a2d1f;
const DAY_HAZE = 0xfbefd6;
const SUN = 0xfff4d6;
const DAY_LIFT = 0xffd9a0;
const PARALLAX = { far: 0.3, mid: 0.6, action: 1, fore: 1.5 } as const;
/** Pointer parallax amplitude at factor 1, px. */
const POINTER_PX = { x: 26, y: 12 } as const;
/** Slow ambient drift amplitude at factor 1, px, and periods in s. */
const DRIFT = { x: 9, y: 4, px: 23, py: 17 } as const;
/** Overscan around the view, world units (parallax and shake never show an edge). */
const OVER = 90;
const NUGGET_G = 520;
/** First support frame and spacing along the tunnel (group space). */
const BEAM_X0 = HAULER.x + 92;
const BEAM_GAP = 230;
const MINER_PERIODS: Record<MinerRole, number> = { tank: 1.62, scout: 1.86, leader: 2.08 };
const MINER_PHASE: Record<MinerRole, number> = { tank: 0, scout: 0.38, leader: 0.7 };

export interface SplashSettings {
  reducedMotion: boolean;
  lowPower: boolean;
  /** Fine pointer (mouse): enables pointer parallax. */
  finePointer: boolean;
}

/** Mix colour c toward `to` by t (0 = c). */
export function mix(c: number, to: number, t: number): number {
  const ch = (v: number, s: number) => (v >> s) & 255;
  const m = (s: number) => Math.round(ch(c, s) + (ch(to, s) - ch(c, s)) * t);
  return (m(16) << 16) | (m(8) << 8) | m(0);
}

export type SplashTheme = 'light' | 'dark';

/** Environment look per theme: everything theme-dependent the scene paints. */
interface Look {
  /** Shade an art colour by t (0 = as is): night darkens toward black-brown, day only a little toward umber. */
  shade: (c: number, t: number) => number;
  /** Colour of screen grades (vignette, floor shade, bottom band). */
  grade: number;
  vignette: readonly [mid: number, edge: number];
  /** Calm right share behind the tiles (landscape): colour and edge alpha. */
  calm: { color: number; a: number };
  top: { color: number; a: number };
  bottom: { color: number; a: number };
  /** Warm multiply over the cast. */
  castTint: number;
  /** Lantern glow / pool / lamp multiplier. */
  glow: number;
  /** Sun shafts through ceiling cracks. */
  sun: boolean;
}

const LOOKS: Record<SplashTheme, Look> = {
  dark: {
    shade: (c, t) => mix(c, NIGHT, t),
    grade: NIGHT,
    vignette: [0.06, 0.6],
    calm: { color: NIGHT, a: 0.42 },
    top: { color: NIGHT, a: 0.78 },
    bottom: { color: NIGHT, a: 0.7 },
    castTint: 0xfff0de,
    glow: 1,
    sun: false,
  },
  light: {
    // A third of the night's shading, toward umber, plus a faint warm lift: lit soil, still rich.
    shade: (c, t) => mix(mix(c, DAY_SHADE, t * 0.32), DAY_LIFT, 0.07),
    grade: DAY_SHADE,
    vignette: [0.02, 0.3],
    calm: { color: DAY_HAZE, a: 0.3 },
    top: { color: DAY_HAZE, a: 0.72 },
    bottom: { color: DAY_SHADE, a: 0.5 },
    castTint: 0xffffff,
    glow: 0.6,
    sun: true,
  },
};

/** Ceiling lip height at x (the lowest strata edge drawn by drawMid: seed 3, amplitude 7). */
const lipY = (x: number) => CEILING_Y + 2 + Math.sin(x * 0.031 + 3) * 7 + Math.sin(x * 0.077 + 6) * 7 * 0.45;

const rgba = (c: number, a: number) => `rgba(${(c >> 16) & 255}, ${(c >> 8) & 255}, ${c & 255}, ${a})`;

// ------------------------------------------------------------------ actors

class Miner {
  readonly hold = new Container({ label: 'pickaxe' });
  readonly paw: PartSprite;
  readonly period: number;
  u: number;
  swings = 0;
  restAt: number;
  resting = false;
  restT = 0;
  sweated = false;
  faceUntil = 0;
  pose: SwingPose = swingPose(0);

  constructor(
    kit: ArtKit,
    readonly mouse: Mouse,
    readonly role: MinerRole,
    readonly wiper: boolean,
    private readonly rand: () => number,
  ) {
    this.period = MINER_PERIODS[role];
    this.u = MINER_PHASE[role];
    this.restAt = this.nextRest();
    // Pickaxe on a shoulder pivot, in front of the body but behind the head (it swings back over it).
    this.hold.position.set(SHOULDER.x, SHOULDER.y);
    this.hold.scale.set(PROP_SCALE);
    this.hold.addChild(kit.sprite('prop.pickaxe'));
    for (const p of PICKAXE_PAWS) {
      const s = kit.sprite('prop.paw');
      s.position.set(p.x, p.y);
      this.hold.addChild(s);
    }
    mouse.body.addChildAt(this.hold, mouse.body.getChildIndex(mouse.head));
    // Free paw for the brow wipe, in head space so it follows the head.
    this.paw = kit.sprite('prop.paw');
    this.paw.visible = false;
    mouse.head.addChild(this.paw);
  }

  private nextRest(): number {
    return this.wiper ? 3 + Math.floor(this.rand() * 3) : Infinity;
  }

  applyPose(p: SwingPose): void {
    this.pose = p;
    this.hold.rotation = p.arm;
    this.mouse.body.rotation = p.lean;
    this.mouse.body.scale.set(p.sx, p.sy);
  }

  /** Advance by dt; returns true on the impact frame. */
  step(dt: number, time: number): boolean {
    const m = this.mouse;
    if (this.resting) {
      this.restT += dt;
      const v = this.restT / REST.dur;
      const r = restPose(v);
      this.applyPose({ arm: r.arm, lean: r.lean, sx: 1, sy: 1 });
      if (r.paw) {
        this.paw.visible = true;
        this.paw.position.set(r.paw.x, r.paw.y);
      } else this.paw.visible = false;
      m.head.rotation = r.head;
      if (!this.sweated && v > 0.12) {
        this.sweated = true;
        m.sweat();
      }
      if (m.faceName !== r.face) m.setFace(r.face);
      if (v >= 1) {
        this.resting = false;
        this.paw.visible = false;
        m.head.rotation = 0;
        m.setFace('neutral');
        this.u = 0;
      }
      return false;
    }
    const u0 = this.u;
    this.u += dt / this.period;
    const hit = crossed(u0, this.u, SWING.impact);
    if (this.u >= 1) {
      this.u -= 1;
      this.swings++;
      if (this.swings >= this.restAt) {
        this.swings = 0;
        this.restAt = this.nextRest();
        this.resting = true;
        this.restT = 0;
        this.sweated = false;
      }
    }
    this.applyPose(swingPose(this.u));
    if (hit) {
      // Effort: eyes squeezed shut for a beat on contact.
      m.setFace('blink');
      this.faceUntil = time + 0.16;
    } else if (this.faceUntil > 0 && time >= this.faceUntil) {
      this.faceUntil = 0;
      if (m.faceName === 'blink' || m.faceName === 'happy') m.setFace('neutral');
    }
    return hit;
  }

  /** Pick tip in the parent (action) space. */
  tip(): { x: number; y: number } {
    const t = poseTip(this.pose);
    return { x: this.mouse.x + this.mouse.facing * t.x, y: this.mouse.y + t.y };
  }
}

interface Lantern {
  c: Container;
  glow: Sprite;
  /** Glow offset below the hook (it lives in the lights layer and follows the sway). */
  glowY: number;
  cone: Sprite | null;
  amp: number;
  speed: number;
  phase: number;
  base: number;
}

interface Mote {
  s: Sprite;
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  a: number;
  layer: 'mid' | 'fore';
}

interface Nugget {
  s: PartSprite;
  x: number;
  y: number;
  vx: number;
  vy: number;
  t: number;
  dur: number;
}

interface Glint {
  s: Sprite;
  t: number;
  dur: number;
}

/** Sack anchor on the hauler (Mouse.ts SACK_REST) and the sack's mouth in sack space. */
const SACK_REST = { x: -9, y: -13 } as const;
const SACK_MOUTH = { x: -11, y: -26 } as const;

// ------------------------------------------------------------------ scene

export class SplashScene {
  readonly kit: ArtKit;
  private readonly root = new Container({ label: 'splash' });
  private readonly cam = new Container({ label: 'cam' });
  private readonly far = new Container({ label: 'far' });
  private readonly mid = new Container({ label: 'mid' });
  private readonly action = new Container({ label: 'action' });
  private readonly fore = new Container({ label: 'fore' });
  private readonly farG = new Graphics();
  private readonly midG = new Graphics();
  private readonly floorG = new Graphics();
  private readonly rockG = new Graphics();
  private readonly foreG = new Graphics();
  private readonly overlay = new Graphics();
  /** Daylight only: sun shafts through ceiling cracks (mid layer, behind the action). */
  private readonly sunG = new Graphics({ label: 'sun' });
  private readonly shafts = new Container({ label: 'shafts' });
  private shaftG: Graphics[] = [];
  /** The shafts' gradients (own GPU textures; the overlay's are in `gradients`). */
  private sunGradients: FillGradient[] = [];
  /** Gradients own GPU textures: destroyed on every redraw and on destroy. */
  private gradients: FillGradient[] = [];
  private readonly cast = new Container({ label: 'cast' });
  private readonly fxLow = new Container({ label: 'fxLow' });
  private readonly fxAdd = new Container({ label: 'fxAdd' });
  private readonly motesMid = new Container({ label: 'motesMid' });
  private readonly motesFore = new Container({ label: 'motesFore' });
  /**
   * Light emitters drawn above the screen grade so the vignette never greys them out: twins of
   * cam / mid / action / fore that copy their transforms every frame.
   */
  private readonly lights = new Container({ label: 'lights' });
  private readonly lightMid = new Container({ label: 'lightMid' });
  private readonly lightAction = new Container({ label: 'lightAction' });
  private readonly lightFore = new Container({ label: 'lightFore' });
  private readonly pool: ParticlePool;
  private readonly sparkPool: ParticlePool;
  private readonly miners: Miner[] = [];
  private readonly hauler: Mouse;
  private readonly lanterns: Lantern[] = [];
  private readonly motes: Mote[] = [];
  private readonly glints: Glint[] = [];
  private readonly glintSpots: { x: number; y: number }[] = [];
  private readonly lampSpot: Sprite;
  /** Big soft light pools around the dig (flicker with the hero lantern). */
  private readonly lightPools: { s: Sprite; base: number }[] = [];
  private nugget: Nugget | null = null;
  private haulerTurn: { from: number; to: number; t: number; dur: number } | null = null;
  private haulerState: 'watch' | 'ready' | 'celebrate' = 'watch';
  private haulerTimer = 0;
  private haulerLookAt = 5;
  private sackFill = 0.5;
  private sackPop = 0;
  private impacts = 0;
  private nextNuggetIn = 3;
  private glintIn = 0.6;
  private shakeAmp = 0;
  /** Light pulse from the latest strike (1 = just hit), decays per frame. */
  private flashGlow = 0;
  private shakeT = 0;
  private time = 0;
  private layout: SplashLayout;
  private size = { w: 1, h: 1 };
  private pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  private settings: SplashSettings;
  private theme: SplashTheme;
  private look: Look;
  private readonly rand = rng(0x5eed);
  private readonly tick = (t: Ticker) => this.update(Math.min(0.1, t.deltaMS / 1000));
  private detachBoil: (() => void) | null = null;

  constructor(
    private readonly app: Application,
    settings: SplashSettings,
    theme: SplashTheme = 'dark',
  ) {
    this.settings = { ...settings };
    this.theme = theme;
    this.look = LOOKS[theme];
    const w = app.screen.width;
    const h = app.screen.height;
    this.size = { w, h };
    this.layout = splashLayout(w, h);
    // Parts are drawn at UNIT 64 and shown at k px per unit: bake at that density so mice stay crisp.
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const res = Math.min(settings.lowPower ? 2.5 : 4, Math.max(1, (settings.lowPower ? 1 : dpr) * this.layout.k));
    const tiles = tilesParts.filter((p) => p.key === 'tile.lantern');
    this.kit = ArtKit.bake(app.renderer, [...mouseParts, ...fxParts, ...tiles, ...pickaxeParts, ...splashParts], {
      resolution: res,
      boilVariants: !settings.lowPower,
    });

    app.stage.addChild(this.root);
    this.root.addChild(this.cam, this.overlay, this.lights);
    this.lights.addChild(this.lightMid, this.lightAction, this.lightFore);
    this.cam.addChild(this.far, this.mid, this.action, this.fore);
    this.far.addChild(this.farG);
    this.mid.addChild(this.shafts, this.midG, this.sunG);
    this.shafts.blendMode = 'add';
    this.action.addChild(this.floorG, this.rockG, this.cast, this.fxLow);
    this.fore.addChild(this.foreG);
    this.lightMid.addChild(this.motesMid);
    this.lightAction.addChild(this.fxAdd);
    this.lightFore.addChild(this.motesFore);
    this.fxAdd.blendMode = 'add';
    this.motesMid.blendMode = 'add';
    this.motesFore.blendMode = 'add';
    // Lantern-lit cast: a warm multiply over the bright fur reads as night without losing the outlines.
    this.cast.tint = this.look.castTint;

    this.pool = new ParticlePool(this.fxLow, 70);
    this.sparkPool = new ParticlePool(this.fxAdd, 70);

    // Lamp light spot on the leader's rock face.
    this.lampSpot = new Sprite(this.kit.texture('splash.glow'));
    this.lampSpot.blendMode = 'add';
    this.lampSpot.position.set(faceX(2) + 4, MINERS[2]!.y - 22);
    this.lampSpot.scale.set(0.55, 0.75);

    // Cast: leader (top step) first so lower miners overlap the ledge edges in front of it.
    for (const def of [...MINERS].reverse()) {
      const m = new Mouse(this.kit, def.role);
      m.facing = -1;
      m.position.set(def.x, def.y);
      this.cast.addChild(m);
      this.miners.push(new Miner(this.kit, m, def.role, def.role === 'tank' || def.role === 'scout', this.rand));
    }
    // The scout rests far less often than the tank.
    const scout = this.miners.find((x) => x.role === 'scout');
    if (scout) scout.restAt = 9;
    this.hauler = new Mouse(this.kit, 'hauler');
    this.hauler.facing = -1;
    this.hauler.position.set(HAULER.x, HAULER.y);
    this.hauler.setSackFill(this.sackFill);
    this.cast.addChild(this.hauler);
    this.action.addChildAt(this.lampSpot, this.action.getChildIndex(this.cast));
    const pool = (parent: Container, at: number, x: number, y: number, sx: number, sy: number, base: number) => {
      const s = new Sprite(this.kit.texture('splash.glow'));
      s.anchor.set(0.5);
      s.blendMode = 'add';
      s.position.set(x, y);
      s.scale.set(sx, sy);
      s.alpha = base;
      parent.addChildAt(s, at);
      this.lightPools.push({ s, base });
    };
    pool(this.far, 1, -60, -110, 5.2, 3.6, 0.55);
    pool(this.action, this.action.getChildIndex(this.cast), faceX(1) + 40, -70, 2.8, 2.2, 0.32);

    this.buildLanterns();
    this.buildMotes();
    for (let i = 0; i < 4; i++) {
      const s = new Sprite(this.kit.texture('fx.sparkle'));
      s.anchor.set(this.kit.texture('fx.sparkle').defaultAnchor?.x ?? 0.5, this.kit.texture('fx.sparkle').defaultAnchor?.y ?? 0.5);
      s.visible = false;
      this.fxAdd.addChild(s);
      this.glints.push({ s, t: 0, dur: 0 });
    }

    this.detachBoil = this.kit.boil.attach(app.ticker);
    app.ticker.add(this.tick);
    this.applySettings(settings);
    this.resize(w, h);
  }

  // ---------------------------------------------------------------- public

  resize(w: number, h: number): void {
    this.size = { w: Math.max(1, w), h: Math.max(1, h) };
    this.layout = splashLayout(this.size.w, this.size.h);
    this.redraw();
    this.placeMotes();
    this.placeLayers();
    if (this.settings.reducedMotion) this.composeStill();
  }

  /**
   * Switch the environment look in place (no rebuild, no re-bake): the baked geometry is redrawn
   * with the new palette and one frame is rendered right away, so a view-transition snapshot taken
   * after the theme flips already shows the new look.
   */
  setTheme(theme: SplashTheme): void {
    if (theme === this.theme) return;
    this.theme = theme;
    this.look = LOOKS[theme];
    this.cast.tint = this.look.castTint;
    this.redraw();
    if (this.settings.reducedMotion) {
      this.composeStill();
      return;
    }
    this.updateLanterns(this.time);
    this.updateShafts(this.time);
    this.app.render();
  }

  private redraw(): void {
    this.drawFar();
    this.drawMid();
    this.drawSun();
    this.drawFloor();
    this.drawRock();
    this.drawFore();
    this.drawOverlay();
  }

  applySettings(s: SplashSettings): void {
    this.settings = { ...s };
    const budget = s.lowPower ? 0.45 : 1;
    this.pool.budget = budget;
    this.sparkPool.budget = budget;
    const moteCount = s.lowPower ? 14 : this.motes.length;
    this.motes.forEach((m, i) => (m.s.visible = i < moteCount));
    for (const mm of [...this.miners.map((x) => x.mouse), this.hauler]) {
      mm.reducedMotion = s.reducedMotion;
      mm.setFrozen(s.reducedMotion);
    }
    if (s.reducedMotion) {
      this.app.ticker.stop();
      this.composeStill();
    } else if (!document.hidden) {
      this.app.ticker.start();
    }
  }

  /** Pointer in client px relative to the canvas (desktop parallax). */
  setPointer(x: number, y: number): void {
    this.pointer.tx = Math.max(-0.5, Math.min(0.5, x / this.size.w - 0.5));
    this.pointer.ty = Math.max(-0.5, Math.min(0.5, y / this.size.h - 0.5));
  }

  /** Pause/resume for tab visibility (a still scene stays stopped). */
  setVisible(visible: boolean): void {
    if (visible && !this.settings.reducedMotion) this.app.ticker.start();
    else this.app.ticker.stop();
  }

  destroy(): void {
    this.app.ticker.remove(this.tick);
    this.detachBoil?.();
    this.detachBoil = null;
    this.root.destroy({ children: true });
    for (const gr of this.gradients) gr.destroy();
    this.gradients = [];
    this.shaftG = [];
    for (const gr of this.sunGradients) gr.destroy();
    this.sunGradients = [];
    this.kit.destroy();
  }

  // ---------------------------------------------------------------- frame

  private update(dt: number): void {
    if (this.settings.reducedMotion) return;
    this.time += dt;
    const t = this.time;

    for (const m of this.miners) {
      if (m.step(dt, t)) this.onImpact(m);
    }
    this.updateHauler(dt);
    this.updateNugget(dt);
    this.pool.update(dt);
    this.sparkPool.update(dt);
    this.updateLanterns(t);
    this.updateShafts(t);
    this.updateMotes(dt, t);
    this.updateGlints(dt);
    this.placeLayers();
  }

  private placeLayers(): void {
    const { k, ox, oy } = this.layout;
    const t = this.time;
    const still = this.settings.reducedMotion;
    const lp = this.settings.lowPower;
    const p = this.pointer;
    if (!still && !lp && this.settings.finePointer) {
      const a = Math.min(1, (1 / 60) * 3);
      p.x += (p.tx - p.x) * a;
      p.y += (p.ty - p.y) * a;
    } else {
      p.x = p.y = 0;
    }
    const dx = still || lp ? 0 : Math.sin((t / DRIFT.px) * Math.PI * 2) * DRIFT.x;
    const dy = still || lp ? 0 : Math.sin((t / DRIFT.py) * Math.PI * 2) * DRIFT.y;
    const place = (c: Container, f: number) => {
      c.scale.set(k);
      c.position.set(ox + (dx - p.x * POINTER_PX.x) * f, oy + (dy - p.y * POINTER_PX.y) * f);
    };
    place(this.far, PARALLAX.far);
    place(this.mid, PARALLAX.mid);
    place(this.action, PARALLAX.action);
    place(this.fore, PARALLAX.fore);
    place(this.lightMid, PARALLAX.mid);
    place(this.lightAction, PARALLAX.action);
    place(this.lightFore, PARALLAX.fore);

    // Camera breathing around the hero, plus decaying shake.
    const hx = this.layout.hero.x + this.layout.hero.w / 2;
    const hy = this.layout.hero.y + this.layout.hero.h / 2;
    const breathe = still ? 1 : 1 + 0.008 * Math.sin(t * 0.55);
    let sx = 0;
    let sy = 0;
    if (this.shakeAmp > 0.05) {
      this.shakeT += 1 / 60;
      sx = Math.sin(this.shakeT * 71) * this.shakeAmp;
      sy = Math.cos(this.shakeT * 53) * this.shakeAmp * 0.6;
      this.shakeAmp *= 0.86;
    } else this.shakeAmp = 0;
    for (const c of [this.cam, this.lights]) {
      c.pivot.set(hx, hy);
      c.position.set(hx + sx, hy + sy);
      c.scale.set(breathe);
    }
  }

  private onImpact(m: Miner): void {
    const p = m.tip();
    const dir = -1; // debris flies back out of the rock face, toward +x
    const lp = this.settings.lowPower;
    // Contact flash.
    this.sparkPool.spawn({
      x: p.x, y: p.y, texture: this.kit.texture('splash.impact'),
      life: 0.14, s0: 0.7, s1: 1.9, a0: 1, fade: 0.8, rot: this.rand() * Math.PI, blend: 'add',
    });
    this.sparkPool.spawn({
      x: p.x, y: p.y, texture: this.kit.texture('splash.ring'), life: 0.28, s0: 0.25, s1: 1.7, a0: 0.9, fade: 1, blend: 'add',
    });
    this.flashGlow = 1;
    // Sparks: fast hot streaks fanning out of the face, falling.
    const sparks = this.sparkPool.n(12);
    for (let i = 0; i < sparks; i++) {
      const a = -Math.PI * (0.05 + this.rand() * 0.6);
      const v = 180 + this.rand() * 260;
      this.sparkPool.spawn({
        x: p.x, y: p.y, texture: this.kit.texture('splash.spark'),
        vx: -dir * Math.cos(a) * v, vy: Math.sin(a) * v, g: 620, drag: 0.35,
        life: 0.28 + this.rand() * 0.34, s0: 1.1 + this.rand() * 0.7, s1: 0.3, fade: 0.5, align: true, blend: 'add',
      });
    }
    // Rock chips: outlined shards with spin, bouncing out and down.
    const chips = this.pool.n(lp ? 2 : 4);
    const keys = ['splash.chip.a', 'splash.chip.b', 'splash.chip.c'];
    for (let i = 0; i < chips; i++) {
      const a = -Math.PI * (0.1 + this.rand() * 0.45);
      const v = 70 + this.rand() * 120;
      this.pool.spawn({
        x: p.x + 2, y: p.y, texture: this.kit.texture(keys[i % 3]!),
        vx: -dir * Math.cos(a) * v, vy: Math.sin(a) * v, g: 700, drag: 0.6,
        life: 0.55 + this.rand() * 0.35, spin: (this.rand() - 0.5) * 18, s0: 1.1 + this.rand() * 0.6, s1: 0.8, fade: 0.3,
        tint: 0xd9c2a8,
      });
    }
    // Dust: soft puffs that swell and drift up.
    const dust = this.pool.n(3);
    for (let i = 0; i < dust; i++) {
      this.pool.spawn({
        x: p.x + 3 + this.rand() * 6, y: p.y + (this.rand() - 0.5) * 8, texture: this.kit.texture('splash.dust'),
        vx: 14 + this.rand() * 26, vy: -10 - this.rand() * 18, drag: 0.4,
        life: 0.8 + this.rand() * 0.6, s0: 0.45, s1: 1.5 + this.rand() * 0.6, a0: 0.85, fade: 0.7,
        rot: this.rand() * 6,
      });
    }
    this.impacts++;
    this.nextNuggetIn--;
    if (this.nextNuggetIn <= 0 && !this.nugget && this.haulerState === 'watch') {
      this.nextNuggetIn = 3 + Math.floor(this.rand() * 3);
      this.launchNugget(p);
      // The miner whose strike popped it cheers.
      m.mouse.setFace('happy');
      m.faceUntil = this.time + 0.9;
    }
  }

  // ---------------------------------------------------------------- nugget + hauler

  private sackMouth(): { x: number; y: number } {
    const sc = 0.6 + 0.6 * this.sackFill;
    // Hauler faces +x when catching: the sack (on his back) opens toward the dig.
    return {
      x: HAULER.x + SACK_REST.x + SACK_MOUTH.x * sc,
      y: HAULER.y + SACK_REST.y + SACK_MOUTH.y * sc,
    };
  }

  private launchNugget(from: { x: number; y: number }): void {
    const target = this.sackMouth();
    const dur = 0.95;
    const v = ballistic(from, target, dur, NUGGET_G);
    const s = this.kit.sprite('splash.nugget');
    s.position.set(from.x, from.y);
    s.scale.set(1.3);
    this.fxLow.addChild(s);
    this.nugget = { s, x: from.x, y: from.y, vx: v.vx, vy: v.vy, t: 0, dur };
    this.shakeAmp = 4;
    this.ceilingTrickle();
    // Gold burst at the pop: a little ring of loot sparkle.
    this.sparkPool.spawn({
      x: from.x, y: from.y, texture: this.kit.texture('fx.sparkle'), life: 0.4, s0: 0.4, s1: 1.6, fade: 0.6, blend: 'add',
    });
    // Hauler spins round to offer the sack.
    this.hauler.setFace('worried');
    this.haulerTurn = { from: -1, to: 1, t: 0, dur: 0.24 };
    this.haulerState = 'ready';
  }

  /** The big strike shakes loose a trickle of dust and grit from the ceiling. */
  private ceilingTrickle(): void {
    const spots = this.settings.lowPower ? 1 : 2;
    for (let k = 0; k < spots; k++) {
      const x = GROUP.left + 60 + this.rand() * (HAULER.x - GROUP.left);
      const n = this.pool.n(5);
      for (let i = 0; i < n; i++) {
        const dust = i % 2 === 0;
        this.pool.spawn({
          x: x + (this.rand() - 0.5) * 10, y: CEILING_Y + 6,
          texture: this.kit.texture(dust ? 'splash.dust' : 'splash.chip.b'),
          vx: (this.rand() - 0.5) * 10, vy: 10 + this.rand() * 40, g: dust ? 60 : 420, drag: dust ? 0.5 : 0.9,
          life: dust ? 1.4 : 0.9, s0: dust ? 0.25 : 0.6, s1: dust ? 0.8 : 0.5, a0: dust ? 0.55 : 1, fade: 0.5,
          spin: (this.rand() - 0.5) * 8, rot: this.rand() * 6, tint: dust ? 0xffffff : 0xd9c2a8,
        });
      }
    }
  }

  private updateNugget(dt: number): void {
    const n = this.nugget;
    if (!n) return;
    n.t += dt;
    n.vy += NUGGET_G * dt;
    n.x += n.vx * dt;
    n.y += n.vy * dt;
    n.s.position.set(n.x, n.y);
    n.s.rotation += dt * 9;
    // Trail of tiny sparkles.
    if (!this.settings.lowPower && this.rand() < 0.5) {
      this.sparkPool.spawn({
        x: n.x, y: n.y, texture: this.kit.texture('splash.mote'), life: 0.35, s0: 1.4, s1: 0.2, fade: 0.8, blend: 'add',
      });
    }
    if (n.t >= n.dur) {
      n.s.destroy();
      this.nugget = null;
      this.onCatch();
    }
  }

  private onCatch(): void {
    const mouth = this.sackMouth();
    this.sackFill = Math.min(1, this.sackFill + 0.12);
    this.sackPop = 1;
    const sparkles = this.sparkPool.n(5);
    for (let i = 0; i < sparkles; i++) {
      const a = -Math.PI * (0.15 + 0.7 * (i / Math.max(1, sparkles - 1)));
      this.sparkPool.spawn({
        x: mouth.x, y: mouth.y, texture: this.kit.texture('fx.sparkle'),
        vx: Math.cos(a) * 90, vy: Math.sin(a) * 90, drag: 0.1, life: 0.55, s0: 0.75, s1: 0.2, fade: 0.6, blend: 'add',
      });
    }
    this.sparkPool.spawn({
      x: mouth.x, y: mouth.y, texture: this.kit.texture('splash.impact'), life: 0.16, s0: 0.4, s1: 1, fade: 0.8, blend: 'add',
    });
    this.hauler.celebrate(1);
    this.haulerState = 'celebrate';
    this.haulerTimer = 0.9;
  }

  private updateHauler(dt: number): void {
    const h = this.hauler;
    const turn = this.haulerTurn;
    if (turn) {
      turn.t += dt;
      const t = Math.min(1, turn.t / turn.dur);
      const e = 0.5 - 0.5 * Math.cos(Math.PI * t);
      h.rig.scale.x = turn.from + (turn.to - turn.from) * e;
      // A tiny hop while turning, stretching tall as he spins (hides the paper-thin mid-flip).
      h.rig.y = -Math.sin(Math.PI * t) * 6;
      h.rig.scale.y = 1 + 0.12 * Math.sin(Math.PI * t);
      if (t >= 1) {
        h.facing = turn.to as 1 | -1;
        h.rig.y = 0;
        h.rig.scale.y = 1;
        this.haulerTurn = null;
      }
    }
    if (this.sackPop > 0) {
      this.sackPop = Math.max(0, this.sackPop - dt * 3.2);
      const base = 0.6 + 0.6 * this.sackFill;
      const pop = Math.sin(this.sackPop * Math.PI) * 0.28;
      h.sack?.scale.set(base * (1 + pop), base * (1 - pop * 0.5));
    } else {
      // The sack slowly "empties" into the cart off-screen, so it keeps having room.
      this.sackFill = Math.max(0.5, this.sackFill - dt * 0.012);
      h.setSackFill(this.sackFill);
    }
    if (this.haulerState === 'celebrate') {
      this.haulerTimer -= dt;
      if (this.haulerTimer <= 0) {
        this.haulerState = 'watch';
        h.setFace('neutral');
        this.haulerTurn = { from: 1, to: -1, t: 0, dur: 0.3 };
        this.haulerLookAt = 4 + this.rand() * 4;
      }
    } else if (this.haulerState === 'watch' && !turn) {
      this.haulerLookAt -= dt;
      if (this.haulerLookAt <= 0) {
        this.haulerLookAt = 7 + this.rand() * 5;
        h.lookAround();
      }
    }
  }

  // ---------------------------------------------------------------- ambience

  private buildLanterns(): void {
    const glowTex = this.kit.texture('splash.glow');
    const coneTex = this.kit.texture('splash.cone');
    const add = (x: number, y: number, rope: number, scale: number, base: number, cone: boolean) => {
      const c = new Container({ label: 'lantern' });
      c.position.set(x, y);
      if (rope > 0) {
        const g = new Graphics();
        new Pen(g, 0, () => 0).line([0, 0, 0, -rope], { width: 1.8, color: C.outline });
        c.addChild(g);
      }
      const lamp = this.kit.sprite('tile.lantern');
      lamp.scale.set(scale);
      c.addChild(lamp);
      const glow = new Sprite(glowTex);
      glow.anchor.set(0.5);
      glow.position.set(x, y + LANTERN_GLOW_Y * scale);
      glow.scale.set(scale * 1.25);
      glow.blendMode = 'add';
      let coneS: Sprite | null = null;
      if (cone) {
        coneS = new Sprite(coneTex);
        coneS.anchor.set(0.5, 0);
        coneS.position.set(0, 30 * scale);
        coneS.scale.set(scale * 0.9);
        coneS.blendMode = 'add';
        c.addChildAt(coneS, 0);
      }
      this.lightMid.addChild(glow);
      this.mid.addChild(c);
      this.lanterns.push({
        c, glow, glowY: LANTERN_GLOW_Y * scale, cone: coneS, amp: 0.04 + this.rand() * 0.05, speed: 0.9 + this.rand() * 0.5, phase: this.rand() * 6, base,
      });
    };
    // Hero lantern over the dig, hung from the ceiling.
    add(-34, CEILING_Y + 64, 64, 2.1, 1, true);
    // Lanterns along the tunnel, hung from the beams (they sit in the calmer right side, dimmer).
    for (let i = 0; i < 6; i++) add(BEAM_X0 + i * BEAM_GAP + 26, CEILING_Y + 22, 10, 1.25, 0.6 - i * 0.06, i === 0);
  }

  private updateLanterns(t: number): void {
    const glow = this.look.glow;
    for (const l of this.lanterns) {
      l.c.rotation = Math.sin(t * l.speed + l.phase) * l.amp;
      l.glow.position.set(l.c.x - Math.sin(l.c.rotation) * l.glowY, l.c.y + Math.cos(l.c.rotation) * l.glowY);
      const flick =
        0.88 + 0.07 * Math.sin(t * 11 + l.phase) + 0.05 * Math.sin(t * 23.7 + l.phase * 2) + (this.rand() < 0.02 ? -0.12 : 0);
      l.glow.alpha = l.base * flick * glow;
      if (l.cone) l.cone.alpha = l.base * (0.75 + 0.25 * flick) * glow;
    }
    const hero = this.lanterns[0];
    this.flashGlow = Math.max(0, this.flashGlow - 0.12);
    if (hero) for (const p of this.lightPools) p.s.alpha = p.base * (hero.glow.alpha / hero.base) + 0.12 * this.flashGlow;
    const leader = this.miners.find((m) => m.role === 'leader')?.mouse;
    const lamp = 0.85 + 0.1 * Math.sin(t * 9.3) + 0.05 * Math.sin(t * 27);
    if (leader?.lampCone) leader.lampCone.alpha = lamp;
    this.lampSpot.alpha = 0.55 * lamp * glow;
  }

  /** Sun shafts breathe slowly (a cloud drifting over the cracks), each on its own beat. */
  private updateShafts(t: number): void {
    if (!this.look.sun) return;
    this.shaftG.forEach((g, i) => {
      g.alpha = 0.82 + 0.18 * Math.sin(t * (0.35 + i * 0.07) + i * 1.9);
    });
  }

  private buildMotes(): void {
    const tex = this.kit.texture('splash.mote');
    for (let i = 0; i < 46; i++) {
      const s = new Sprite(tex);
      s.anchor.set(0.5);
      const layer = i % 3 === 0 ? 'fore' : 'mid';
      (layer === 'fore' ? this.motesFore : this.motesMid).addChild(s);
      this.motes.push({
        s, x: 0, y: 0, vx: (this.rand() - 0.5) * 8, vy: -2 - this.rand() * 6, phase: this.rand() * 10,
        a: 0.3 + this.rand() * 0.6, layer,
      });
    }
  }

  private placeMotes(): void {
    const v = this.layout.view;
    for (const m of this.motes) {
      m.x = v.left + this.rand() * (v.right - v.left);
      m.y = v.top + this.rand() * (v.bottom - v.top);
      m.s.scale.set(m.layer === 'fore' ? 1 + this.rand() * 0.7 : 0.6 + this.rand() * 0.5);
      m.s.position.set(m.x, m.y);
      m.s.alpha = m.a * 0.6;
    }
  }

  private updateMotes(dt: number, t: number): void {
    const v = this.layout.view;
    const w = v.right - v.left + 40;
    const h = v.bottom - v.top + 40;
    for (const m of this.motes) {
      if (!m.s.visible) continue;
      m.x += (m.vx + Math.sin(t * 0.7 + m.phase) * 5) * dt;
      m.y += m.vy * dt;
      if (m.y < v.top - 20) m.y += h;
      if (m.x < v.left - 20) m.x += w;
      else if (m.x > v.right + 20) m.x -= w;
      m.s.position.set(m.x, m.y);
      m.s.alpha = m.a * (0.55 + 0.45 * Math.sin(t * 1.3 + m.phase));
    }
  }

  private updateGlints(dt: number): void {
    this.glintIn -= dt;
    if (this.glintIn <= 0 && this.glintSpots.length > 0) {
      this.glintIn = 0.35 + this.rand() * 0.8;
      const g = this.glints.find((x) => x.dur === 0);
      if (g) {
        const spot = this.glintSpots[Math.floor(this.rand() * this.glintSpots.length)]!;
        g.s.position.set(spot.x, spot.y);
        g.t = 0;
        g.dur = 0.5 + this.rand() * 0.3;
        g.s.visible = true;
      }
    }
    for (const g of this.glints) {
      if (g.dur === 0) continue;
      g.t += dt;
      const k = g.t / g.dur;
      if (k >= 1) {
        g.dur = 0;
        g.s.visible = false;
        continue;
      }
      g.s.scale.set(Math.sin(k * Math.PI) * 0.7);
      g.s.rotation = k * 1.2;
    }
  }

  /** Reduced motion: one composed frame, no loop (SPEC §9.6). */
  private composeStill(): void {
    const poses: Record<MinerRole, number> = { tank: 0.4, scout: SWING.impact + 0.01, leader: 0.2 };
    for (const m of this.miners) {
      m.resting = false;
      m.paw.visible = false;
      m.mouse.head.rotation = 0;
      m.mouse.setFace(m.role === 'scout' ? 'blink' : 'neutral');
      m.applyPose(swingPose(poses[m.role]));
    }
    this.pool.clear();
    this.sparkPool.clear();
    if (this.nugget) {
      this.nugget.s.destroy();
      this.nugget = null;
    }
    this.haulerTurn = null;
    this.haulerState = 'watch';
    this.hauler.facing = -1;
    this.hauler.setFace('happy');
    for (const g of this.glints) {
      g.dur = 0;
      g.s.visible = false;
    }
    // A frozen contact flash on the scout's pick so the still still reads as "mining".
    const scout = this.miners.find((m) => m.role === 'scout');
    if (scout) {
      const p = scout.tip();
      this.sparkPool.spawn({ x: p.x, y: p.y, texture: this.kit.texture('splash.impact'), life: 10, s0: 0.9, fade: 0, blend: 'add' });
    }
    for (const l of this.lanterns) {
      l.c.rotation = 0;
      l.glow.position.set(l.c.x, l.c.y + l.glowY);
      l.glow.alpha = l.base * 0.92 * this.look.glow;
      // Cones, pools and the lamp spot at their resting alpha (what a still started with), scaled by the look.
      if (l.cone) l.cone.alpha = this.look.glow;
    }
    for (const p of this.lightPools) p.s.alpha = p.base * this.look.glow;
    this.lampSpot.alpha = this.look.glow;
    for (const g of this.shaftG) g.alpha = 1;
    this.placeLayers();
    this.app.render();
  }

  // ---------------------------------------------------------------- drawing (on resize only)

  /** Shade an art colour for the current look (night: toward black-brown; day: lightly, toward umber). */
  private dim(c: number, t: number): number {
    return this.look.shade(c, t);
  }

  private pen(g: Graphics): Pen {
    g.clear();
    return new Pen(g, 0, () => 0);
  }

  /** Cavity back wall: warm dark plane with sediment lines and distant arches. */
  private drawFar(): void {
    const v = this.layout.view;
    const pen = this.pen(this.farG);
    const L = v.left - OVER;
    const R = v.right + OVER;
    const T = v.top - OVER;
    const B = v.bottom + OVER;
    pen.poly([L, T, R, T, R, B, L, B], { fill: this.dim(C.laneWall, 0.12), outline: 0 });
    const r = rng(11);
    // Sediment lines.
    for (let y = CEILING_Y + 30; y < -10; y += 22 + r() * 16) {
      const pts: Pts = [];
      for (let x = L; x <= R; x += 40) pts.push(x, y + Math.sin(x * 0.02 + y) * 3);
      pen.line(pts, { width: 1.4, color: this.dim(C.soil3, 0.4), alpha: 0.6 });
    }
    // Speckles.
    for (let i = 0; i < 160; i++) {
      const x = L + r() * (R - L);
      const y = CEILING_Y + r() * -CEILING_Y;
      pen.dot(x, y, 0.8 + r() * 1.6, this.dim(C.soil3, 0.3), 0.5);
    }
    // Distant side tunnels (dark arches) in the calm right side, with a far lamp in each.
    for (let x = 220; x < R; x += 260) {
      const w = 54 + r() * 20;
      const h = 70 + r() * 26;
      const arch = [...roundRectPts(x - w / 2, -h, w, h + 6, w / 2)];
      pen.poly(arch, { fill: this.dim(C.bedrock, 0.55), outline: 2.4, outlineColor: this.dim(C.outline, 0.2) });
      pen.dot(x, -h * 0.55, 2.2, C.lantern, 0.55);
      pen.dot(x, -h * 0.55, 7, C.lantern, 0.08);
    }
  }

  /** Strata above the ceiling, the ceiling lip, roots and support beams. */
  private drawMid(): void {
    const v = this.layout.view;
    const pen = this.pen(this.midG);
    const L = v.left - OVER;
    const R = v.right + OVER;
    const T = Math.min(v.top - OVER, CEILING_Y - 200);
    const r = rng(23);
    const wave = (x: number, seed: number, amp: number) =>
      Math.sin(x * 0.031 + seed) * amp + Math.sin(x * 0.077 + seed * 2) * amp * 0.45;
    /** Wavy band edge, left to right (or right to left when `rtl`). */
    const edge = (y0: number, seed: number, amp: number, rtl: boolean): Pts => {
      const pts: Pts = [];
      for (let x = L; x <= R + 16; x += 16) pts.push(Math.min(x, R), y0 + wave(Math.min(x, R), seed, amp));
      if (!rtl) return pts;
      const out: Pts = [];
      for (let i = pts.length - 2; i >= 0; i -= 2) out.push(pts[i]!, pts[i + 1]!);
      return out;
    };
    // Strata bands, top (darkest) down to the ceiling lip; band i spans edge i-1 .. edge i.
    const bands = [
      { y: CEILING_Y - 150, c: this.dim(C.soil2, 0.62), amp: 10 },
      { y: CEILING_Y - 95, c: this.dim(C.soil3, 0.5), amp: 10 },
      { y: CEILING_Y - 40, c: this.dim(C.soil2, 0.5), amp: 10 },
      { y: CEILING_Y + 2, c: this.dim(C.soil3, 0.35), amp: 7 },
    ];
    pen.poly([L, T, R, T, R, bands[0]!.y - 40, L, bands[0]!.y - 40], { fill: this.dim(C.bedrock, 0.55), outline: 0 });
    bands.forEach((b, i) => {
      const prev = bands[i - 1];
      const upper = prev ? edge(prev.y, i - 1, prev.amp, false) : [L, b.y - 60, R, b.y - 60];
      const lower = edge(b.y, i, b.amp, true);
      pen.poly([...upper, ...lower], { fill: b.c, outline: i === bands.length - 1 ? 3 : 0 });
    });
    // Pebbles and fossils embedded in the strata.
    for (let i = 0; i < 40; i++) {
      const x = L + r() * (R - L);
      const y = CEILING_Y - 20 - r() * 170;
      const rx = 3 + r() * 7;
      pen.ellipse(x, y, rx, rx * (0.6 + r() * 0.3), {
        fill: this.dim(C.pebble, 0.62), outline: 1.6, outlineColor: this.dim(C.outline, 0.1),
      });
    }
    // Roots hanging from the ceiling lip.
    for (let x = L + 30; x < R; x += 70 + r() * 90) {
      const len = 26 + r() * 46;
      const y0 = CEILING_Y + 2 + wave(x, 3, 7) - 3;
      const path: Pts = [x, y0];
      for (let s = 1; s <= 5; s++) path.push(x + Math.sin(s * 1.7 + x) * 3, y0 + (len * s) / 5);
      pen.poly(taperPts(path, 4.5, 0.6), { fill: this.dim(C.root, 0.45), outline: 1.6 });
    }
    // Support frames along the tunnel: posts, cap beam and braces (wood).
    const wood = this.dim(C.root, 0.42);
    const woodDark = this.dim(C.soil3, 0.5);
    for (let x = BEAM_X0; x < R + 40; x += BEAM_GAP) {
      const top = CEILING_Y + 6;
      pen.roundRect(x - 7, top, 14, -top + 6, 3, { fill: wood, outline: 2.6 });
      pen.line([x - 2, top + 10, x - 2, -8], { width: 1.2, color: woodDark, alpha: 0.8 });
      pen.roundRect(x - 52, top - 8, 104, 16, 4, { fill: wood, outline: 2.6 });
      pen.line([x - 44, top - 1, x + 40, top - 1], { width: 1.2, color: woodDark, alpha: 0.8 });
      for (const s of [-1, 1]) {
        pen.poly(taperPts([x + s * 6, top + 46, x + s * 34, top + 8], 7, 7), { fill: wood, outline: 2.2 });
      }
      pen.dot(x, top, 1.8, this.dim(C.trapMetal, 0.4));
    }
  }

  /** Where the sun breaks through the ceiling (group x of each crack) in the daylight look. */
  private sunXs(): number[] {
    return [-118, 10, BEAM_X0 + BEAM_GAP * 0.52, BEAM_X0 + BEAM_GAP * 1.5, BEAM_X0 + BEAM_GAP * 2.55, BEAM_X0 + BEAM_GAP * 3.6];
  }

  /**
   * Daylight: sun shafts slanting down from cracks in the ceiling lip (sun high on the right), each a
   * stack of soft additive wedges that fade toward the floor, plus the bright cracks themselves.
   * Cleared in the night look.
   */
  private drawSun(): void {
    const pen = this.pen(this.sunG);
    for (const g of this.shaftG) g.destroy();
    this.shaftG = [];
    for (const gr of this.sunGradients) gr.destroy();
    this.sunGradients = [];
    this.shafts.visible = this.look.sun;
    if (!this.look.sun) return;
    const keep = (gr: FillGradient) => (this.sunGradients.push(gr), gr);
    const r = rng(97);
    const slope = 0.4;
    const xs = this.sunXs();
    xs.forEach((x0, i) => {
      const top = lipY(x0);
      const w0 = 12 + r() * 10;
      const w1 = w0 * 3.4;
      const drop = -top + 4;
      const dx = -slope * drop;
      const g = new Graphics({ label: `shaft${i}` });
      // Soft edges: three nested wedges, the widest faintest.
      for (const [k, a] of [[1, 0.1], [0.66, 0.12], [0.34, 0.16]] as const) {
        const fill = keep(
          new FillGradient({
            type: 'linear',
            start: { x: 0.5, y: 0 },
            end: { x: 0.5, y: 1 },
            colorStops: [
              { offset: 0, color: rgba(SUN, a * 1.6) },
              { offset: 0.55, color: rgba(SUN, a * 0.7) },
              { offset: 1, color: rgba(SUN, 0) },
            ],
            textureSpace: 'local',
          }),
        );
        g.poly([x0 - (w0 * k) / 2, top, x0 + (w0 * k) / 2, top, x0 + dx + (w1 * k) / 2, 0, x0 + dx - (w1 * k) / 2, 0], true).fill(fill);
      }
      this.shafts.addChild(g);
      this.shaftG.push(g);
      // The crack: a jagged, tapering split of sky up into the strata (leaning toward the sun), a
      // short branch, and a bright bloom at its mouth.
      const h = 34 + r() * 24;
      const path: Pts = [x0, top + 2];
      for (let s = 1; s <= 5; s++) path.push(x0 + s * h * 0.07 + (s % 2 === 0 ? -1 : 1) * (2 + r() * 2.5), top - (h * s) / 5);
      pen.poly(taperPts(path, Math.min(11, w0 * 0.6), 1.2), { fill: SUN, outline: 2 });
      const bx = path[4]!;
      const by = path[5]!;
      pen.poly(taperPts([bx, by, bx - 7 - r() * 4, by - 9, bx - 10 - r() * 5, by - 16], 3.4, 0.8), { fill: SUN, outline: 1.6 });
      g.ellipse(x0, top + 2, w0 * 0.5, 3).fill({ color: SUN, alpha: 0.35 });
    });
  }

  /** Tunnel floor with rails and a loaded cart in the calm side. */
  private drawFloor(): void {
    const v = this.layout.view;
    const pen = this.pen(this.floorG);
    const L = v.left - OVER;
    const R = v.right + OVER;
    const B = v.bottom + OVER;
    const r = rng(37);
    const top: Pts = [];
    for (let x = L; x <= R; x += 18) top.push(x, Math.sin(x * 0.05) * 1.2);
    pen.poly([...top, R, B, L, B], { fill: this.dim(C.soil2, 0.3), outline: 3 });
    // Lit strip along the floor top, and a darker band below.
    pen.poly([L, 2, R, 2, R, 9, L, 9], { fill: { color: this.dim(C.laneFloor, 0.35), alpha: 0.7 }, outline: 0 });
    // Daylight: warm sun patches where the shafts land.
    if (this.look.sun) {
      const drop = -(CEILING_Y + 2) + 4;
      for (const x0 of this.sunXs()) {
        const x = x0 - 0.4 * drop;
        pen.ellipse(x, 3, 34, 5, { fill: { color: SUN, alpha: 0.32 }, outline: 0, rigid: true });
        pen.ellipse(x, 3, 18, 2.6, { fill: { color: SUN, alpha: 0.4 }, outline: 0, rigid: true });
      }
    }
    // Deeper strata below the floor (seen on tall portrait screens).
    const band = (y0: number, c: number, seed: number) => {
      const pts: Pts = [];
      for (let x = L; x <= R + 20; x += 20) pts.push(Math.min(x, R), y0 + Math.sin(x * 0.03 + seed) * 6 + Math.sin(x * 0.08 + seed) * 3);
      pen.poly([...pts, R, B, L, B], { fill: c, outline: 2.4 });
    };
    band(70, this.dim(C.soil3, 0.45), 1);
    band(150, this.dim(C.bedrock, 0.5), 2);
    pen.poly([L, 26, R, 26, R, 72, L, 72], { fill: { color: this.look.grade, alpha: 0.25 }, outline: 0 });
    for (let i = 0; i < 70; i++) {
      const x = L + r() * (R - L);
      const y = 12 + r() * 60;
      pen.ellipse(x, y, 1.5 + r() * 4, 1 + r() * 2.4, { fill: this.dim(C.pebble, 0.55), outline: 1.2 });
    }
    // Rails: sleepers and a steel rail running off to the right.
    const rx0 = HAULER.x + 40;
    for (let x = rx0; x < R; x += 20) pen.roundRect(x, -3, 12, 6, 1.5, { fill: this.dim(C.root, 0.5), outline: 1.6 });
    pen.roundRect(rx0 - 4, -6, R - rx0 + 4, 4, 1.5, { fill: this.dim(C.trapMetal, 0.45), outline: 1.6 });
    // Mine cart with a heap of nuggets (loot gold).
    const cx = HAULER.x + 128;
    for (const [dx, dy, rr] of [[-22, -48, 6], [-10, -50, 7], [4, -49, 6.5], [18, -48, 6], [-15, -56, 6], [-1, -58, 7], [12, -56, 6], [-6, -64, 5.5], [6, -64, 5]] as const) {
      pen.poly(ellipsePts(cx + dx, dy, rr * 1.15, rr * 0.9, 9), { fill: this.dim(C.vaultGold, 0.3), outline: 1.8 });
      pen.dot(cx + dx - rr * 0.35, dy - rr * 0.3, rr * 0.28, this.dim(C.vaultLight, 0.3));
    }
    pen.poly([cx - 34, -46, cx + 34, -46, cx + 27, -12, cx - 27, -12], { fill: this.dim(C.root, 0.45), outline: 2.6 });
    pen.roundRect(cx - 37, -50, 74, 7, 2.5, { fill: this.dim(C.trapMetal, 0.5), outline: 2.2 });
    pen.line([cx - 30, -30, cx + 30, -30], { width: 3, color: this.dim(C.trapMetal, 0.5) });
    for (const s of [-1, 1]) {
      pen.circle(cx + s * 17, -10, 7.5, { fill: this.dim(C.trapMetal, 0.55), outline: 2.2 });
      pen.dot(cx + s * 17, -10, 2.2, this.dim(C.outline, 0));
    }
  }

  /** The dug rock staircase on the left: cobbled rock, lit faces, gold seams where the picks land. */
  private drawRock(): void {
    const v = this.layout.view;
    const pen = this.pen(this.rockG);
    const L = v.left - OVER;
    const T = Math.min(v.top - OVER, CEILING_Y - 220);
    const f = [faceX(0), faceX(1), faceX(2)];
    const ys = [0, -STEP.y, -2 * STEP.y];
    const r = rng(53);
    /** Rock boundary (face x) at height y: the faces step left going up. */
    const edgeX = (y: number) => (y > ys[1]! ? f[0]! : y > ys[2]! ? f[1]! : f[2]!);
    const bumpy = (x0: number, y0: number, x1: number, y1: number, n: number, amp: number): Pts => {
      const pts: Pts = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const b = i === 0 || i === n ? 0 : (r() - 0.5) * amp;
        pts.push(x0 + (x1 - x0) * t + (y1 !== y0 ? b : 0), y0 + (y1 - y0) * t + (y1 === y0 ? b * 0.5 : 0));
      }
      return pts;
    };
    // Mass: from the top-left, the upper face rises into the ceiling, then the staircase down to the floor.
    const poly: Pts = [
      L, 6, L, T, f[2]! - 8, T,
      ...bumpy(f[2]! - 8, CEILING_Y - 10, f[2]!, ys[2]! - 4, 7, 6),
      ...bumpy(f[2]! + 2, ys[2]!, f[1]! - 2, ys[2]!, 5, 3),
      ...bumpy(f[1]!, ys[2]! + 2, f[1]!, ys[1]! - 2, 4, 5),
      ...bumpy(f[1]! + 2, ys[1]!, f[0]! - 2, ys[1]!, 5, 3),
      ...bumpy(f[0]!, ys[1]! + 2, f[0]! + 2, 0, 4, 5),
      f[0]! + 6, 6,
    ];
    pen.poly(poly, { fill: this.dim(C.soil2, 0.14), outline: 3.4 });
    // Cobbles: lumpy stones packed inside the mass, lit from the lantern side (upper right).
    const tones = [this.dim(C.soil1, 0.3), this.dim(C.pebble, 0.42), this.dim(C.soil2, 0.12), this.dim(C.laneWall, 0.15)];
    for (let y = T + 10; y < 2; y += 15) {
      for (let x = L + ((y / 15) % 2) * 8; x < f[0]!; x += 17 + r() * 8) {
        const rr = 6 + r() * 6;
        const cx = x + (r() - 0.5) * 6;
        const cy = y + (r() - 0.5) * 6;
        if (cx + rr + 4 > edgeX(cy - rr - 4) || cx + rr + 4 > edgeX(cy + rr) || cy + rr > -1) continue;
        const n = 8;
        const pts: Pts = [];
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          const k = 0.78 + r() * 0.3;
          pts.push(cx + Math.cos(a) * rr * k * 1.15, cy + Math.sin(a) * rr * k * 0.85);
        }
        pen.poly(pts, { fill: tones[Math.floor(r() * tones.length)]!, outline: 1.6, outlineColor: this.dim(C.outline, 0.15) });
        pen.line([cx + rr * 0.05, cy - rr * 0.62, cx + rr * 0.55, cy - rr * 0.42, cx + rr * 0.8, cy - rr * 0.05], {
          width: 1.3, color: C.lantern, alpha: 0.18,
        });
      }
    }
    // Lit faces and ledge lips (the lantern is on the right).
    for (let i = 0; i < 3; i++) {
      const fx = f[i]!;
      const y0 = ys[i]!;
      const yTop = i === 2 ? CEILING_Y + 40 : y0 - STEP.y + 4;
      pen.poly([fx - 9, yTop, fx - 1.5, yTop, fx - 1.5, y0 - 2, fx - 9, y0 - 2], {
        fill: { color: this.dim(C.laneFloor, 0.2), alpha: 0.85 }, outline: 0,
      });
      if (i > 0) {
        pen.poly([fx + 2, y0 + 1.5, f[i - 1]! - 2, y0 + 1.5, f[i - 1]! - 2, y0 + 6, fx + 2, y0 + 6], {
          fill: { color: this.dim(C.laneFloor, 0.1), alpha: 0.9 }, outline: 0,
        });
      }
    }
    // Gold seams: jagged veins radiating from each strike point into the rock, studded with nuggets.
    this.glintSpots.length = 0;
    const hitY = this.hitY();
    for (let i = 0; i < 3; i++) {
      const fx = f[i]!;
      const hy = ys[i]! + hitY;
      const floorY = i === 0 ? -4 : 200;
      const veins: { a: number; len: number; w: number; nuggets: number[] }[] = [
        { a: Math.PI + 0.32, len: 66, w: 7.5, nuggets: [2, 5] },
        { a: Math.PI - 0.55, len: 40, w: 4.5, nuggets: [4] },
      ];
      for (const vn of veins) {
        const path: Pts = [];
        const n = 6;
        for (let s = 0; s <= n; s++) {
          const t = s / n;
          const jag = s === 0 ? 0 : (s % 2 === 0 ? 1 : -1) * (2 + r() * 3);
          const x = fx - 3 + Math.cos(vn.a) * vn.len * t - Math.sin(vn.a) * jag;
          const y = Math.min(floorY, hy + Math.sin(vn.a) * vn.len * t + Math.cos(vn.a) * jag);
          path.push(x, y);
        }
        pen.poly(taperPts(path, vn.w, 1.2), { fill: C.vaultDeep, outline: 1.6 });
        pen.poly(taperPts(path, vn.w * 0.45, 0.4), { fill: C.vaultGold, outline: 0 });
        // Nuggets along the vein.
        for (const s of vn.nuggets) {
          const x = path[s * 2]!;
          const y = path[s * 2 + 1]!;
          const rr = 3.6 + r() * 2 + (vn.w > 6 ? 1.4 : 0);
          const pts: Pts = [];
          for (let q = 0; q < 7; q++) {
            const a = (q / 7) * Math.PI * 2;
            const k = 0.8 + r() * 0.35;
            pts.push(x + Math.cos(a) * rr * k * 1.15, y + Math.sin(a) * rr * k);
          }
          pen.poly(pts, { fill: C.vaultGold, outline: 1.8 });
          pen.dot(x - rr * 0.35, y - rr * 0.35, Math.max(0.8, rr * 0.32), C.vaultLight);
          this.glintSpots.push({ x, y });
        }
      }
      // Chipped crater where the pick lands, with stress cracks.
      pen.poly(circlePts(fx - 2, hy, 6.5, 10), { fill: this.dim(C.bedrock, 0.45), outline: 2 });
      pen.dot(fx - 3.5, hy - 1.5, 2, C.vaultGold);
      for (const a of [-1.0, -0.35, 0.4, 1.0]) {
        pen.line([fx - 2 - Math.cos(a) * 7, hy + Math.sin(a) * 6, fx - 2 - Math.cos(a) * 17, hy + Math.sin(a) * 14], {
          width: 1.4, color: C.outline, alpha: 0.75,
        });
      }
    }
    // Loose pebbles on the ledges and rubble at the foot of each face.
    for (let i = 0; i < 3; i++) {
      const y = ys[i]!;
      for (const [x, rr] of [[7, 4.2], [15, 2.8], [3, 2.4]] as const) {
        pen.ellipse(f[i]! + x, y - rr * 0.75, rr * 1.3, rr, { fill: this.dim(C.soil1, 0.3), outline: 1.8 });
      }
    }
  }

  /** Impact height above each miner's feet. */
  private hitY(): number {
    return poseTip(swingPose(SWING.impact)).y;
  }

  /** Foreground silhouettes in the bottom corners (they sit inside the bottom HUD band). */
  private drawFore(): void {
    const v = this.layout.view;
    const pen = this.pen(this.foreG);
    const r = rng(71);
    const k = this.layout.k;
    // Rocks along the bottom edge: their tops stay inside the bottom ~70 px.
    const band = 70 / k;
    const B = v.bottom + OVER;
    const lumps: [number, number][] = [
      [v.left + 10 / k, 1.25],
      [v.left + 90 / k, 0.8],
      [v.right - 30 / k, 1.15],
      [v.right - 140 / k, 0.75],
    ];
    for (const [x, s] of lumps) {
      const rx = (90 / k) * s * 1.4;
      const ry = band * s;
      const pts: Pts = [];
      const n = 14;
      for (let i = 0; i <= n; i++) {
        const a = Math.PI + (i / n) * Math.PI;
        const w = 1 + (r() - 0.5) * 0.18;
        pts.push(x + Math.cos(a) * rx * w, v.bottom + Math.sin(a) * ry * w);
      }
      pts.push(x + rx, B, x - rx, B);
      pen.poly(pts, { fill: this.dim(C.bedrock, 0.72), outline: 3 / k + 1 });
      // Rim light on the top edge.
      const rim: Pts = [];
      for (let i = 3; i <= 9; i++) {
        const a = Math.PI + (i / n) * Math.PI;
        rim.push(x + Math.cos(a) * rx * 0.94, v.bottom + Math.sin(a) * ry * 0.9);
      }
      pen.line(rim, { width: 2.2 / k + 0.6, color: C.lantern, alpha: 0.16 });
    }
  }

  /** Screen-space grade: vignette on the hero, calm darker bands where the HUD sits. */
  private drawOverlay(): void {
    const { w, h } = this.size;
    const g = this.overlay;
    g.clear();
    for (const gr of this.gradients) gr.destroy();
    this.gradients = [];
    const keep = (gr: FillGradient) => (this.gradients.push(gr), gr);
    const { hero, portrait } = this.layout;
    const look = this.look;
    const cx = (hero.x + hero.w / 2) / w;
    const cy = (hero.y + hero.h * 0.4) / h;
    const vignette = new FillGradient({
      type: 'radial',
      center: { x: cx, y: cy },
      innerRadius: 0,
      outerCenter: { x: cx, y: cy },
      outerRadius: 0.85,
      colorStops: [
        { offset: 0, color: rgba(look.grade, 0) },
        { offset: 0.5, color: rgba(look.grade, look.vignette[0]) },
        { offset: 1, color: rgba(look.grade, look.vignette[1]) },
      ],
      textureSpace: 'local',
    });
    g.rect(0, 0, w, h).fill(keep(vignette));
    if (!portrait) {
      const x0 = w * 0.5;
      const right = new FillGradient({
        type: 'linear',
        start: { x: 0, y: 0.5 },
        end: { x: 1, y: 0.5 },
        colorStops: [
          { offset: 0, color: rgba(look.calm.color, 0) },
          { offset: 1, color: rgba(look.calm.color, look.calm.a) },
        ],
        textureSpace: 'local',
      });
      g.rect(x0, 0, w - x0, h).fill(keep(right));
    }
    const topH = Math.max(150, h * 0.22);
    const top = new FillGradient({
      type: 'linear',
      start: { x: 0.5, y: 0 },
      end: { x: 0.5, y: 1 },
      colorStops: [
        { offset: 0, color: rgba(look.top.color, look.top.a) },
        { offset: 1, color: rgba(look.top.color, 0) },
      ],
      textureSpace: 'local',
    });
    g.rect(0, 0, w, topH).fill(keep(top));
    const botH = Math.max(130, h * 0.16);
    const bot = new FillGradient({
      type: 'linear',
      start: { x: 0.5, y: 0 },
      end: { x: 0.5, y: 1 },
      colorStops: [
        { offset: 0, color: rgba(look.bottom.color, 0) },
        { offset: 1, color: rgba(look.bottom.color, look.bottom.a) },
      ],
      textureSpace: 'local',
    });
    g.rect(0, h - botH, w, botH).fill(keep(bot));
  }
}

