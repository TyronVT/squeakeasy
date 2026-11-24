'use client';
// Pack D: the revenge stamp (docs/PIVOT.md §2.6). A wooden hand stamp thumps down onto a defense
// report or target card (squash, a small ink spatter) and lifts away, leaving a rubber-stamp
// 'REVENGE' in `bad` ink: stroke letters, no Pixi text. Origin = the pin point (impression centre).
import { Container, type DestroyOptions } from 'pixi.js';
import gsap from 'gsap';
import type { ArtKit, PartSprite } from '@/art/ArtKit';
import type { PlayOptions, RevengeStampView, Timeline } from '@/art/v2/contracts';
import { park, part, tweenTargets } from './common';
import { FX_GEO, STAMP_SPATTER } from './geo';
import { particleCount } from './plan';

const G = FX_GEO.stamp;
/** When the rubber meets the paper, s. */
export const STAMP_CONTACT_AT = 0.3;
/** Reduced motion: the impression's fade-in, s. */
const REDUCED_FADE = 0.25;

export class RevengeStamp extends Container implements RevengeStampView {
  readonly fx = 'revengeStamp' as const;
  /** Tilted holder for the impression, the spatter and the tool (a turn, never a skew). */
  readonly face: Container;
  readonly ink: PartSprite;
  readonly splats: readonly PartSprite[];
  readonly tool: PartSprite;
  private tl: Timeline | null = null;

  constructor(kit: ArtKit) {
    super({ label: 'fx2.revengeStamp' });
    this.face = new Container({ label: 'face' });
    this.face.rotation = G.tilt;
    this.ink = part(kit, 'fx2.stamp.ink');
    this.splats = STAMP_SPATTER.map(() => part(kit, 'fx2.stamp.splat'));
    this.tool = part(kit, 'fx2.stamp.tool');
    this.face.addChild(...this.splats, this.ink, this.tool);
    this.addChild(this.face);
    this.reset();
  }

  /** True once the impression shows (after a play's contact, or `show()`). */
  get stamped(): boolean {
    return this.visible && this.ink.visible && this.ink.alpha > 0;
  }

  play(opts: PlayOptions = {}): Timeline {
    this.reset();
    const reduced = !!opts.reducedMotion;
    const { ink, tool } = this;
    const splats = this.splats.slice(0, particleCount(this.splats.length, reduced));
    const tl = gsap.timeline();
    this.tl = tl;
    tl.set(this, { visible: true }, 0);

    if (reduced) {
      // No tool, no thump: the impression and a few drops fade in where they land.
      tl.set([ink, ...splats], { visible: true }, 0);
      tl.fromTo([ink, ...splats], { alpha: 0 }, { alpha: 1, duration: REDUCED_FADE, ease: 'none' }, 0);
      return tl;
    }

    const c = STAMP_CONTACT_AT;
    // 1. The stamp appears above the card, then drops hard.
    tl.set(tool, { visible: true }, 0);
    tl.fromTo(tool, { y: G.liftY - 10, alpha: 0 }, { y: G.liftY, alpha: 1, duration: 0.12, ease: 'power1.out' }, 0);
    tl.to(tool, { y: 0, duration: c - 0.16, ease: 'power3.in' }, 0.16);
    // 2. Thump: the tool squashes, the impression and the spatter appear at once.
    tl.to(tool.scale, { x: 1.06, y: 0.78, duration: 0.05, ease: 'power2.out' }, c);
    tl.to(tool.scale, { x: 1, y: 1, duration: 0.16, ease: 'back.out(3)' }, c + 0.05);
    tl.set(ink, { visible: true }, c);
    tl.fromTo(ink, { alpha: 0 }, { alpha: 1, duration: 0.04, ease: 'none' }, c);
    tl.fromTo(ink.scale, { x: 1.06, y: 1.06 }, { x: 1, y: 1, duration: 0.14, ease: 'power2.out' }, c);
    splats.forEach((s, i) => {
      const [x, y, k] = STAMP_SPATTER[i]!;
      tl.set(s, { visible: true }, c);
      tl.fromTo(s, { alpha: 0 }, { alpha: 1, duration: 0.04, ease: 'none' }, c);
      tl.fromTo(s, { x: x * 0.75, y: y * 0.75 }, { x, y, duration: 0.12, ease: 'power3.out' }, c);
      tl.fromTo(s.scale, { x: k * 0.4, y: k * 0.4 }, { x: k, y: k, duration: 0.12, ease: 'power3.out' }, c);
    });
    // 3. The stamp lifts away.
    tl.to(tool, { y: G.liftY, duration: 0.26, ease: 'power2.out' }, c + 0.24);
    tl.to(tool, { alpha: 0, duration: 0.16, ease: 'none' }, c + 0.34);
    tl.set(tool, { visible: false }, c + 0.5);
    return tl;
  }

  /** Instant stamped pose (static gallery card, a report that was already stamped). */
  show(): void {
    this.reset();
    this.visible = true;
    const splats = this.splats.slice(0, particleCount(this.splats.length, false));
    for (const s of [this.ink, ...splats]) {
      s.visible = true;
      s.alpha = 1;
    }
  }

  stop(): void {
    this.tl?.kill();
    this.tl = null;
    gsap.killTweensOf([this, ...tweenTargets([this.ink, this.tool, ...this.splats])]);
  }

  reset(): void {
    this.stop();
    park([this.ink, this.tool, ...this.splats]);
    this.tool.position.set(0, 0);
    this.splats.forEach((s, i) => {
      const [x, y, k, a] = STAMP_SPATTER[i]!;
      s.position.set(x, y);
      s.scale.set(k);
      s.rotation = a;
    });
    this.visible = false;
  }

  override destroy(options?: DestroyOptions): void {
    this.stop();
    super.destroy(options);
  }
}
