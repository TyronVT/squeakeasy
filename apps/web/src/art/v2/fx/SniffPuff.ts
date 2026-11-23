'use client';
// Pack D: the sniff answer (docs/PIVOT.md §2.5). A nose-twitch puff cloud settles into a small
// paper tag: a check for yes, a cross for no. Origin = the floor point under the puff.
//
// Honest suspense (SPEC §9.4): the tag's part is chosen once, when `play(result)` is called, and
// never changes while the timeline runs; the puff is the same for both answers.
import { Container, type DestroyOptions } from 'pixi.js';
import gsap from 'gsap';
import type { ArtKit, PartSprite } from '@/art/ArtKit';
import type { PlayOptions, SniffPuffView, SniffResult, Timeline } from '@/art/v2/contracts';
import { park, part, tweenTargets } from './common';
import { FX_GEO } from './geo';
import { FADE, particleCount, sniffTagPart } from './plan';

const S = FX_GEO.sniff;
/** When the puff gives way to the tag, s. */
export const SNIFF_SETTLE_AT = 0.5;
/** Reduced motion: when the puff cross-fades into the tag, s. */
export const SNIFF_REDUCED_SETTLE_AT = 0.45;

export class SniffPuff extends Container implements SniffPuffView {
  readonly fx = 'sniffPuff' as const;
  readonly puffs: readonly PartSprite[];
  /** Sniff lines either side: [left (mirrored), right]. */
  readonly whiffs: readonly [PartSprite, PartSprite];
  /** The answer tag; hangs from its string top. */
  readonly tag: PartSprite;
  private _result: SniffResult | null = null;
  private tl: Timeline | null = null;

  constructor(kit: ArtKit) {
    super({ label: 'fx2.sniffPuff' });
    this.puffs = S.puffs.map(() => part(kit, 'fx2.sniff.puff'));
    this.whiffs = [part(kit, 'fx2.sniff.whiff'), part(kit, 'fx2.sniff.whiff')];
    this.tag = part(kit, sniffTagPart('yes'), 0, S.tagHangY);
    this.addChild(...this.puffs, ...this.whiffs, this.tag);
    this.reset();
  }

  /** The answer shown (or being played); null after `reset()`. */
  get result(): SniffResult | null {
    return this._result;
  }

  play(result: SniffResult, opts: PlayOptions = {}): Timeline {
    this.reset();
    this.setResult(result);
    const reduced = !!opts.reducedMotion;
    const { tag, whiffs } = this;
    const puffs = this.puffs.slice(0, particleCount(this.puffs.length, reduced));
    const tl = gsap.timeline();
    this.tl = tl;
    tl.set(this, { visible: true }, 0);

    if (reduced) {
      // Puff fades in where it stands, then cross-fades into the tag. No twitch, pop or swing.
      puffs.forEach((p) => {
        tl.set(p, { visible: true }, 0);
        tl.fromTo(p, { alpha: 0 }, { alpha: 0.9, duration: FADE, ease: 'none' }, 0);
        tl.to(p, { alpha: 0, duration: FADE, ease: 'none' }, SNIFF_REDUCED_SETTLE_AT);
        tl.set(p, { visible: false }, SNIFF_REDUCED_SETTLE_AT + FADE);
      });
      tl.set(tag, { visible: true }, SNIFF_REDUCED_SETTLE_AT);
      tl.fromTo(tag, { alpha: 0 }, { alpha: 1, duration: FADE, ease: 'none' }, SNIFF_REDUCED_SETTLE_AT);
      return tl;
    }

    // 1. Sniff sniff: the lines twitch inward twice while the puffs bloom.
    whiffs.forEach((w, i) => {
      const side = i === 0 ? -1 : 1;
      tl.set(w, { visible: true }, 0);
      tl.fromTo(w, { alpha: 0 }, { alpha: 0.9, duration: 0.08, ease: 'none' }, 0);
      tl.to(w, { x: side * (S.whiffX - 3), duration: 0.07, yoyo: true, repeat: 3, ease: 'sine.inOut' }, 0.06);
      tl.to(w, { alpha: 0, duration: 0.15, ease: 'none' }, SNIFF_SETTLE_AT - 0.05);
      tl.set(w, { visible: false }, SNIFF_SETTLE_AT + 0.1);
    });
    puffs.forEach((p, i) => {
      const [x, y, s] = S.puffs[i]!;
      const at = 0.08 + i * 0.06;
      tl.set(p, { visible: true }, at);
      tl.fromTo(p, { alpha: 0 }, { alpha: 1, duration: 0.08, ease: 'none' }, at);
      tl.fromTo(p.scale, { x: s * 0.2, y: s * 0.2 }, { x: s, y: s, duration: 0.22, ease: 'back.out(2.5)' }, at);
      // 2. The cloud lifts and thins away...
      tl.to(p.scale, { x: s * 1.35, y: s * 1.35, duration: 0.32, ease: 'power1.out' }, SNIFF_SETTLE_AT);
      tl.to(p, { x: x * 1.3, y: y - 6, alpha: 0, duration: 0.32, ease: 'power1.out' }, SNIFF_SETTLE_AT);
      tl.set(p, { visible: false }, SNIFF_SETTLE_AT + 0.32);
    });
    // 3. ...and leaves the tag swinging on its string.
    tl.set(tag, { visible: true, alpha: 1 }, SNIFF_SETTLE_AT);
    tl.fromTo(tag.scale, { x: 0, y: 0 }, { x: 1.12, y: 1.12, duration: 0.12, ease: 'back.out(2)' }, SNIFF_SETTLE_AT);
    tl.to(tag.scale, { x: 1, y: 1, duration: 0.08, ease: 'power1.out' }, SNIFF_SETTLE_AT + 0.12);
    tl.fromTo(tag, { rotation: 0.4 }, { rotation: 0, duration: 0.7, ease: 'elastic.out(1, 0.35)' }, SNIFF_SETTLE_AT);
    return tl;
  }

  /** Instant settled pose: the tag for `result` hangs still (static gallery cards, report rows). */
  show(result: SniffResult): void {
    this.reset();
    this.setResult(result);
    this.visible = true;
    this.tag.visible = true;
    this.tag.alpha = 1;
  }

  stop(): void {
    this.tl?.kill();
    this.tl = null;
    gsap.killTweensOf([this, ...tweenTargets([...this.puffs, ...this.whiffs, this.tag])]);
  }

  reset(): void {
    this.stop();
    this._result = null;
    park([...this.puffs, ...this.whiffs, this.tag]);
    this.puffs.forEach((p, i) => {
      const [x, y, s] = S.puffs[i]!;
      p.position.set(x, y);
      p.scale.set(s);
    });
    this.whiffs.forEach((w, i) => {
      const side = i === 0 ? -1 : 1;
      w.position.set(side * S.whiffX, S.puffY);
      w.scale.x = side;
    });
    this.tag.position.set(0, S.tagHangY);
    this.visible = false;
  }

  private setResult(result: SniffResult): void {
    this._result = result;
    this.tag.part = sniffTagPart(result);
  }

  override destroy(options?: DestroyOptions): void {
    this.stop();
    super.destroy(options);
  }
}
