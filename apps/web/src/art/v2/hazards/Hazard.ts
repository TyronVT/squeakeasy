'use client';
// Pack A: hazards (docs/PIVOT.md §2.2, §4). One interface for every non-guard piece:
// `createHazard(kit, kind)` returns a `HazardView` whose origin is the lane floor centre of a
// ~150 x 110 cell (same as `Trap`). Built from baked `hz.*` parts; motion animates sprites only.
//
// sealed    = under the SealedCell fog, nothing of the hazard shows (SPEC §9.4).
// armed     = the owner's view (grate glows, axe hangs at rest, vent bristles with frost crystals).
// triggered = fired, ends with a persistent decal (scorch, blade gouges, rime).
// countered = beaten by the lead mouse's element (COUNTER_LOOK: doused, frozen, melted).
import { Container, type DestroyOptions } from 'pixi.js';
import gsap from 'gsap';
import type { ArtKit, PartSprite } from '@/art/ArtKit';
import { TRAP_GEO } from '@/art/parts/traps';
import { SealedCell, Trap } from '@/art/Trap';
import type {
  CreateHazard,
  ElementHazardKind,
  HazardKind,
  HazardState,
  HazardView,
  PlayOptions,
  Timeline,
} from '@/art/v2/contracts';
import { HZ_GEO, frozenIcicleAnchor, pendulumKeys } from './geo';

/** Reduced motion (SPEC §9.6): cross-fade to the end pose, no travel, shake or pops. */
const CROSSFADE = 0.2;
const DECAL_FADE = 0.25;

type Pose = Exclude<HazardState, 'sealed'>;

interface HazardBody {
  root: Container;
  /** Everything the motions tween, for killTweensOf. */
  targets: object[];
  /** Instant end pose; hides every particle. */
  pose(p: Pose): void;
  /** Append armed -> triggered. Returns the time the decal starts to fade in. */
  trigger(tl: Timeline): number;
  /** Append armed -> countered. */
  counter(tl: Timeline): void;
}

function part(kit: ArtKit, key: string, x = 0, y = 0): PartSprite {
  const s = kit.sprite(key);
  s.position.set(x, y);
  return s;
}

/** Hide particles and park them at rest, so every pose is exact whatever ran before. */
function hide(items: readonly Container[]): void {
  for (const s of items) {
    s.visible = false;
    s.alpha = 0;
    s.position.set(0, 0);
    s.rotation = 0;
    s.scale.set(1);
  }
}

// ---------------------------------------------------------------------------
// Ember grate
// ---------------------------------------------------------------------------

function grateBody(kit: ArtKit): HazardBody {
  const G = HZ_GEO.grate;
  const root = new Container({ label: 'grate' });
  const glow = part(kit, 'hz.grate.glow', 0, G.glowY);
  const pit = part(kit, 'hz.grate.pit');
  const flames = part(kit, 'hz.grate.flames', 0, G.flameBaseY);
  const coals = part(kit, 'hz.grate.coals');
  const ash = part(kit, 'hz.grate.ash');
  const cage = part(kit, 'hz.grate.cage');
  const smoke = G.smoke.map(() => part(kit, 'hz.smoke'));
  const sparks = G.sparks.map(() => part(kit, 'hz.grate.spark'));
  root.addChild(glow, pit, flames, coals, ash, cage, ...smoke, ...sparks);

  return {
    root,
    targets: [glow, glow.scale, flames, flames.scale, coals, ash, ...smoke, ...smoke.map((s) => s.scale), ...sparks],
    pose(p) {
      const lit = p !== 'countered';
      glow.visible = lit;
      glow.alpha = p === 'triggered' ? 0.9 : 0.7;
      glow.scale.set(1);
      flames.visible = lit;
      flames.alpha = 1;
      flames.scale.set(1, p === 'triggered' ? G.restFlame : G.armedFlame);
      coals.visible = lit;
      coals.alpha = 1;
      ash.visible = !lit;
      ash.alpha = 1;
      smoke.forEach((s, i) => {
        const [x, y] = G.smoke[i]!;
        s.position.set(x, y);
        s.scale.set(1);
        s.visible = !lit;
        s.alpha = G.smokeAlpha;
      });
      hide(sparks);
    },
    trigger(tl) {
      // Anticipation: the flames duck into the coals while the glow swells...
      tl.to(flames.scale, { y: G.armedFlame * 0.55, duration: 0.16, ease: 'power2.in' }, 0)
        .to(glow, { alpha: 1, duration: 0.16, ease: 'power1.in' }, 0)
        // ...then a flare-up roars out of the cage.
        .to(flames.scale, { x: 1.12, y: G.flareFlame, duration: 0.14, ease: 'power4.out' }, 0.16)
        .to(glow.scale, { x: 1.35, y: 1.6, duration: 0.14, ease: 'power2.out' }, 0.16)
        .to(flames.scale, { x: 1, y: G.restFlame, duration: 0.6, ease: 'elastic.out(1, 0.4)' }, 0.6)
        .to(glow.scale, { x: 1, y: 1, duration: 0.45, ease: 'power2.out' }, 0.6)
        .to(glow, { alpha: 0.9, duration: 0.45, ease: 'power1.out' }, 0.6);
      sparks.forEach((s, i) => {
        const [x, y] = G.sparks[i]!;
        const at = 0.2 + i * 0.03;
        tl.set(s, { visible: true, alpha: 1, x: x * 0.3, y: G.railTop - 6 }, at)
          .to(s, { x, y, duration: 0.55, ease: 'power2.out' }, at)
          .to(s, { alpha: 0, duration: 0.25, ease: 'power1.in' }, at + 0.3);
      });
      return 0.3;
    },
    counter(tl) {
      // A last gasp of flame, then it is smothered: the flames squash into the coals, ash creeps over...
      tl.to(flames.scale, { y: G.armedFlame * 1.15, duration: 0.12, ease: 'power2.out' }, 0)
        .to(flames.scale, { x: 1.15, y: 0.05, duration: 0.22, ease: 'power3.in' }, 0.12)
        .to(flames, { alpha: 0, duration: 0.12, ease: 'none' }, 0.24)
        .to(glow, { alpha: 0, duration: 0.35, ease: 'power1.out' }, 0.12)
        .to(coals, { alpha: 0, duration: 0.4, ease: 'none' }, 0.2)
        .set(ash, { visible: true, alpha: 0 }, 0.2)
        .to(ash, { alpha: 1, duration: 0.4, ease: 'none' }, 0.2);
      // ...and smoke curls up out of the cage.
      smoke.forEach((s, i) => {
        const [x, y] = G.smoke[i]!;
        const at = 0.3 + i * 0.1;
        tl.set(s, { visible: true, alpha: 0, x: x * 0.6, y: G.railTop }, at)
          .to(s, { x, y, alpha: G.smokeAlpha, duration: 0.9, ease: 'power1.out' }, at)
          .fromTo(s.scale, { x: 0.5, y: 0.5 }, { x: 1, y: 1, duration: 0.9, ease: 'power1.out' }, at);
      });
    },
  };
}

// ---------------------------------------------------------------------------
// Swinging axe (ceiling pendulum)
// ---------------------------------------------------------------------------

function axeBody(kit: ArtKit): HazardBody {
  const G = HZ_GEO.axe;
  const root = new Container({ label: 'axe' });
  const swing = new Container({ label: 'swing' });
  swing.y = G.pivotY;
  const arm = part(kit, 'hz.axe.arm');
  const ice = part(kit, 'hz.axe.ice');
  swing.addChild(arm, ice);
  const mount = part(kit, 'hz.axe.mount', 0, G.mountY);
  const anchor = frozenIcicleAnchor();
  const icicles = part(kit, 'hz.axe.icicles', anchor.x, G.pivotY + anchor.y);
  const shards = G.shards.map(() => part(kit, 'hz.axe.shard'));
  root.addChild(swing, mount, icicles, ...shards);

  /** Creak back on the mount (anticipation). Returns the release time. */
  const pullBack = (tl: Timeline): number => {
    tl.to(swing, { rotation: -G.pullBack, duration: 0.42, ease: 'power2.inOut' }, 0).to(swing, {
      rotation: -G.pullBack - 0.04,
      duration: 0.05,
      repeat: 1,
      yoyo: true,
      ease: 'sine.inOut',
    });
    return tl.duration();
  };

  return {
    root,
    targets: [swing, ice, icicles, icicles.scale, ...shards],
    pose(p) {
      const frozen = p === 'countered';
      swing.rotation = frozen ? G.frozenAngle : 0;
      ice.visible = frozen;
      ice.alpha = 1;
      icicles.visible = frozen;
      icicles.alpha = 1;
      icicles.scale.set(1);
      hide(shards);
    },
    trigger(tl) {
      const release = pullBack(tl);
      // Let go: each half-swing eases like a pendulum, decaying to rest.
      const keys = pendulumKeys(-G.pullBack, G.decay, G.swings);
      for (const a of keys) tl.to(swing, { rotation: a, duration: G.halfSwing, ease: 'sine.inOut' });
      // The decal lands as the blade first sweeps through the bottom of its arc.
      return release + G.halfSwing / 2;
    },
    counter(tl) {
      pullBack(tl);
      // Let go; frost seizes it on the up-swing, past the bottom.
      tl.to(swing, { rotation: 0, duration: G.halfSwing * 0.55, ease: 'sine.in' }).to(swing, {
        rotation: G.frozenAngle + 0.06,
        duration: 0.14,
        ease: 'none',
      });
      const seize = tl.duration();
      tl.set(ice, { visible: true, alpha: 0 }, seize - 0.06)
        .to(ice, { alpha: 1, duration: 0.14, ease: 'power2.out' }, seize - 0.06)
        .to(swing, { rotation: G.frozenAngle, duration: 0.12, ease: 'power3.out' }, seize)
        // Crackle as the ice sets.
        .to(swing, { rotation: G.frozenAngle + 0.02, duration: 0.04, repeat: 3, yoyo: true, ease: 'sine.inOut' }, seize + 0.12)
        .set(icicles, { visible: true, alpha: 0 }, seize)
        .to(icicles, { alpha: 1, duration: 0.15, ease: 'none' }, seize)
        .fromTo(icicles.scale, { y: 0.2 }, { y: 1, duration: 0.35, ease: 'power2.out' }, seize);
      shards.forEach((s, i) => {
        const at = seize + 0.15 + i * 0.05;
        const x = icicles.x + G.shards[i]!;
        tl.set(s, { visible: true, alpha: 1, x, y: icicles.y + 4 }, at)
          .to(s, { y: -3, rotation: 1.2 * (i - 1), duration: 0.4, ease: 'power2.in' }, at)
          .to(s, { alpha: 0, duration: 0.18, ease: 'none' }, at + 0.4);
      });
    },
  };
}

// ---------------------------------------------------------------------------
// Frost vent
// ---------------------------------------------------------------------------

function ventBody(kit: ArtKit): HazardBody {
  const G = HZ_GEO.vent;
  const root = new Container({ label: 'vent' });
  const puddle = part(kit, 'hz.vent.puddle');
  const blast = part(kit, 'hz.vent.blast', 0, G.mouthY);
  const pipe = part(kit, 'hz.vent.pipe');
  const floorIce = part(kit, 'hz.vent.floorIce');
  const slump = part(kit, 'hz.vent.slump', 0, G.mouthY);
  const crystals = part(kit, 'hz.vent.crystals', 0, G.mouthY);
  const flakes = G.flakes.map(() => part(kit, 'hz.vent.flake'));
  const drips = G.drips.map(() => part(kit, 'hz.vent.drip'));
  const steam = G.steam.map(() => part(kit, 'hz.smoke'));
  root.addChild(puddle, blast, pipe, floorIce, slump, crystals, ...flakes, ...drips, ...steam);
  const particles = [...flakes, ...drips, ...steam];

  return {
    root,
    targets: [
      pipe,
      blast,
      blast.scale,
      crystals,
      crystals.scale,
      floorIce,
      slump,
      slump.scale,
      puddle,
      puddle.scale,
      ...particles,
      ...steam.map((s) => s.scale),
    ],
    pose(p) {
      const melted = p === 'countered';
      pipe.x = 0;
      for (const s of [crystals, floorIce]) {
        s.visible = !melted;
        s.alpha = 1;
        s.scale.set(1);
      }
      for (const s of [slump, puddle]) {
        s.visible = melted;
        s.alpha = 1;
        s.scale.set(1);
      }
      blast.visible = false;
      blast.alpha = 0;
      blast.scale.set(1);
      hide(particles);
    },
    trigger(tl) {
      // Anticipation: the pipe rattles and the crystals hunch...
      tl.to(pipe, { x: 1.2, duration: 0.04, repeat: 3, yoyo: true, ease: 'sine.inOut' }, 0)
        .to(crystals.scale, { x: 0.92, y: 1.08, duration: 0.16, ease: 'power2.out' }, 0)
        // ...then a cold blast roars up out of the mouth and thins away.
        .set(blast, { visible: true, alpha: 0 }, 0.18)
        .to(blast, { alpha: 1, duration: 0.1, ease: 'none' }, 0.18)
        .fromTo(blast.scale, { x: 0.6, y: 0.1 }, { x: 1, y: 1, duration: 0.22, ease: 'power3.out' }, 0.18)
        .to(crystals.scale, { x: 1, y: 1, duration: 0.5, ease: 'elastic.out(1, 0.4)' }, 0.18)
        .to(blast, { alpha: 0, duration: 0.5, ease: 'power1.in' }, 0.75)
        .to(blast.scale, { x: 1.15, duration: 0.5, ease: 'power1.out' }, 0.75)
        .set(blast, { visible: false }, 1.25);
      flakes.forEach((s, i) => {
        const [x, y] = G.flakes[i]!;
        const at = 0.22 + i * 0.05;
        tl.set(s, { visible: true, alpha: 1, x: x * 0.3, y: G.mouthY - 6 }, at)
          .to(s, { x, y, rotation: 2, duration: 0.7, ease: 'power2.out' }, at)
          .to(s, { alpha: 0, duration: 0.3, ease: 'power1.in' }, at + 0.45);
      });
      return 0.35;
    },
    counter(tl) {
      // The crystals droop and shrink back into the mouth...
      tl.to(crystals.scale, { x: 1.08, y: 0.2, duration: 0.6, ease: 'power2.in' }, 0)
        .to(crystals, { alpha: 0, duration: 0.3, ease: 'none' }, 0.35)
        .to(floorIce, { alpha: 0, duration: 0.4, ease: 'none' }, 0.1)
        // ...the ice slumps over the rim...
        .set(slump, { visible: true, alpha: 0 }, 0.25)
        .to(slump, { alpha: 1, duration: 0.3, ease: 'none' }, 0.25)
        .fromTo(slump.scale, { y: 0.5 }, { y: 1, duration: 0.45, ease: 'power2.out' }, 0.25)
        // ...and a puddle spreads under the pipe.
        .set(puddle, { visible: true, alpha: 0 }, 0.45)
        .to(puddle, { alpha: 1, duration: 0.3, ease: 'none' }, 0.45)
        .fromTo(puddle.scale, { x: 0.2 }, { x: 1, duration: 0.6, ease: 'power2.out' }, 0.45);
      drips.forEach((s, i) => {
        const at = 0.5 + i * 0.12;
        tl.set(s, { visible: true, alpha: 1, x: G.drips[i]!, y: G.mouthY + G.dripTop }, at)
          .to(s, { y: -3, duration: 0.32, ease: 'power2.in' }, at)
          .to(s, { alpha: 0, duration: 0.08, ease: 'none' }, at + 0.32);
      });
      steam.forEach((s, i) => {
        const [x, y] = G.steam[i]!;
        const at = 0.2 + i * 0.15;
        tl.set(s, { visible: true, alpha: 0, x: x * 0.5, y: G.mouthY - 8 }, at)
          .to(s, { x, y, duration: 0.8, ease: 'power1.out' }, at)
          .fromTo(s.scale, { x: 0.5, y: 0.5 }, { x: 1, y: 1, duration: 0.8, ease: 'power1.out' }, at)
          .to(s, { alpha: 0.7, duration: 0.25, ease: 'none' }, at)
          .to(s, { alpha: 0, duration: 0.35, ease: 'power1.in' }, at + 0.45);
      });
    },
  };
}

const BODIES: Record<ElementHazardKind, (kit: ArtKit) => HazardBody> = {
  grate: grateBody,
  axe: axeBody,
  vent: ventBody,
};

/** Persistent decal shown once triggered (the grate reuses the trap scorch). */
export const HAZARD_DECAL: Readonly<Record<ElementHazardKind, string>> = {
  grate: 'decal.scorch',
  axe: 'hz.axe.gouge',
  vent: 'hz.vent.rime',
};

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

/** Ember grate, swinging axe or frost vent. */
export class ElementHazard extends Container implements HazardView {
  readonly kind: ElementHazardKind;
  readonly sealed: SealedCell;
  readonly decal: PartSprite;
  private readonly kit: ArtKit;
  private readonly body: HazardBody;
  private _state: HazardState = 'armed';
  private tl: Timeline | null = null;
  private ghost: HazardBody | null = null;

  constructor(kit: ArtKit, kind: ElementHazardKind) {
    super({ label: `hazard-${kind}` });
    this.kit = kit;
    this.kind = kind;
    this.decal = kit.sprite(HAZARD_DECAL[kind]);
    this.body = BODIES[kind](kit);
    this.sealed = new SealedCell(kit);
    this.sealed.y = TRAP_GEO.cellCy;
    this.addChild(this.decal, this.body.root, this.sealed);
    this.apply('armed');
  }

  get state(): HazardState {
    return this._state;
  }

  /** True while a trigger / counter timeline is running (for tests and P4). */
  get playing(): boolean {
    return this.tl !== null;
  }

  setState(state: HazardState): void {
    this.stop();
    this.apply(state);
  }

  trigger(opts: PlayOptions = {}): Timeline {
    return this.play('triggered', opts);
  }

  counter(opts: PlayOptions = {}): Timeline {
    return this.play('countered', opts);
  }

  reset(): void {
    this.setState('armed');
  }

  /** Kill running motion and snap to the current state's pose, so the view always matches `state`. */
  stop(): void {
    const running = this.tl !== null;
    if (this.tl) {
      this.tl.kill();
      this.tl = null;
    }
    gsap.killTweensOf(this.body.targets);
    gsap.killTweensOf(this.body.root);
    gsap.killTweensOf(this.decal);
    this.clearGhost();
    if (running) this.apply(this._state);
  }

  override destroy(options?: DestroyOptions): void {
    this.stop();
    super.destroy(options);
  }

  private play(end: 'triggered' | 'countered', opts: PlayOptions): Timeline {
    this.setState('armed');
    this._state = end;
    const tl: Timeline = gsap.timeline({ onComplete: () => this.finish(tl) });
    this.tl = tl;
    let decalAt = 0;
    if (opts.reducedMotion) {
      const ghost = BODIES[this.kind](this.kit);
      ghost.pose(end);
      ghost.root.alpha = 0;
      this.addChildAt(ghost.root, this.getChildIndex(this.body.root) + 1);
      this.ghost = ghost;
      tl.to(ghost.root, { alpha: 1, duration: CROSSFADE, ease: 'none' }, 0).to(
        this.body.root,
        { alpha: 0, duration: CROSSFADE, ease: 'none' },
        0,
      );
    } else if (end === 'triggered') {
      decalAt = this.body.trigger(tl);
    } else {
      this.body.counter(tl);
    }
    if (end === 'triggered') {
      tl.set(this.decal, { visible: true, alpha: 0 }, decalAt).to(
        this.decal,
        { alpha: 1, duration: DECAL_FADE, ease: 'power1.out' },
        decalAt,
      );
    }
    return tl;
  }

  private finish(tl: Timeline): void {
    if (this.tl !== tl) return;
    this.tl = null;
    this.clearGhost();
    this.apply(this._state);
  }

  private clearGhost(): void {
    if (!this.ghost) return;
    gsap.killTweensOf(this.ghost.root);
    this.ghost.root.destroy({ children: true });
    this.ghost = null;
  }

  private apply(state: HazardState): void {
    this._state = state;
    const hidden = state === 'sealed';
    this.body.root.visible = !hidden;
    this.body.root.alpha = 1;
    if (!hidden) this.body.pose(state);
    this.sealed.visible = hidden;
    this.decal.visible = state === 'triggered';
    this.decal.alpha = 1;
  }
}

/** Adapter over the existing spike `Trap`, so every hazard has one interface. It cannot be countered. */
export class SpikeHazard extends Container implements HazardView {
  readonly kind = 'spike' as const;
  readonly trap: Trap;

  constructor(kit: ArtKit) {
    super({ label: 'hazard-spike' });
    this.trap = new Trap(kit, 'spike');
    this.addChild(this.trap);
  }

  get state(): HazardState {
    return this.trap.state;
  }

  /** `countered` is not a spike state (rules): ignored. Triggered shows the scorch, as for every hazard. */
  setState(state: HazardState): void {
    if (state === 'countered') return;
    this.trap.setState(state);
    this.trap.showScorch(state === 'triggered');
  }

  trigger(opts: PlayOptions = {}): Timeline {
    this.setState('armed');
    return this.trap.trigger(opts);
  }

  /** The spike cannot be countered: an empty timeline, state untouched. */
  counter(): Timeline {
    return gsap.timeline();
  }

  reset(): void {
    this.trap.reset();
  }

  stop(): void {
    this.trap.stop();
  }

  override destroy(options?: DestroyOptions): void {
    this.stop();
    super.destroy(options);
  }
}

export const createHazard: CreateHazard = (kit: ArtKit, kind: HazardKind): HazardView =>
  kind === 'spike' ? new SpikeHazard(kit) : new ElementHazard(kit, kind);
