'use client';
// SPEC §9.5: one particle pool, max 120 live particles, reused.
//
// Two ways to use it:
// - timeline bursts (replay): `reserve()` sprites at build time and `addBurst()` them onto a
//   timeline. Bursts are plain tweens on setter proxies plus zero-length sets, so they are
//   seek-safe (they re-render correctly on any seek, even with events suppressed).
// - fire-and-forget bursts (gallery, editor): `emit()` acquires, plays and releases.
import type { Container } from 'pixi.js';
import gsap from 'gsap';
import type { ArtKit, PartSprite } from '@/art/ArtKit';
import { rng } from '@/art/rng';

export const MAX_PARTICLES = 120;

let budget = 1;

/**
 * Particle budget for every pool on the page: 1 normally, 0.5 in low power (SPEC §11 "halves
 * particles"). Applies to bursts reserved or emitted after the change.
 */
export function setParticleBudget(scale: number): void {
  budget = Math.max(0.1, Math.min(1, scale));
}

/** `n` scaled by the budget (at least 1 for any non-empty burst). */
export function budgeted(n: number): number {
  return n <= 0 ? 0 : Math.max(1, Math.round(n * budget));
}

export interface BurstOptions {
  /** Burst origin in the pool layer's local space. */
  x: number;
  y: number;
  /** Launch angle range in radians (0 = right, -PI/2 = up). Default: a fan upward. */
  angle?: readonly [number, number];
  /** Launch speed range, px/s. */
  speed?: readonly [number, number];
  /** Downward acceleration, px/s². */
  gravity?: number;
  /** Lifetime range, s. */
  life?: readonly [number, number];
  /** Scale at launch → at death. */
  scale?: readonly [number, number];
  /** Spin range, radians over the life. */
  spin?: readonly [number, number];
  /** Fade out over the last `fade` s of each particle's life. */
  fade?: number;
  /** Delay between consecutive particles, s. */
  stagger?: number;
  /** Spawn jitter around the origin, px. */
  spread?: number;
  seed?: number;
  /** Reduced motion (SPEC §9.6): no travel, a short fade in place. Callers also cut the count to 3. */
  reducedMotion?: boolean;
}

/** Plan one particle's flight: pure, so tests and seeks agree. */
export interface Flight {
  x0: number;
  y0: number;
  vx: number;
  vy: number;
  g: number;
  life: number;
  delay: number;
  s0: number;
  s1: number;
  spin: number;
}

export function planFlights(n: number, o: BurstOptions): Flight[] {
  const r = rng(o.seed ?? 1);
  const [a0, a1] = o.angle ?? [-Math.PI * 0.85, -Math.PI * 0.15];
  const [v0, v1] = o.speed ?? [120, 260];
  const [l0, l1] = o.life ?? [0.5, 0.8];
  const [s0, s1] = o.scale ?? [1, 0.6];
  const [sp0, sp1] = o.spin ?? [-2, 2];
  const spread = o.spread ?? 4;
  const out: Flight[] = [];
  for (let i = 0; i < n; i++) {
    const a = a0 + (a1 - a0) * r();
    const v = v0 + (v1 - v0) * r();
    out.push({
      x0: o.x + (r() - 0.5) * 2 * spread,
      y0: o.y + (r() - 0.5) * 2 * spread,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      g: o.gravity ?? 600,
      life: l0 + (l1 - l0) * r(),
      delay: i * (o.stagger ?? 0),
      s0,
      s1,
      spin: sp0 + (sp1 - sp0) * r(),
    });
  }
  return out;
}

/** Position of a flight `t` seconds after its launch. */
export function flightAt(f: Flight, t: number): { x: number; y: number } {
  return { x: f.x0 + f.vx * t, y: f.y0 + f.vy * t + 0.5 * f.g * t * t };
}

/** Total length of a burst, s. */
export function burstDuration(flights: readonly Flight[]): number {
  return flights.reduce((m, f) => Math.max(m, f.delay + f.life), 0);
}

/**
 * Append a burst for `sprites` (already in the pool layer) to `tl` at `at`. Returns its length.
 * Tween-only: a setter proxy per particle places it from the tween's progress.
 */
export function addBurst(tl: gsap.core.Timeline, sprites: readonly PartSprite[], at: number, o: BurstOptions): number {
  const flights = planFlights(sprites.length, o);
  const fade = o.fade ?? 0.2;
  const reduced = !!o.reducedMotion;
  sprites.forEach((s, i) => {
    const f = flights[i]!;
    const t0 = at + f.delay;
    let p = 0;
    const proxy = {
      get p(): number {
        return p;
      },
      set p(v: number) {
        p = v;
        const t = v * f.life;
        if (reduced) {
          s.position.set(f.x0, f.y0);
          s.scale.set(f.s0);
          s.rotation = 0;
          s.alpha = t < 0.15 ? t / 0.15 : t > f.life - fade ? Math.max(0, (f.life - t) / fade) : 1;
          return;
        }
        const pos = flightAt(f, t);
        s.position.set(pos.x, pos.y);
        s.scale.set(f.s0 + (f.s1 - f.s0) * v);
        s.rotation = f.spin * v;
        s.alpha = t > f.life - fade ? Math.max(0, (f.life - t) / fade) : 1;
      },
    };
    tl.set(s, { visible: true }, t0);
    tl.fromTo(proxy, { p: 0 }, { p: 1, duration: f.life, ease: 'none', immediateRender: false }, t0);
    tl.set(s, { visible: false }, t0 + f.life);
  });
  return burstDuration(flights);
}

export class ParticlePool {
  private readonly free: PartSprite[] = [];
  private readonly used = new Set<PartSprite>();
  private readonly running = new Set<gsap.core.Timeline>();
  private _frozen = false;

  constructor(
    private readonly kit: ArtKit,
    readonly layer: Container,
    readonly cap = MAX_PARTICLES,
  ) {}

  /** Sprites currently owned (reserved or flying). Never above `cap`. */
  get live(): number {
    return this.used.size;
  }

  /** Up to `n` hidden sprites showing `part`, owned until `release()`. Fewer if the cap is hit. */
  reserve(part: string, n: number): PartSprite[] {
    const out: PartSprite[] = [];
    const room = Math.max(0, Math.min(budgeted(n), this.cap - this.used.size));
    for (let i = 0; i < room; i++) {
      const s = this.free.pop() ?? this.kit.sprite(part);
      s.part = part;
      s.visible = false;
      s.alpha = 1;
      s.rotation = 0;
      s.scale.set(1);
      this.layer.addChild(s);
      this.used.add(s);
      out.push(s);
    }
    return out;
  }

  release(sprites: Iterable<PartSprite>): void {
    for (const s of sprites) {
      if (!this.used.delete(s)) continue;
      gsap.killTweensOf(s);
      s.visible = false;
      if (s.destroyed) continue;
      this.free.push(s);
    }
  }

  /** Fire-and-forget burst of up to `n` particles (runtime only; not for seekable timelines). */
  emit(part: string, n: number, o: BurstOptions): gsap.core.Timeline {
    const sprites = this.reserve(part, n);
    const tl = gsap.timeline({
      onComplete: () => {
        this.running.delete(tl);
        this.release(sprites);
      },
    });
    addBurst(tl, sprites, 0, o);
    this.running.add(tl);
    if (this._frozen) tl.pause();
    return tl;
  }

  /** Hit-stop: hold every fire-and-forget burst in place. */
  get frozen(): boolean {
    return this._frozen;
  }

  set frozen(on: boolean) {
    this._frozen = on;
    for (const tl of this.running) {
      if (on) tl.pause();
      else tl.resume();
    }
  }

  destroy(): void {
    for (const tl of this.running) tl.kill();
    this.running.clear();
    for (const s of [...this.used, ...this.free]) {
      gsap.killTweensOf(s);
      if (!s.destroyed) s.destroy();
    }
    this.used.clear();
    this.free.length = 0;
  }
}
