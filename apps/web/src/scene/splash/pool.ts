'use client';
// Splash particle pool: fixed sprite pool stepped by the scene ticker (no tweens, no allocation
// per particle). The integration step is pure (`stepParticle`) and unit-tested.
import { Sprite, type BLEND_MODES, type Container, type Texture } from 'pixi.js';

export interface ParticleState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Downward acceleration, units/s². */
  g: number;
  /** Velocity kept per second (1 = no drag). */
  drag: number;
  age: number;
  life: number;
  rot: number;
  spin: number;
  s0: number;
  s1: number;
  a0: number;
  /** Fraction of life spent fading in/out at the end (0..1). */
  fade: number;
  /** Point the sprite along its velocity (sparks). */
  align: boolean;
}

export interface Spawn extends Partial<ParticleState> {
  x: number;
  y: number;
  texture: Texture;
  blend?: BLEND_MODES;
  tint?: number;
}

/** Advance one particle by dt seconds; returns false once it has expired. */
export function stepParticle(p: ParticleState, dt: number): boolean {
  p.age += dt;
  if (p.age >= p.life) return false;
  const keep = Math.pow(p.drag, dt);
  p.vx *= keep;
  p.vy = p.vy * keep + p.g * dt;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.rot = p.align ? Math.atan2(p.vy, p.vx) : p.rot + p.spin * dt;
  return true;
}

/** Scale and alpha of a particle at its current age. */
export function particleLook(p: ParticleState): { scale: number; alpha: number } {
  const t = Math.min(1, p.age / p.life);
  const scale = p.s0 + (p.s1 - p.s0) * t;
  const fadeFrom = 1 - p.fade;
  const alpha = t <= fadeFrom || p.fade <= 0 ? p.a0 : p.a0 * Math.max(0, (1 - t) / p.fade);
  return { scale, alpha };
}

interface Slot extends ParticleState {
  sprite: Sprite;
  live: boolean;
}

export class ParticlePool {
  private readonly slots: Slot[] = [];
  private next = 0;
  /** 1 normally, lower in low power: callers scale their counts with `n()`. */
  budget = 1;

  constructor(
    private readonly layer: Container,
    size: number,
  ) {
    for (let i = 0; i < size; i++) {
      const sprite = new Sprite();
      sprite.visible = false;
      layer.addChild(sprite);
      this.slots.push({
        sprite,
        live: false,
        x: 0, y: 0, vx: 0, vy: 0, g: 0, drag: 1, age: 0, life: 1,
        rot: 0, spin: 0, s0: 1, s1: 1, a0: 1, fade: 0.4, align: false,
      });
    }
  }

  /** `count` scaled by the budget, at least 1 for a non-empty burst. */
  n(count: number): number {
    return count <= 0 ? 0 : Math.max(1, Math.round(count * this.budget));
  }

  spawn(o: Spawn): void {
    // Round-robin: when full, the oldest slot is recycled (bursts never fail).
    const slot = this.slots[this.next]!;
    this.next = (this.next + 1) % this.slots.length;
    slot.live = true;
    slot.x = o.x;
    slot.y = o.y;
    slot.vx = o.vx ?? 0;
    slot.vy = o.vy ?? 0;
    slot.g = o.g ?? 0;
    slot.drag = o.drag ?? 1;
    slot.age = 0;
    slot.life = o.life ?? 0.6;
    slot.rot = o.rot ?? 0;
    slot.spin = o.spin ?? 0;
    slot.s0 = o.s0 ?? 1;
    slot.s1 = o.s1 ?? slot.s0;
    slot.a0 = o.a0 ?? 1;
    slot.fade = o.fade ?? 0.4;
    slot.align = o.align ?? false;
    const s = slot.sprite;
    if (s.texture !== o.texture) {
      s.texture = o.texture;
      const a = o.texture.defaultAnchor;
      s.anchor.set(a?.x ?? 0.5, a?.y ?? 0.5);
    }
    s.blendMode = o.blend ?? 'normal';
    s.tint = o.tint ?? 0xffffff;
    this.apply(slot);
    s.visible = true;
  }

  update(dt: number): void {
    for (const slot of this.slots) {
      if (!slot.live) continue;
      if (!stepParticle(slot, dt)) {
        slot.live = false;
        slot.sprite.visible = false;
        continue;
      }
      this.apply(slot);
    }
  }

  clear(): void {
    for (const slot of this.slots) {
      slot.live = false;
      slot.sprite.visible = false;
    }
  }

  get liveCount(): number {
    let n = 0;
    for (const s of this.slots) if (s.live) n++;
    return n;
  }

  private apply(slot: Slot): void {
    const { scale, alpha } = particleLook(slot);
    const s = slot.sprite;
    s.position.set(slot.x, slot.y);
    s.rotation = slot.rot;
    s.scale.set(scale);
    s.alpha = alpha;
  }

  get container(): Container {
    return this.layer;
  }
}
