'use client';
import { Container } from 'pixi.js';
import gsap from 'gsap';
import type { ArtKit, PartSprite } from '@/art/ArtKit';
import { Mouse, type MouseRole } from '@/art/Mouse';
import {
  CREW_WEAPON,
  type CrewGear,
  type CrewGearState,
  type CrewWeapon,
  type Element,
  type PlayOptions,
  type Timeline,
} from '@/art/v2/contracts';
import { CREW_GEO, WEAPON_PARTS, gearKey } from './parts';

/**
 * Every pose value the gear reads. Motions tween one `GearPose` and `apply()` writes the
 * transforms (plus the breathe bob read off the mouse's head), so nothing fights.
 */
export interface GearPose {
  /** Grip offset toward the facing direction (body space, px). */
  reach: number;
  /** Grip offset, + is down. */
  lift: number;
  /** Weapon rotation around the grip, added to its rest tilt (+ tips the top forward). */
  tilt: number;
  /** `use` effect (flare, glint, shine) opacity, 0..1. */
  fx: number;
  /** `use` effect scale. */
  fxScale: number;
  /** Cap tilt on the crown (+ tips forward). */
  cap: number;
}

export const GEAR_REST: Readonly<GearPose> = { reach: 0, lift: 0, tilt: 0, fx: 0, fxScale: 1, cap: 0 };

/** The held peak of each counter move: torch thrust, spear jab, shield raise, fist pump. */
export const USE_POSE: Readonly<Record<CrewWeapon, Readonly<GearPose>>> = {
  torch: { reach: 7, lift: -2, tilt: 0.55, fx: 1, fxScale: 1, cap: 0 },
  iceSpear: { reach: 9, lift: -3, tilt: 1.3, fx: 1, fxScale: 1, cap: 0 },
  ironShield: { reach: 4, lift: -9, tilt: -0.08, fx: 1, fxScale: 1, cap: 0 },
  none: { reach: 3, lift: -12, tilt: 0, fx: 0, fxScale: 1, cap: 0.06 },
};

/** Wind-up before the move (the spear is drawn back level, the torch cocked back). */
const WINDUP: Readonly<Record<CrewWeapon, Partial<GearPose>>> = {
  torch: { reach: -3, lift: 1, tilt: -0.35 },
  iceSpear: { reach: -6, lift: -3, tilt: 1.2 },
  ironShield: { reach: -2, lift: 2, tilt: 0.1 },
  none: { reach: -1, lift: 2, tilt: 0 },
};

/** `use` beats (s): wind-up, strike, effect peak, release, back at rest. */
export const USE_T = { windup: 0, strike: 0.12, impact: 0.2, release: 0.42, end: 0.62 } as const;
/** `hurt` length, matching `Mouse.hurt` (~310 ms). */
export const HURT_T = { knock: 0.06, end: 0.31 } as const;

/**
 * Knocked askew, away from the hit. `localDir` is the hit direction in the rig's own space
 * (+1 = from in front of the mouse), i.e. `dir * mouse.facing`.
 */
export function hurtPose(weapon: CrewWeapon, localDir: 1 | -1): GearPose {
  const tip = weapon === 'ironShield' ? 0.35 : weapon === 'none' ? 0 : 0.6;
  return { reach: -3 * localDir, lift: 3, tilt: -tip * localDir, fx: 0, fxScale: 1, cap: -0.22 * localDir };
}

function poseFor(weapon: CrewWeapon, state: CrewGearState): GearPose {
  if (state === 'use') return { ...USE_POSE[weapon] };
  if (state === 'hurt') return hurtPose(weapon, 1);
  return { ...GEAR_REST };
}

/** Flame stays upright while the torch swings. */
const FLAME_UPRIGHT = 1;
const FLICKER = { amp: 0.08, hz: 3.2 } as const;

/**
 * Crew gear on an existing raider `Mouse` (PIVOT §4 pack C). Swaps the mouse's headpiece for the
 * element cap and puts a weapon in its front paw. Build on a 'scout' or 'tank' mouse (not the
 * leader's lamp or the hauler's sack); `createCrewMouse` uses 'tank', whose splayed ears make the
 * crew read apart from the raider roles at 32 px.
 *
 * ```
 * mouse.body
 * ├ … tail, bodySprite, feet
 * ├ gear (root)        at CREW_GEO.grip, under the head
 * │ └ arm              reach / lift / bob, rotation = rest tilt + tilt
 * │   ├ weapon, effect (flare under the flame / glint / shine), flame (torch)
 * │   └ paw            over the shaft (under the shield)
 * └ head
 *   └ headpiece
 *     └ capWrap        pivot on the crown (cap tilt)
 *       └ cap
 * ```
 */
export class EquippedGear implements CrewGear {
  readonly element: Element;
  readonly weapon: CrewWeapon;
  readonly mouse: Mouse;
  readonly root: Container;
  readonly arm: Container;
  readonly capWrap: Container;
  readonly cap: PartSprite;
  readonly paw: PartSprite;
  readonly weaponSprite: PartSprite | null;
  /** The `use` effect: torch flare, spear glint, shield shine (null for plain). */
  readonly effect: PartSprite | null;
  /** Torch only. */
  readonly flame: PartSprite | null;
  /** The live pose (motions tween it). */
  readonly pose: GearPose = { ...GEAR_REST };

  private _state: CrewGearState = 'idle';
  private destroyed = false;
  private readonly motions = new Set<Timeline>();
  private readonly tick = () => this.apply();
  private readonly onMouseDestroyed = () => this.destroy();

  constructor(kit: ArtKit, mouse: Mouse, element: Element) {
    this.element = element;
    this.weapon = CREW_WEAPON[element];
    this.mouse = mouse;

    for (const c of mouse.headpiece.removeChildren()) c.destroy();
    const { capPivot } = CREW_GEO;
    this.capWrap = mouse.headpiece.addChild(new Container({ label: 'crewCap' }));
    this.capWrap.position.set(capPivot.x, capPivot.y);
    this.capWrap.pivot.set(capPivot.x, capPivot.y);
    this.cap = this.capWrap.addChild(kit.sprite(gearKey.cap(element)));

    this.root = new Container({ label: `crewGear-${element}` });
    this.root.position.set(CREW_GEO.grip.x, CREW_GEO.grip.y);
    mouse.body.addChildAt(this.root, mouse.body.getChildIndex(mouse.head));
    this.arm = this.root.addChild(new Container({ label: 'arm' }));

    const parts = WEAPON_PARTS[this.weapon];
    const at = CREW_GEO.fxAt[this.weapon];
    this.paw = kit.sprite(gearKey.paw);
    this.weaponSprite = parts.weapon ? kit.sprite(parts.weapon) : null;
    this.effect = parts.fx ? kit.sprite(parts.fx) : null;
    this.effect?.position.set(at.x, at.y);
    this.flame = this.weapon === 'torch' ? kit.sprite(gearKey.flame) : null;
    this.flame?.position.set(at.x, at.y);

    const order: (PartSprite | null)[] =
      this.weapon === 'ironShield'
        ? [this.paw, this.weaponSprite, this.effect]
        : this.weapon === 'torch'
          ? [this.weaponSprite, this.effect, this.flame, this.paw]
          : [this.weaponSprite, this.paw, this.effect];
    for (const s of order) if (s) this.arm.addChild(s);

    mouse.once('destroyed', this.onMouseDestroyed);
    this.apply();
    gsap.ticker.add(this.tick);
  }

  get state(): CrewGearState {
    return this._state;
  }

  /** Instant state change: kills running motion and snaps to the state's pose (`hurt`: hit from the front). */
  setState(state: CrewGearState): void {
    this.stop();
    this._state = state;
    this.snap(poseFor(this.weapon, state));
  }

  /**
   * The counter move (~0.62 s): torch thrust with a flame flare, spear jab with a frost glint,
   * shield raise with a clang shine, or a little fist pump for plain. Settles back to idle.
   * Reduced motion: the pose snaps (no travel) and the effect cross-fades in place, same beats.
   */
  use(opts: PlayOptions = {}): Timeline {
    const reduced = opts.reducedMotion ?? this.mouse.reducedMotion;
    const w = this.weapon;
    const peak = USE_POSE[w];
    const tl = gsap.timeline();
    const vars = { onUpdate: this.tick };
    this._state = 'use';
    tl.call(() => void (this._state = 'use'), undefined, 0);

    if (reduced) {
      tl.call(() => this.snap({ ...peak, fx: 0, fxScale: 1 }), undefined, USE_T.strike);
      if (this.effect) {
        tl.to(this.pose, { fx: 1, duration: USE_T.impact - USE_T.strike, ease: 'none', ...vars }, USE_T.strike).to(
          this.pose,
          { fx: 0, duration: 0.18, ease: 'none', ...vars },
          USE_T.release,
        );
      }
      tl.call(() => this.snap(GEAR_REST), undefined, USE_T.end - 0.001);
    } else {
      const peakMove = { reach: peak.reach, lift: peak.lift, tilt: peak.tilt, cap: peak.cap };
      tl.to(this.pose, { ...WINDUP[w], fx: 0, fxScale: 1, duration: USE_T.strike, ease: 'power2.out', ...vars }, USE_T.windup);
      if (w === 'none') {
        // Fist pump: up, half down, up again.
        tl.to(this.pose, { ...peakMove, duration: 0.1, ease: 'power3.out', ...vars }, USE_T.strike)
          .to(this.pose, { lift: peak.lift / 2, duration: 0.08, ease: 'sine.in', ...vars }, USE_T.strike + 0.12)
          .to(this.pose, { lift: peak.lift, duration: 0.08, ease: 'power2.out', ...vars }, USE_T.strike + 0.2);
      } else {
        tl.to(this.pose, { ...peakMove, duration: USE_T.impact - USE_T.strike, ease: 'power3.in', ...vars }, USE_T.strike)
          .fromTo(this.pose, { fx: 1, fxScale: 0.4 }, { fxScale: 1.25, duration: 0.08, ease: 'back.out(2)', immediateRender: false, ...vars }, USE_T.impact)
          .to(this.pose, { fxScale: 1, duration: 0.08, ease: 'power1.out', ...vars }, USE_T.impact + 0.08)
          .to(this.pose, { fx: 0, duration: 0.18, ease: 'power1.in', ...vars }, USE_T.release);
      }
      tl.to(this.pose, { reach: 0, lift: 0, tilt: 0, cap: 0, duration: USE_T.end - USE_T.release, ease: 'sine.inOut', ...vars }, USE_T.release);
    }
    tl.call(() => void (this._state = 'idle'), undefined, USE_T.end);
    return this.track(tl);
  }

  /**
   * Weapon knocked askew away from the hit (`dir` as in `Mouse.hurt`: +1 = the hit came from +x),
   * cap tipped; holds the askew pose (state `hurt`) until `setState` or `use`. Plays alongside
   * `Mouse.hurt(dir)`, same length. Reduced motion: snaps to the askew pose.
   */
  hurt(dir: 1 | -1, opts: PlayOptions = {}): Timeline {
    const reduced = opts.reducedMotion ?? this.mouse.reducedMotion;
    const local = (dir * this.mouse.facing) as 1 | -1;
    const askew = hurtPose(this.weapon, local);
    const tl = gsap.timeline();
    const vars = { onUpdate: this.tick };
    this._state = 'hurt';
    tl.call(() => void (this._state = 'hurt'), undefined, 0);
    if (reduced) {
      tl.call(() => this.snap(askew), undefined, 0).to({}, { duration: HURT_T.end }, 0);
    } else {
      const over = { reach: askew.reach * 1.5, lift: askew.lift * 1.3, tilt: askew.tilt * 1.5, cap: askew.cap * 1.5 };
      tl.to(this.pose, { ...over, fx: 0, fxScale: 1, duration: HURT_T.knock, ease: 'power2.out', ...vars }, 0).to(
        this.pose,
        { ...askew, duration: HURT_T.end - HURT_T.knock, ease: 'back.out(2.5)', ...vars },
        HURT_T.knock,
      );
    }
    return this.track(tl);
  }

  /** Kill running gear motions (the pose stays where it is). */
  stop(): void {
    for (const tl of this.motions) tl.kill();
    this.motions.clear();
    gsap.killTweensOf(this.pose);
  }

  /** Remove the gear from the mouse (the mouse is not destroyed; its old headpiece is gone). */
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.stop();
    gsap.ticker.remove(this.tick);
    this.mouse.off('destroyed', this.onMouseDestroyed);
    if (!this.root.destroyed) this.root.destroy({ children: true });
    if (!this.capWrap.destroyed) this.capWrap.destroy({ children: true });
  }

  // ---------------------------------------------------------------- internals

  private snap(p: Readonly<GearPose>): void {
    Object.assign(this.pose, p);
    this.apply();
  }

  /** Writes the pose (plus the breathe bob and the flame flicker) to the transforms. */
  private apply(): void {
    if (this.destroyed || this.root.destroyed || this.mouse.destroyed) return;
    const p = this.pose;
    const bob = (this.mouse.head.y - CREW_GEO.neckY) * CREW_GEO.bob;
    this.arm.position.set(p.reach, p.lift + bob);
    this.arm.rotation = CREW_GEO.restTilt[this.weapon] + p.tilt;
    this.capWrap.rotation = p.cap;
    if (this.effect) {
      this.effect.visible = p.fx > 0.001;
      this.effect.alpha = Math.min(1, Math.max(0, p.fx));
      this.effect.scale.set(p.fxScale);
    }
    if (this.flame) {
      const upright = -this.arm.rotation * FLAME_UPRIGHT;
      this.flame.rotation = upright;
      if (this.effect) this.effect.rotation = upright;
      const still = this.mouse.reducedMotion || this.mouse.isFrozen;
      this.flame.scale.set(1, still ? 1 : 1 + FLICKER.amp * Math.sin(gsap.ticker.time * Math.PI * 2 * FLICKER.hz));
    }
  }

  private track(tl: Timeline): Timeline {
    for (const m of this.motions) if (m.progress() === 1 && !m.isActive()) this.motions.delete(m);
    this.motions.add(tl);
    return tl;
  }
}

/**
 * Equip an existing mouse with the element's cap and weapon (see `EquippedGear`). The sprites come
 * from the kit the mouse was built with; pass `kit` to override.
 */
export function equipCrew(mouse: Mouse, element: Element, kit: ArtKit = kitOf(mouse)): EquippedGear {
  return new EquippedGear(kit, mouse, element);
}

/**
 * The ArtKit a mouse was built with. `Mouse.kit` is private in art/Mouse.ts (a shared file packs do
 * not edit), so read it at runtime; the contract's `equipCrew(mouse, element)` takes no kit.
 */
function kitOf(mouse: Mouse): ArtKit {
  const kit = (mouse as unknown as { kit?: ArtKit }).kit;
  if (!kit) throw new Error('equipCrew: the mouse has no ArtKit');
  return kit;
}

/** The base role crew mice are built on: no lamp, no sack, ears splayed under the cap. */
export const CREW_BASE_ROLE: MouseRole = 'tank';

/** A new crew mouse of `element`, ready to go. */
export function createCrewMouse(kit: ArtKit, element: Element): { mouse: Mouse; gear: EquippedGear } {
  const mouse = new Mouse(kit, CREW_BASE_ROLE);
  mouse.label = `crew-${element}`;
  return { mouse, gear: new EquippedGear(kit, mouse, element) };
}
