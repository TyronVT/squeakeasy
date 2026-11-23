'use client';
// Pack D: the per-fork scout marker (docs/PIVOT.md §2.9). blocked = a little stop flag on a post,
// clear = a chalk check on the floor: tall vs low, readable by shape at 32 px. Origin = the pin
// point on the floor at the fork.
import { Container, type DestroyOptions } from 'pixi.js';
import gsap from 'gsap';
import type { ArtKit, PartSprite } from '@/art/ArtKit';
import type { PlayOptions, ScoutMark, ScoutMarkerView, Timeline } from '@/art/v2/contracts';
import { park, part, tweenTargets } from './common';
import { MARKER_DUST } from './geo';
import { FADE, particleCount, scoutMarkerPart } from './plan';

export class ScoutMarker extends Container implements ScoutMarkerView {
  readonly fx = 'scoutMarker' as const;
  /** The flag or chalk mark; its part follows `mark`. */
  readonly sign: PartSprite;
  readonly dust: readonly PartSprite[];
  private _mark: ScoutMark | null = null;
  private tl: Timeline | null = null;

  constructor(kit: ArtKit) {
    super({ label: 'fx2.scoutMarker' });
    this.sign = part(kit, scoutMarkerPart('clear'));
    this.dust = MARKER_DUST.map(([x, y]) => part(kit, 'fx2.scout.dust', x, y));
    this.addChild(...this.dust, this.sign);
    this.reset();
  }

  get mark(): ScoutMark | null {
    return this._mark;
  }

  play(mark: ScoutMark, opts: PlayOptions = {}): Timeline {
    this.reset();
    this.setMark(mark);
    const { sign } = this;
    const tl = gsap.timeline();
    this.tl = tl;
    tl.set(this, { visible: true }, 0);
    tl.set(sign, { visible: true }, 0);

    if (opts.reducedMotion) {
      tl.fromTo(sign, { alpha: 0 }, { alpha: 1, duration: FADE, ease: 'none' }, 0);
      return tl;
    }

    tl.fromTo(sign, { alpha: 0 }, { alpha: 1, duration: 0.05, ease: 'none' }, 0);
    if (mark === 'blocked') {
      // The flag pops up out of the floor and wobbles on its post.
      tl.fromTo(sign.scale, { x: 0.7, y: 0 }, { x: 1, y: 1.12, duration: 0.14, ease: 'back.out(2)' }, 0);
      tl.to(sign.scale, { y: 1, duration: 0.1, ease: 'power1.out' }, 0.14);
      tl.fromTo(sign, { rotation: -0.22 }, { rotation: 0, duration: 0.5, ease: 'elastic.out(1, 0.4)' }, 0.08);
    } else {
      // The chalk check lands with a pop.
      tl.fromTo(sign.scale, { x: 0.3, y: 0.3 }, { x: 1.1, y: 1.1, duration: 0.12, ease: 'back.out(2)' }, 0);
      tl.to(sign.scale, { x: 1, y: 1, duration: 0.08, ease: 'power1.out' }, 0.12);
    }
    // A little dust kicks up at the foot.
    this.dust.slice(0, particleCount(this.dust.length, false)).forEach((d, i) => {
      const [x, y] = MARKER_DUST[i]!;
      const at = 0.04 + i * 0.03;
      tl.set(d, { visible: true }, at);
      tl.fromTo(d, { alpha: 0.9, x: x * 0.5, y }, { alpha: 0, x, y: y - 5, duration: 0.4, ease: 'power1.out' }, at);
      tl.fromTo(d.scale, { x: 0.4, y: 0.4 }, { x: 1.2, y: 1.2, duration: 0.4, ease: 'power1.out' }, at);
      tl.set(d, { visible: false }, at + 0.4);
    });
    return tl;
  }

  /** Instant pinned pose (or hidden for null). */
  show(mark: ScoutMark | null): void {
    this.reset();
    if (mark === null) return;
    this.setMark(mark);
    this.visible = true;
    this.sign.visible = true;
    this.sign.alpha = 1;
  }

  stop(): void {
    this.tl?.kill();
    this.tl = null;
    gsap.killTweensOf([this, ...tweenTargets([this.sign, ...this.dust])]);
  }

  reset(): void {
    this.stop();
    this._mark = null;
    park([this.sign, ...this.dust]);
    this.dust.forEach((d, i) => d.position.set(...MARKER_DUST[i]!));
    this.visible = false;
  }

  private setMark(mark: ScoutMark): void {
    this._mark = mark;
    this.sign.part = scoutMarkerPart(mark);
  }

  override destroy(options?: DestroyOptions): void {
    this.stop();
    super.destroy(options);
  }
}
