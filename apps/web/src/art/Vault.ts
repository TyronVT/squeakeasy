'use client';
import { Container, type DestroyOptions } from 'pixi.js';
import gsap from 'gsap';
import type { ArtKit, PartSprite } from './ArtKit';
import { Coin } from './Coin';
import { TUMBLER_ANGLES, VAULT } from './parts/vault';
import { rng } from './rng';

export type VaultState = 'closed' | 'rattle' | 'open' | 'empty';

const TAU = Math.PI * 2;
/** Door pose when swung open: squashed toward the hinge and nudged onto the arch. */
const OPEN_SX = 0.2;
const OPEN_SHIFT = -9;
/** Tumbler notch angle when aligned: pointing out from the seal centre. */
const ALIGNED = TUMBLER_ANGLES.map((a) => a + Math.PI / 2);
/** Scrambled offsets while the seal is locked. */
const SCRAMBLE = [1.1, -1.9, 2.6] as const;
/** Rattle amplitudes (SPEC §9.2); further rattles keep growing by 2 px. */
const rattleAmp = (i: number) => 2 * (i + 1);
const BURST = 12;
const BURST_REDUCED = 3;
const MOTES = 6;

/**
 * The gate vault (SPEC §7.4). Origin = floor centre under the door.
 * `setState` is instant; `rattle` / `open` return timelines for the replay compiler.
 * Set `reducedMotion` before calling them to get cross-fades instead of motion (SPEC §9.6).
 */
export class Vault extends Container {
  /** When true, animations cross-fade instead of moving (no shake, no hops). */
  reducedMotion = false;

  readonly door: Container;
  readonly seal: Container;
  private readonly chamber: PartSprite;
  private readonly loot: PartSprite;
  private readonly dust: PartSprite;
  private readonly cobweb: PartSprite;
  private readonly doorFace: PartSprite;
  private readonly sealRing: PartSprite;
  private readonly tumblers: PartSprite[];
  private readonly hinges: PartSprite[];
  private readonly motes: PartSprite[] = [];
  private readonly coins: Coin[] = [];
  private readonly fxLayer: Container;
  private tl: gsap.core.Timeline | null = null;
  private _state: VaultState = 'closed';
  private burstSeed = 1;
  private ownCoins = true;
  private _swingAt = 0;

  constructor(kit: ArtKit) {
    super({ label: 'vault' });

    this.chamber = kit.sprite('vault.chamber');
    this.loot = kit.sprite('vault.loot');
    this.loot.position.set(0, VAULT.floorY);
    this.dust = kit.sprite('vault.dust');
    this.dust.position.set(0, VAULT.floorY);
    this.cobweb = kit.sprite('vault.cobweb');
    this.cobweb.position.set(VAULT.webX, VAULT.webY);

    const moteLayer = new Container({ label: 'motes' });
    for (let i = 0; i < MOTES; i++) {
      const m = kit.sprite('vault.mote');
      m.visible = false;
      this.motes.push(m);
      moteLayer.addChild(m);
    }

    this.door = new Container({ label: 'door' });
    this.doorFace = kit.sprite('vault.door');
    this.seal = new Container({ label: 'seal' });
    this.seal.position.set(VAULT.doorR, 0);
    this.sealRing = kit.sprite('vault.seal.ring');
    this.seal.addChild(this.sealRing);
    this.tumblers = TUMBLER_ANGLES.map((a) => {
      const t = kit.sprite('vault.seal.tumbler');
      t.position.set(Math.cos(a) * VAULT.tumblerOrbit, Math.sin(a) * VAULT.tumblerOrbit);
      this.seal.addChild(t);
      return t;
    });
    this.door.addChild(this.doorFace, this.seal);

    this.hinges = [VAULT.doorY - 22, VAULT.doorY + 22].map((y) => {
      const h = kit.sprite('vault.hinge');
      h.position.set(VAULT.hingeX - 1, y);
      return h;
    });

    this.fxLayer = new Container({ label: 'coins' });
    for (let i = 0; i < BURST; i++) {
      const c = new Coin(kit);
      c.visible = false;
      this.coins.push(c);
      this.fxLayer.addChild(c);
    }

    this.addChild(this.chamber, this.loot, this.dust, this.cobweb, moteLayer, this.door, ...this.hinges, this.fxLayer);
    this.pose('closed');
  }

  get state(): VaultState {
    return this._state;
  }

  /** Jump to a state instantly (kills any running animation). */
  setState(state: VaultState): void {
    this.kill();
    this.pose(state);
  }

  reset(): void {
    this.setState('closed');
  }

  /** The cipher lock rattles `times` times with growing amplitude (2, 4, 6 px); tumblers twitch. */
  rattle(times = 3): gsap.core.Timeline {
    this.kill();
    this.pose('closed');
    this._state = 'rattle';
    const tl = this.track(gsap.timeline({ onComplete: () => this.settle('closed') }));
    const reduced = this.reducedMotion;
    const x0 = this.door.x;
    for (let i = 0; i < times; i++) {
      const at = `r${i}`;
      tl.addLabel(at);
      if (reduced) {
        // No motion: the seal dims and brightens instead, same rhythm.
        tl.to(this.sealRing, { alpha: 0.5, duration: 0.1, ease: 'power1.out' }, at);
        tl.to(this.sealRing, { alpha: 1, duration: 0.14, ease: 'power1.in' });
      } else {
        const amp = rattleAmp(i);
        tl.to(this.door, { x: x0 + amp, duration: 0.04, ease: 'power1.out' }, at);
        tl.to(this.door, { x: x0 - amp, duration: 0.07, ease: 'sine.inOut' });
        tl.to(this.door, { x: x0 + amp * 0.45, duration: 0.06, ease: 'sine.inOut' });
        tl.to(this.door, { x: x0, duration: 0.06, ease: 'power1.in' });
        tl.to(this.seal, { rotation: 0.03 * (i + 1), duration: 0.06, yoyo: true, repeat: 1, ease: 'sine.inOut' }, at);
        this.tumblers.forEach((t, k) => {
          const dir = k % 2 === 0 ? 1 : -1;
          tl.to(
            t,
            { rotation: t.rotation + dir * 0.35 * (i + 1), duration: 0.06, yoyo: true, repeat: 1, ease: 'power2.out' },
            `${at}+=${0.02 * k}`,
          );
        });
      }
      tl.to({}, { duration: 0.14 });
    }
    return tl;
  }

  /**
   * Tumblers spin into place, then the door swings toward the hinge.
   * `loot`: the gold pile shows and ~12 coins hop out. Otherwise: the empty chamber, dust settles.
   */
  open(loot: boolean, opts: { coins?: boolean } = {}): gsap.core.Timeline {
    this.kill();
    this.pose('closed');
    const target: VaultState = loot ? 'open' : 'empty';
    const tl = this.track(gsap.timeline({ onComplete: () => this.settle(target) }));
    this.ownCoins = opts.coins ?? true;
    if (this.reducedMotion) this.openReduced(tl, loot);
    else this.openFull(tl, loot);
    return tl;
  }

  /** Seconds into the last `open()` timeline when the door starts to swing (or fade, reduced). */
  get swingAt(): number {
    return this._swingAt;
  }

  private openFull(tl: gsap.core.Timeline, loot: boolean): void {
    // 1. Tumblers spin into place, one after another, then the seal clicks.
    this.tumblers.forEach((t, k) => {
      const turns = k % 2 === 0 ? TAU : -TAU;
      tl.to(t, { rotation: (ALIGNED[k] ?? 0) + turns, duration: 0.5, ease: 'back.out(2.2)' }, k * 0.12);
    });
    tl.to(this.seal.scale, { x: 1.16, y: 1.16, duration: 0.08, ease: 'power2.out' }, '>-0.08');
    tl.to(this.seal.scale, { x: 1, y: 1, duration: 0.2, ease: 'back.out(3)' });

    // 2. Reveal the chamber behind the door, then swing it.
    tl.call(() => {
      this.showInterior(loot ? 'open' : 'empty', 1);
      this.dust.alpha = 0;
    });
    tl.to(this.door.scale, { x: 1.05, duration: 0.09, ease: 'power1.out' });
    const swing = tl.duration();
    this._swingAt = swing;
    tl.to(this.door.scale, { x: OPEN_SX, duration: 0.45, ease: 'back.out(1.5)' }, swing);
    tl.to(this.door, { x: VAULT.hingeX + OPEN_SHIFT, duration: 0.45, ease: 'power2.out' }, swing);

    if (loot) {
      // 3a. The pile puffs up and coins hop out.
      this.loot.scale.set(1.1, 0.75);
      tl.to(this.loot.scale, { x: 1, y: 1, duration: 0.4, ease: 'back.out(3)' }, swing + 0.12);
      if (this.ownCoins) this.addBurst(tl, swing + 0.15, BURST, true);
    } else {
      // 3b. Empty: dust settles over ~1 s, the cobweb stirs in the draught.
      tl.to(this.dust, { alpha: 1, duration: 1, ease: 'power1.out' }, swing + 0.1);
      tl.fromTo(
        this.cobweb,
        { rotation: 0 },
        { rotation: 0.07, duration: 0.35, yoyo: true, repeat: 3, ease: 'sine.inOut' },
        swing + 0.1,
      );
      this.addMotes(tl, swing + 0.1, true);
    }
  }

  private openReduced(tl: gsap.core.Timeline, loot: boolean): void {
    const state: VaultState = loot ? 'open' : 'empty';
    // Seal unlocks: tumblers swap to the aligned pose under a quick dip.
    tl.to(this.seal, { alpha: 0.4, duration: 0.15 });
    tl.call(() => this.tumblers.forEach((t, k) => (t.rotation = ALIGNED[k] ?? 0)));
    tl.to(this.seal, { alpha: 1, duration: 0.15 });
    // Cross-fade the closed door out while the chamber fades in...
    tl.call(() => this.showInterior(state, 0));
    const fade = tl.duration();
    this._swingAt = fade;
    tl.to(this.door, { alpha: 0, duration: 0.3, ease: 'power1.inOut' }, fade);
    tl.to([this.loot, this.cobweb], { alpha: 1, duration: 0.3, ease: 'power1.inOut' }, fade);
    if (!loot) tl.to(this.dust, { alpha: 1, duration: 1, ease: 'power1.out' }, fade);
    // ...then fade the door back in at its open pose.
    tl.call(
      () => {
        this.door.scale.x = OPEN_SX;
        this.door.x = VAULT.hingeX + OPEN_SHIFT;
      },
      undefined,
      fade + 0.3,
    );
    tl.to(this.door, { alpha: 1, duration: 0.25, ease: 'power1.inOut' }, fade + 0.3);
    if (loot && this.ownCoins) this.addBurst(tl, fade + 0.2, BURST_REDUCED, false);
    else this.addMotes(tl, fade + 0.1, false);
  }

  /** Simple coin burst (M4 replaces this with the pooled fountain). */
  private addBurst(tl: gsap.core.Timeline, at: number, count: number, motion: boolean): void {
    const r = rng(this.burstSeed++ * 977);
    for (let i = 0; i < Math.min(count, this.coins.length); i++) {
      const c = this.coins[i]!;
      const side = i % 2 === 0 ? 1 : -1;
      const sx = (r() - 0.5) * 30;
      const sy = VAULT.floorY - 14 - r() * 10;
      const off = at + i * 0.04;
      tl.call(
        () => {
          c.position.set(sx, sy);
          c.scale.set(motion ? 0.6 : 0.8);
          c.alpha = motion ? 1 : 0;
          c.face.scale.x = 1;
          c.visible = true;
        },
        undefined,
        off,
      );
      if (!motion) {
        // Reduced: a few coins fade in over the pile and fade out, no movement.
        tl.to(c, { alpha: 1, duration: 0.2 }, off);
        tl.to(c, { alpha: 0, duration: 0.3 }, off + 0.6);
        continue;
      }
      const dur = 0.55 + r() * 0.2;
      const tx = side * (24 + r() * 58);
      const peak = VAULT.doorY - 40 - r() * 40;
      const land = -2 + r() * 4;
      tl.to(c, { x: tx, duration: dur, ease: 'none' }, off);
      tl.to(c.scale, { x: 0.8, y: 0.8, duration: dur * 0.5, ease: 'power1.out' }, off);
      tl.to(c, { y: peak, duration: dur * 0.45, ease: 'power2.out' }, off);
      tl.to(c, { y: land, duration: dur * 0.55, ease: 'power2.in' }, off + dur * 0.45);
      tl.to(c.face.scale, { x: -1, duration: 0.14, repeat: 4, yoyo: true, ease: 'sine.inOut' }, off);
      // Little bounce on landing, then fade.
      tl.to(c, { y: land - 7, duration: 0.12, yoyo: true, repeat: 1, ease: 'power1.out' }, off + dur);
      tl.to(c, { alpha: 0, duration: 0.35, ease: 'power1.in' }, off + dur + 0.6);
    }
  }

  /** Dust motes drift down and settle on the chamber floor (~1 s). */
  private addMotes(tl: gsap.core.Timeline, at: number, motion: boolean): void {
    const r = rng(this.burstSeed++ * 613);
    this.motes.forEach((m, i) => {
      const x = (r() - 0.5) * 60;
      const y = VAULT.doorY - 24 + r() * 26;
      const off = at + i * 0.08;
      tl.call(
        () => {
          m.position.set(x, y);
          m.alpha = 0;
          m.visible = true;
        },
        undefined,
        off,
      );
      tl.to(m, { alpha: 0.9, duration: 0.25 }, off);
      if (motion) {
        tl.to(m, { y: VAULT.floorY - 3, duration: 1.1, ease: 'sine.in' }, off);
        tl.to(m, { x: x + (r() - 0.5) * 14, duration: 1.1, ease: 'sine.inOut' }, off);
      }
      tl.to(m, { alpha: 0, duration: 0.35 }, off + 0.9);
    });
  }

  /** Instant pose for a state. */
  private pose(state: VaultState): void {
    this._state = state;
    const open = state === 'open' || state === 'empty';
    this.door.position.set(VAULT.hingeX + (open ? OPEN_SHIFT : 0), VAULT.doorY);
    this.door.scale.set(open ? OPEN_SX : 1, 1);
    this.door.rotation = 0;
    this.door.alpha = 1;
    this.seal.rotation = 0;
    this.seal.scale.set(1);
    this.seal.alpha = 1;
    this.sealRing.alpha = 1;
    this.tumblers.forEach((t, k) => {
      t.rotation = (ALIGNED[k] ?? 0) + (open ? 0 : (SCRAMBLE[k] ?? 0));
    });
    if (state === 'rattle') {
      // A frozen mid-rattle frame: door knocked aside, seal and tumblers askew.
      this.door.x += 5;
      this.seal.rotation = 0.12;
      this.tumblers.forEach((t, k) => (t.rotation += k % 2 === 0 ? 0.7 : -0.7));
    }
    this.showInterior(open ? state : 'closed', 1);
    this.loot.scale.set(1);
    this.cobweb.rotation = 0;
    for (const m of this.motes) m.visible = false;
    for (const c of this.coins) {
      c.visible = false;
      c.face.scale.x = 1;
    }
  }

  /** Which chamber contents are visible, at what alpha. */
  private showInterior(state: VaultState, alpha: number): void {
    const loot = state === 'open';
    const empty = state === 'empty';
    this.loot.visible = loot;
    this.loot.alpha = alpha;
    this.cobweb.visible = empty;
    this.cobweb.alpha = alpha;
    this.dust.visible = empty;
    this.dust.alpha = alpha;
  }

  private settle(state: VaultState): void {
    this._state = state;
    this.tl = null;
  }

  private track(tl: gsap.core.Timeline): gsap.core.Timeline {
    this.tl = tl;
    return tl;
  }

  private kill(): void {
    this.tl?.kill();
    this.tl = null;
  }

  override destroy(options?: DestroyOptions): void {
    this.kill();
    super.destroy(options);
  }
}
