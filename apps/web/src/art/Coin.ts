'use client';
import { Container, type DestroyOptions } from 'pixi.js';
import gsap from 'gsap';
import type { ArtKit, PartDef, PartSprite } from './ArtKit';
import type { Pen } from './pen';
import { arcPts } from './shapes';
import { C } from './tokens';

/** Coin radius at scale 1 (UNIT 64). */
export const COIN_R = 10;

function drawCoin(pen: Pen): void {
  const r = COIN_R;
  pen.circle(0, 0, r, { fill: C.vaultGold, outline: 2.5 });
  // Lower-right shade crescent, then the struck inner ring.
  pen.line(arcPts(0, 0, r - 2.6, r - 2.6, Math.PI * 0.05, Math.PI * 0.6), { width: 2.2, color: C.vaultDeep });
  pen.circle(0, 0, r - 4, { outline: 1.6, outlineColor: C.vaultDeep });
  // Raised centre boss.
  pen.dot(0.6, 0.6, 2.4, C.vaultDeep);
  pen.dot(0, 0, 2.2, C.vaultGold);
  // Shine.
  pen.line(arcPts(0, 0, r - 2.6, r - 2.6, Math.PI * 1.1, Math.PI * 1.42), { width: 2.2, color: C.vaultLight });
  pen.dot(-2.4, -4.2, 1.2, C.vaultLight);
}

export const coinParts: PartDef[] = [{ key: 'coin.face', draw: drawCoin }];

/** A single gold coin, origin at its centre. `spin()` loops a scaleX flip. */
export class Coin extends Container {
  readonly face: PartSprite;
  private spinTween: gsap.core.Tween | null = null;

  constructor(kit: ArtKit) {
    super({ label: 'coin' });
    this.face = kit.sprite('coin.face');
    this.addChild(this.face);
  }

  /** Loop a coin flip (scaleX 1 → -1 → 1). `period` is one full flip in seconds. */
  spin(period = 0.6): gsap.core.Tween {
    this.stopSpin();
    this.spinTween = gsap.fromTo(
      this.face.scale,
      { x: 1 },
      { x: -1, duration: period / 2, ease: 'sine.inOut', repeat: -1, yoyo: true },
    );
    return this.spinTween;
  }

  stopSpin(): void {
    this.spinTween?.kill();
    this.spinTween = null;
    this.face.scale.x = 1;
  }

  override destroy(options?: DestroyOptions): void {
    this.stopSpin();
    super.destroy(options);
  }
}
