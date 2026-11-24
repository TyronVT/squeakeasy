// Contract between the replay compiler and the scene (SPEC §9.2, §9.3).
// The compiler only talks to the scene through this interface, so it can be unit-tested
// with a recording fake, and the scene can change without touching beat logic.
import type { HazardElement, Lane } from '@squeakeasy/rules/v2';
import type { Squad } from '@/art/Squad';
import type { ReplayInput, ReplayTrapType } from './types';

export interface StagePoint {
  x: number;
  y: number;
}

export interface ReplayStage {
  /** The squad, already added to the scene's `actors` layer (scaled for the cell size). */
  readonly squad: Squad;

  /**
   * Build the board for this replay, before the timeline is compiled:
   * - raider: every cell sealed (fog + glyphs + padlock), nothing behind the fog yet; only walked
   *   cells get (hidden) art, and only what (route, crew, outcome) imply (see `replay/looks.ts`);
   * - defender: no fog; their own pieces (`layout.forks[j]`) armed, guards between their two lanes,
   *   and a closed door on every gate chamber (the real vault is behind `layout.vault`);
   * - the crew equipped by element (members 0..2), the attacker's crew for the defender;
   * - squad placed at `start()`, restored, facing into the burrow.
   * Every object a beat will need is created here (hidden), so the timeline only tweens
   * existing objects and stays seekable.
   */
  setup(input: ReplayInput): void;

  /** Where the squad waits before the raid (by the surface hole). */
  start(): StagePoint;
  /** Standing point in the junction in front of column `col` (0..6), aligned with `lane`. */
  junction(col: number, lane: Lane): StagePoint;
  /** Standing point on the floor of cell (col, lane). */
  floor(col: number, lane: Lane): StagePoint;

  // Each method below returns a finite timeline the compiler places at a beat.
  // Durations are suggestions; the compiler fits them into the beat length.

  /** Fog on the chosen cell thins to 50% and the padlock wobbles (raider only; no-op timeline for defender). */
  commitCell(col: number, lane: Lane): gsap.core.Timeline;
  /**
   * Open a walked cell on landing (≤ 0.35 s): padlock pops, fog clears, and the content appears:
   * - forks: `'trap'` shows the cell's piece (a generic trap of `trapType`, an element hazard or a
   *   guard, whatever setup() built there), `'safe'` a safe check;
   * - gate (col 6): always `'door'`, a closed vault door. Every gate chamber has the same door,
   *   so showing it reveals nothing; `vaultOpen` / `emptyChamber` then show the real outcome
   *   after the drum roll (honest suspense, SPEC §9.4).
   * Only ever called for cells the plan revealed.
   */
  revealCell(col: number, lane: Lane, kind: 'trap' | 'safe' | 'door', trapType: ReplayTrapType): gsap.core.Timeline;
  /** The trap or hazard at this fork fires (it is visible by now: revealed or the defender's own). */
  triggerTrap(col: number, lane: Lane): gsap.core.Timeline;
  // ---- v2 beats (P4): counter, weak hit, guard fight. The crew is squad members 0..2, lead order
  // (mouse i leads forks i and i + 3); member 3 is the hauler with the sack.

  /** The lead's counter move: crew mouse `index`'s gear `use()` (~0.62 s). */
  crewUse(index: 0 | 1 | 2): gsap.core.Timeline;
  /**
   * Crew mouse `index` takes a hit from direction `dir` (hurt, gear knocked askew, the rest
   * flinch): exactly one hurt flash. `weak`: double damage, the lead also sees stars.
   */
  crewHurt(index: 0 | 1 | 2, dir: 1 | -1, weak: boolean): gsap.core.Timeline;
  /** The piece at this fork is countered: a hazard's `counter()` or a guard's `beaten()`. */
  counterPiece(col: number, lane: Lane): gsap.core.Timeline;
  /** The guard at this fork spots the crew (alert) and strikes toward `dir`. */
  guardFight(col: number, lane: Lane, dir: 1 | -1): gsap.core.Timeline;
  /** Seconds into the last `guardFight` timeline when the strike lands. Read right after building it. */
  guardImpactAt(): number;
  /** An element burst on the floor of the walked cell (built in `setup()`, hidden until now). */
  elementBurst(col: number, lane: Lane, element: HazardElement): gsap.core.Timeline;

  /** Coin sparkles and a `+amount` pop over the cell. */
  safeLoot(col: number, lane: Lane, amount: number): gsap.core.Timeline;
  /** Gate lock rattles 3× with growing amplitude (vault door at `lane` must be visible). */
  vaultRattle(lane: Lane): gsap.core.Timeline;
  /** Vault at `lane` opens with a coin burst and a `+amount` pop. */
  vaultOpen(lane: Lane, amount: number): gsap.core.Timeline;
  /**
   * Seconds into the last `vaultOpen` / `emptyChamber` timeline when the door swings open (the
   * moment for hit-stop, shake and the fanfare or sad sting). Read right after building it.
   */
  doorSwingAt(): number;
  /** The door at `lane` opens onto an empty chamber: dust settles. */
  emptyChamber(lane: Lane): gsap.core.Timeline;
  /** Camera push-in of `amount` (0.12 = 12%) toward the gate column, 0.4 s power2.out. */
  cameraPush(amount: number): gsap.core.Timeline;
  /** Camera back to fit. */
  cameraReset(): gsap.core.Timeline;

  /**
   * Trauma shake (SPEC §9.5): `trauma` 0..1, `dir` −1/0/+1 biases it toward the hit direction.
   * Seek-safe; an empty timeline in reduced motion (§9.6: no shake).
   */
  shake(trauma: number, dir: number): gsap.core.Timeline;
  /** Footprint decals appear along the crew's walk into (col, lane) and stay for the replay. */
  footprints(col: number, lane: Lane): gsap.core.Timeline;
  /** Hit-stop: freeze (or unfreeze) ambient tickers: idle loops, boil, fog drift, runtime particles. */
  setFrozen(on: boolean): void;

  /**
   * Remove everything this stage added to the scene (squad, sealed cells, traps, vaults, badges),
   * reset the camera and set the scene back to its previous mode. The page creates a new stage
   * per scenario, so this must leave the scene as it found it.
   */
  destroy(): void;
}
