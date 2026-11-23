'use client';
// Pack D: the counter / strike splash (docs/PIVOT.md §4). Ember = sparks and a flame lick,
// Frost = ice shards and a frost ring, Iron = metal glints and a clang star. Origin = the floor
// point under the hit. Hidden until played and again once the burst has died away.
import { Container, type DestroyOptions } from 'pixi.js';
import gsap from 'gsap';
import type { ArtKit, PartSprite } from '@/art/ArtKit';
import type { ElementBurstView, FxOneShot, HazardElement, PlayOptions, Timeline } from '@/art/v2/contracts';
import { ParticlePool, addBurst } from '@/scene/particles';
import { park, part } from './common';
import { BURST_PLAN, BURST_SEED, FADE, particleAsk, type BurstPlan } from './plan';

/** Reduced motion: how long the accent holds between its fade in and out, s. */
const REDUCED_HOLD = 0.15;

export class ElementBurst extends Container implements ElementBurstView {
  readonly element: HazardElement;
  readonly fx: FxOneShot;
  readonly plan: BurstPlan;
  /** Flame lick, frost ring or clang star. */
  readonly accent: PartSprite;
  /** Layer the pooled particles fly in. */
  readonly particles: Container;
  private readonly pool: ParticlePool;
  private flying: PartSprite[] = [];
  private tl: Timeline | null = null;
  private plays = 0;

  constructor(kit: ArtKit, element: HazardElement) {
    super({ label: `fx2.burst.${element}` });
    this.element = element;
    this.plan = BURST_PLAN[element];
    this.fx = this.plan.fx;
    this.accent = part(kit, this.plan.accent, 0, this.plan.accentY);
    this.particles = new Container({ label: 'particles' });
    this.addChild(this.accent, this.particles);
    this.pool = new ParticlePool(kit, this.particles);
    this.reset();
  }

  /** Particles reserved for the current play (budgeted, at most 3 when reduced). */
  get particleSprites(): readonly PartSprite[] {
    return this.flying;
  }

  play(opts: PlayOptions = {}): Timeline {
    this.reset();
    const reduced = !!opts.reducedMotion;
    const { plan, accent } = this;
    this.flying = this.pool.reserve(plan.particle, particleAsk(plan.count, reduced));
    const tl = gsap.timeline();
    this.tl = tl;
    tl.set(this, { visible: true }, 0);
    tl.set(accent, { visible: true }, 0);

    let accentEnd: number;
    if (reduced) {
      // Cross-fade in place at full size: no growth, travel or pop.
      tl.fromTo(accent, { alpha: 0 }, { alpha: 1, duration: FADE, ease: 'none' }, 0);
      tl.to(accent, { alpha: 0, duration: FADE, ease: 'none' }, FADE + REDUCED_HOLD);
      accentEnd = FADE * 2 + REDUCED_HOLD;
    } else if (plan.accentMotion === 'lick') {
      // The flame shoots up out of the hit, wavers, and drops back into the floor.
      tl.set(accent, { alpha: 1 }, 0);
      tl.fromTo(accent.scale, { x: 0.6, y: 0 }, { x: 1, y: 1.15, duration: 0.14, ease: 'power3.out' }, 0);
      tl.to(accent.scale, { x: 0.86, y: 0.9, duration: 0.12, ease: 'sine.inOut' }, 0.14);
      tl.to(accent.scale, { x: 0.45, y: 0, duration: 0.22, ease: 'power2.in' }, 0.3);
      tl.to(accent, { alpha: 0, duration: 0.1, ease: 'none' }, 0.42);
      accentEnd = 0.52;
    } else if (plan.accentMotion === 'ring') {
      // The rime ring snaps outward and thins away.
      tl.fromTo(accent, { alpha: 1 }, { alpha: 0, duration: 0.27, ease: 'power1.in' }, 0.18);
      tl.fromTo(accent.scale, { x: 0.35, y: 0.35 }, { x: 1.15, y: 1.15, duration: 0.42, ease: 'power2.out' }, 0);
      accentEnd = 0.45;
    } else {
      // Clang star: pop with a little twist, hold a beat, fade.
      tl.set(accent, { alpha: 1 }, 0);
      tl.fromTo(accent.scale, { x: 0, y: 0 }, { x: 1.2, y: 1.2, duration: 0.09, ease: 'back.out(2)' }, 0);
      tl.to(accent.scale, { x: 1, y: 1, duration: 0.07, ease: 'power1.out' }, 0.09);
      tl.fromTo(accent, { rotation: 0.25 }, { rotation: 0, duration: 0.16, ease: 'power2.out' }, 0);
      tl.to(accent, { alpha: 0, duration: 0.18, ease: 'power1.in' }, 0.32);
      accentEnd = 0.5;
    }
    tl.set(accent, { visible: false }, accentEnd);

    const burstLen = addBurst(tl, this.flying, plan.particlesAt, {
      ...plan.burst,
      seed: BURST_SEED[this.element] + this.plays++,
      reducedMotion: reduced,
    });
    tl.set(this, { visible: false }, Math.max(accentEnd, plan.particlesAt + burstLen));
    return tl;
  }

  stop(): void {
    this.tl?.kill();
    this.tl = null;
    gsap.killTweensOf([this, this.accent, this.accent.scale]);
  }

  reset(): void {
    this.stop();
    this.pool.release(this.flying);
    this.flying = [];
    park([this.accent]);
    this.visible = false;
  }

  override destroy(options?: DestroyOptions): void {
    this.stop();
    this.pool.destroy();
    super.destroy(options);
  }
}

export function createElementBurst(kit: ArtKit, element: HazardElement): ElementBurst {
  return new ElementBurst(kit, element);
}
