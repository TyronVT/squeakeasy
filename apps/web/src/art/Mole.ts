'use client';
import { Container, Graphics, type DestroyOptions } from 'pixi.js';
import gsap from 'gsap';
import type { ArtKit, PartSprite } from './ArtKit';
import { MOLE } from './parts/mole';

export type MoleState = 'hidden' | 'up' | 'bonk' | 'smug';
export type MoleFace = 'normal' | 'smug' | 'surprised';

/** Clod flight paths out of the burrow on pop-up: start x, end x, peak y. */
const CLODS = [
  { x: -14, tx: -40, peak: -44 },
  { x: 10, tx: 34, peak: -50 },
  { x: -2, tx: -22, peak: -58 },
] as const;

/**
 * Mole bouncer (SPEC §7.4). Origin at the ground point under the mound.
 *
 * Rig (all exposed for M2):
 * - `lift`: rises out of / sinks into the burrow (y), masked below ground.
 * - `body`: squash, lean and bob; origin at the bottom-centre of the torso.
 * - `arm`: arm + frying pan, pivoted at the shoulder (rotate it).
 * - `face`: swappable face sprite (`normal`, `smug`, `surprised`).
 *
 * Motion methods build a fresh timeline from the current values and never kill other
 * timelines, so a replay compiler can compose them. Set `reducedMotion` before calling:
 * then motions use fades and instant swaps only.
 */
export class Mole extends Container {
  readonly moundBack: PartSprite;
  readonly lift: Container;
  readonly body: Container;
  readonly torso: PartSprite;
  readonly goggles: PartSprite;
  readonly face: PartSprite;
  readonly arm: Container;
  readonly pan: PartSprite;
  readonly mound: PartSprite;
  readonly clods: PartSprite[];
  /** Read when a motion method is called (SPEC §9.6). */
  reducedMotion = false;

  private readonly clip: Graphics;
  private _state: MoleState = 'up';
  private _face: MoleFace = 'normal';
  private idleTl: gsap.core.Timeline | null = null;

  constructor(kit: ArtKit, state: MoleState = 'up') {
    super({ label: 'mole' });

    this.moundBack = kit.sprite('mole.moundBack');

    // Static clip: nothing of the mole shows below ground. Drawn once, never redrawn.
    this.clip = new Graphics({ label: 'mole.clip' }).rect(-160, -320, 320, 320 + MOLE.clipBelow).fill(0xffffff);

    this.lift = new Container({ label: 'mole.lift' });
    this.lift.mask = this.clip;
    this.body = new Container({ label: 'mole.body' });
    this.body.y = MOLE.bodyY;

    this.torso = kit.sprite('mole.torso');
    this.goggles = kit.sprite('mole.goggles');
    this.goggles.position.set(MOLE.goggles.x, MOLE.goggles.y);
    this.face = kit.sprite('mole.face.normal');
    this.face.position.set(MOLE.face.x, MOLE.face.y);
    this.arm = new Container({ label: 'mole.arm' });
    this.arm.position.set(MOLE.shoulder.x, MOLE.shoulder.y);
    this.pan = kit.sprite('mole.arm');
    this.arm.addChild(this.pan);
    this.body.addChild(this.torso, this.goggles, this.face, this.arm);
    this.lift.addChild(this.body);

    this.mound = kit.sprite('mole.mound');
    this.clods = CLODS.map(() => {
      const c = kit.sprite('mole.clod');
      c.visible = false;
      return c;
    });

    this.addChild(this.moundBack, this.clip, this.lift, this.mound, ...this.clods);
    this.setState(state);
  }

  get state(): MoleState {
    return this._state;
  }

  get faceName(): MoleFace {
    return this._face;
  }

  setFace(face: MoleFace): void {
    this._face = face;
    this.face.part = `mole.face.${face}`;
  }

  /** Instant set, no tweens. Kills running tweens on the rig. */
  setState(state: MoleState): void {
    this.killRig();
    this._state = state;
    this.lift.alpha = 1;
    this.lift.y = state === 'hidden' ? MOLE.hiddenY : 0;
    this.body.y = MOLE.bodyY;
    this.body.scale.set(1);
    this.body.rotation = state === 'bonk' ? 0.08 : 0;
    this.arm.rotation =
      state === 'bonk' ? MOLE.arm.swing : state === 'smug' ? MOLE.arm.smug : state === 'hidden' ? MOLE.arm.tuck : MOLE.arm.rest;
    this.setFace(state === 'smug' ? 'smug' : 'normal');
    for (const c of this.clods) c.visible = false;
    if (state === 'smug' && !this.reducedMotion) this.startIdle();
  }

  /** Burst out of the burrow, clods flying (~0.45 s). */
  popUp(): gsap.core.Timeline {
    const tl = gsap.timeline();
    tl.call(() => {
      this.stopIdle();
      this._state = 'up';
    });
    if (this.reducedMotion) {
      tl.set(this.lift, { y: 0, alpha: 0 })
        .set(this.body, { y: MOLE.bodyY, rotation: 0 })
        .set(this.body.scale, { x: 1, y: 1 })
        .set(this.arm, { rotation: MOLE.arm.rest })
        .call(() => this.setFace('normal'))
        .to(this.lift, { alpha: 1, duration: 0.2, ease: 'none' });
      return tl;
    }
    tl.call(() => this.setFace('surprised'))
      .set(this.lift, { y: MOLE.hiddenY, alpha: 1 })
      .set(this.body, { y: MOLE.bodyY, rotation: 0 })
      .set(this.body.scale, { x: 0.88, y: 1.14 })
      .set(this.arm, { rotation: MOLE.arm.tuck })
      .to(this.lift, { y: 0, duration: 0.3, ease: 'back.out(1.6)' }, 0)
      .to(this.body.scale, { x: 1.1, y: 0.9, duration: 0.08, ease: 'power2.out' }, 0.2)
      .to(this.body.scale, { x: 1, y: 1, duration: 0.2, ease: 'back.out(2)' }, 0.28)
      .to(this.arm, { rotation: MOLE.arm.rest, duration: 0.22, ease: 'back.out(2.5)' }, 0.22)
      .call(() => this.setFace('normal'), undefined, 0.32);
    this.addClods(tl, 0.04);
    return tl;
  }

  /** Wind up, swing the pan, hold the follow-through, recover (~0.75 s). Pops up first if hidden. */
  bonk(): gsap.core.Timeline {
    const tl = gsap.timeline();
    if (this._state === 'hidden') tl.add(this.popUp());
    tl.call(() => {
      this.stopIdle();
      this._state = 'bonk';
      this.setFace('normal');
    });
    if (this.reducedMotion) {
      tl.set(this.arm, { rotation: MOLE.arm.swing })
        .set(this.body, { rotation: 0.08 })
        .to({}, { duration: 0.3 })
        .set(this.arm, { rotation: MOLE.arm.rest })
        .set(this.body, { rotation: 0 })
        .call(() => {
          this._state = 'up';
        });
      return tl;
    }
    const t = tl.duration();
    tl.to(this.arm, { rotation: MOLE.arm.wind, duration: 0.18, ease: 'power2.out' }, t)
      .to(this.body, { rotation: -0.07, duration: 0.18, ease: 'power2.out' }, t)
      .to(this.body.scale, { x: 0.96, y: 1.05, duration: 0.18, ease: 'power2.out' }, t)
      // The swing: fast, eased in, with a squash on contact.
      .to(this.arm, { rotation: MOLE.arm.swing, duration: 0.09, ease: 'power3.in' }, t + 0.2)
      .to(this.body, { rotation: 0.09, duration: 0.09, ease: 'power3.in' }, t + 0.2)
      .to(this.body.scale, { x: 1.1, y: 0.92, duration: 0.07, ease: 'power2.out' }, t + 0.29)
      .call(() => this.setFace('smug'), undefined, t + 0.3)
      // Hold the follow-through, then recover.
      .to(this.arm, { rotation: MOLE.arm.rest, duration: 0.32, ease: 'back.out(2)' }, t + 0.45)
      .to(this.body, { rotation: 0, duration: 0.28, ease: 'power2.out' }, t + 0.45)
      .to(this.body.scale, { x: 1, y: 1, duration: 0.28, ease: 'back.out(2)' }, t + 0.36)
      .call(
        () => {
          this._state = 'up';
          this.setFace('normal');
        },
        undefined,
        t + 0.77,
      );
    return tl;
  }

  /** Half-lidded, chest puffed, pan on the shoulder; then a slow idle bob loops. */
  smug(): gsap.core.Timeline {
    const tl = gsap.timeline();
    tl.call(() => {
      this.stopIdle();
      this._state = 'smug';
      this.setFace('smug');
    });
    if (this.reducedMotion) {
      tl.set(this.arm, { rotation: MOLE.arm.smug }).set(this.body, { rotation: 0, y: MOLE.bodyY });
      return tl;
    }
    tl.to(this.body.scale, { x: 0.95, y: 1.06, duration: 0.18, ease: 'power2.out' }, 0)
      .to(this.body, { rotation: -0.04, y: MOLE.bodyY, duration: 0.18, ease: 'power2.out' }, 0)
      .to(this.arm, { rotation: MOLE.arm.smug, duration: 0.3, ease: 'back.out(2)' }, 0)
      .to(this.body.scale, { x: 1, y: 1, duration: 0.35, ease: 'back.out(2)' }, 0.18)
      .to(this.body, { rotation: 0, duration: 0.35, ease: 'sine.inOut' }, 0.18)
      .call(() => this.startIdle(), undefined, 0.55);
    return tl;
  }

  /** Duck: pan over the head, quick squash, sink into the burrow (~0.3 s). */
  hide(): gsap.core.Timeline {
    const tl = gsap.timeline();
    tl.call(() => {
      this.stopIdle();
      this.setFace('surprised');
    });
    if (this.reducedMotion) {
      tl.to(this.lift, { alpha: 0, duration: 0.2, ease: 'none' })
        .set(this.lift, { y: MOLE.hiddenY, alpha: 1 })
        .set(this.arm, { rotation: MOLE.arm.tuck })
        .call(() => {
          this._state = 'hidden';
          this.setFace('normal');
        });
      return tl;
    }
    tl.to(this.arm, { rotation: MOLE.arm.tuck, duration: 0.1, ease: 'power2.out' }, 0)
      .to(this.body, { rotation: 0, y: MOLE.bodyY, duration: 0.08 }, 0)
      .to(this.body.scale, { x: 1.08, y: 0.9, duration: 0.07, ease: 'power2.out' }, 0)
      .to(this.body.scale, { x: 0.9, y: 1.12, duration: 0.1, ease: 'power2.in' }, 0.08)
      .to(this.lift, { y: MOLE.hiddenY, duration: 0.2, ease: 'power2.in' }, 0.08)
      .set(this.body.scale, { x: 1, y: 1 })
      .call(() => {
        this._state = 'hidden';
        this.setFace('normal');
      });
    return tl;
  }

  private addClods(tl: gsap.core.Timeline, at: number): void {
    const y0 = MOLE.hole.y;
    CLODS.forEach((p, i) => {
      const c = this.clods[i];
      if (!c) return;
      const t = at + i * 0.03;
      tl.set(c, { visible: true, alpha: 1, x: p.x, y: y0, rotation: 0 }, t)
        .to(c, { x: p.tx, rotation: p.tx > 0 ? 3 : -3, duration: 0.5, ease: 'none' }, t)
        .to(c, { y: p.peak, duration: 0.2, ease: 'power2.out' }, t)
        .to(c, { y: -3, duration: 0.3, ease: 'power2.in' }, t + 0.2)
        .to(c, { alpha: 0, duration: 0.15 }, t + 0.45)
        .set(c, { visible: false }, t + 0.6);
    });
  }

  private startIdle(): void {
    this.stopIdle();
    const tl = gsap.timeline({ repeat: -1, yoyo: true });
    tl.to(this.body, { y: MOLE.bodyY - 1.6, duration: 0.9, ease: 'sine.inOut' }, 0).to(
      this.arm,
      { rotation: MOLE.arm.smug + 0.07, duration: 0.9, ease: 'sine.inOut' },
      0,
    );
    this.idleTl = tl;
  }

  private stopIdle(): void {
    this.idleTl?.kill();
    this.idleTl = null;
  }

  private killRig(): void {
    this.stopIdle();
    gsap.killTweensOf([this.lift, this.body, this.body.scale, this.arm, ...this.clods]);
  }

  override destroy(options?: DestroyOptions): void {
    this.killRig();
    super.destroy(options);
  }
}
