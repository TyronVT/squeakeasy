// P3 asset packs A–F (docs/PIVOT.md §4, §2.9): the shared contracts every pack builds against.
//
// Owned by the P3 lead. Packs read this file and never edit it; ask for a change instead.
// Runtime-pure: only type imports from Pixi, GSAP, React and the gallery, so tests can import it.
//
// Element and piece keys come from the rules package (`@squeakeasy/rules/v2`). They are re-exported
// here for convenience and never redefined.
import type { Container } from 'pixi.js';
import type { ArtKit } from '@/art/ArtKit';
import type { DomGalleryEntry, GalleryEntry, SilhouetteUnit } from '@/dev/gallery/types';
import type { Element, ForkEvent, HazardElement, Lane, PieceKind, PlacedKind } from '@squeakeasy/rules/v2';

export type { Element, ForkEvent, HazardElement, Lane, PieceKind, PlacedKind };

/** GSAP timeline type without a runtime import (GSAP declares the global `gsap` namespace). */
export type Timeline = gsap.core.Timeline;

/** Every motion method takes this. Reduced motion (SPEC §9.6): no travel, shake or scale pops; cross-fades instead. */
export interface PlayOptions {
  reducedMotion?: boolean;
}

// ---------------------------------------------------------------------------------------------
// Element palette (shared by packs A–E). SPEC §7.2 keeps trap red, vault gold and cipher teal
// reserved; element art uses these tones (ember reuses trapOrange, iron reuses trapMetal) and
// never `trapRed`, `vaultGold` or `cipher`. `plain` is fur-toned: no element glow.
// ---------------------------------------------------------------------------------------------

export interface ElementTone {
  /** Body colour of the element's material (flame, ice, metal). */
  main: number;
  /** Highlight, glow and spark colour. */
  light: number;
  /** Shadow side and the dark accent. */
  deep: number;
}

export const ELEMENT_TONE: Readonly<Record<Element, ElementTone>> = {
  plain: { main: 0xcbb9a4, light: 0xe9dccb, deep: 0x8f7a66 },
  ember: { main: 0xff9a3c, light: 0xffc46b, deep: 0xc8551f },
  iron: { main: 0x9aa3ad, light: 0xd2d8de, deep: 0x5d6670 },
  frost: { main: 0x8cc8f0, light: 0xdcefff, deep: 0x5a96c8 },
};

/** `#rrggbb` for DOM / SVG (pack E). */
export function elementCss(el: Element, tone: keyof ElementTone = 'main'): string {
  return `#${ELEMENT_TONE[el][tone].toString(16).padStart(6, '0')}`;
}

/** Player-facing element names (voice: SPEC §1.1). */
export const ELEMENT_LABEL: Readonly<Record<Element, string>> = {
  plain: 'Plain',
  ember: 'Ember',
  iron: 'Iron',
  frost: 'Frost',
};

// ---------------------------------------------------------------------------------------------
// Pack A: hazards. Origin = lane floor centre of the cell (same as `Trap`, `TRAP_GEO`), y up negative.
// ---------------------------------------------------------------------------------------------

/** The three new element hazards (rules piece keys). The spike already exists as `Trap(kit, 'spike')`. */
export type ElementHazardKind = Extract<PlacedKind, 'grate' | 'axe' | 'vent'>;
export const ELEMENT_HAZARD_KINDS = ['grate', 'axe', 'vent'] as const satisfies readonly ElementHazardKind[];
/** Every non-guard piece. `createHazard('spike')` wraps the existing spike `Trap`. */
export type HazardKind = 'spike' | ElementHazardKind;
export const HAZARD_KINDS = ['spike', ...ELEMENT_HAZARD_KINDS] as const satisfies readonly HazardKind[];

export const HAZARD_STATES = ['sealed', 'armed', 'triggered', 'countered'] as const;
/** sealed = under fog (nothing leaks), armed = owner's view, triggered = fired + scorch, countered = beaten by the lead mouse's element. */
export type HazardState = (typeof HAZARD_STATES)[number];

/** How each element hazard looks once countered (PIVOT §2.1: Iron beats Ember, Frost beats Iron, Ember beats Frost). */
export type CounterLook = 'doused' | 'frozen' | 'melted';
export const COUNTER_LOOK: Readonly<Record<ElementHazardKind, CounterLook>> = {
  grate: 'doused', // an iron shield smothers the coals
  axe: 'frozen', // frost freezes the axe mid-swing
  vent: 'melted', // ember melts the vent's ice
};

/** What pack A's `createHazard(kit, kind)` returns. Built from baked parts; animate sprites, never redraw. */
export interface HazardView extends Container {
  readonly kind: HazardKind;
  readonly state: HazardState;
  /** Instant state change; kills any running motion. */
  setState(state: HazardState): void;
  /** armed -> triggered (re-arms first). Ends in `triggered` with its scorch/decal shown. */
  trigger(opts?: PlayOptions): Timeline;
  /**
   * armed -> countered (re-arms first). Ends in `countered` (COUNTER_LOOK). The spike cannot be
   * countered (rules): its `counter()` returns an empty timeline and leaves the state alone.
   */
  counter(opts?: PlayOptions): Timeline;
  /** Back to armed, decals cleared. */
  reset(): void;
  /** Kill running tweens (gallery `destroy`). */
  stop(): void;
}

export type CreateHazard = (kit: ArtKit, kind: HazardKind) => HazardView;

// ---------------------------------------------------------------------------------------------
// Pack B: guard mice. Origin at the feet (like `Mouse`), ~UNIT tall at scale 1, facing +x.
// A guard patrols its lane and the next one (PIVOT §2.2); placing it between lanes is P4's job.
// ---------------------------------------------------------------------------------------------

export type GuardKind = Extract<PlacedKind, 'guardEmber' | 'guardIron' | 'guardFrost'>;
export const GUARD_KINDS = ['guardEmber', 'guardIron', 'guardFrost'] as const satisfies readonly GuardKind[];
export const GUARD_ELEMENT: Readonly<Record<GuardKind, HazardElement>> = {
  guardEmber: 'ember',
  guardIron: 'iron',
  guardFrost: 'frost',
};

export const GUARD_STATES = ['idle', 'alert', 'strike', 'beaten'] as const;
export type GuardState = (typeof GUARD_STATES)[number];

/** What pack B's `createGuard(kit, kind)` returns. */
export interface GuardView extends Container {
  readonly kind: GuardKind;
  readonly element: HazardElement;
  readonly state: GuardState;
  /** 1 = facing +x. Mirrors the rig only (emotes stay readable). */
  facing: 1 | -1;
  setState(state: GuardState): void;
  /** idle -> alert ("!" + weapon up). */
  alert(opts?: PlayOptions): Timeline;
  /** alert -> strike at the crew in direction `dir`, then holds the strike pose. */
  strike(dir: 1 | -1, opts?: PlayOptions): Timeline;
  /** -> beaten (countered: knocked down, dizzy, element fizzles out). */
  beaten(opts?: PlayOptions): Timeline;
  /** Back to idle. */
  reset(): void;
  stop(): void;
}

export type CreateGuard = (kit: ArtKit, kind: GuardKind) => GuardView;

// ---------------------------------------------------------------------------------------------
// Pack C: crew gear (equips an existing `Mouse`) and the scout mouse.
// ---------------------------------------------------------------------------------------------

/** Weapon per element (PIVOT §4). `plain` carries no weapon, only a plain cap. */
export type CrewWeapon = 'torch' | 'iceSpear' | 'ironShield' | 'none';
export const CREW_WEAPON: Readonly<Record<Element, CrewWeapon>> = {
  plain: 'none',
  ember: 'torch',
  frost: 'iceSpear',
  iron: 'ironShield',
};

export const CREW_GEAR_STATES = ['idle', 'use', 'hurt'] as const;
export type CrewGearState = (typeof CREW_GEAR_STATES)[number];

/**
 * What pack C's `equipCrew(mouse, element)` returns. It swaps the mouse's headpiece for the element
 * headpiece and adds the weapon; `use()` is the counter move (torch thrust, spear jab, shield raise).
 */
export interface CrewGear {
  readonly element: Element;
  readonly state: CrewGearState;
  setState(state: CrewGearState): void;
  use(opts?: PlayOptions): Timeline;
  /** Gear reaction to a hit (weapon knocked askew); call alongside `Mouse.hurt(dir)`. */
  hurt(dir: 1 | -1, opts?: PlayOptions): Timeline;
  stop(): void;
  /** Remove the gear sprites from the mouse (the mouse itself is not destroyed). */
  destroy(): void;
}

/** One fork's scout answer. A piece on the lane, or a guard on either of its lanes, blocks it (PIVOT §2.9). */
export type ScoutMark = 'blocked' | 'clear';
/** The 3-bit scout answer as marks, fork order (bit i = fork from + i). */
export type ScoutResult = readonly [ScoutMark, ScoutMark, ScoutMark];
/** Forks a scout walks: F1–F3 (`from` 0) or F4–F6 (`from` 3). */
export const SCOUT_SPAN = 3;
export type ScoutHalf = 0 | 3;

export function scoutResultFromMask(mask: number): ScoutResult {
  const at = (i: number): ScoutMark => ((mask >> i) & 1 ? 'blocked' : 'clear');
  return [at(0), at(1), at(2)];
}

export interface ScoutRunOptions extends PlayOptions {
  /** x of each of the three forks in the scout's parent space; the scout starts left of the first. */
  forkXs: readonly [number, number, number];
  /** Floor y the scout runs along. */
  y: number;
  /** The asker's own decrypted answer. Blocked forks get a recoil and a detour hop. */
  result: ScoutResult;
  /** Called as the scout reaches fork i (0..2): P4 / the gallery pops pack D's marker there. */
  onFork?(i: number, mark: ScoutMark): void;
}

/** What pack C's `new ScoutMouse(kit)` is. Smaller and quicker than a crew mouse. Timeline labels `fork0..fork2`. */
export interface ScoutView extends Container {
  run(opts: ScoutRunOptions): Timeline;
  reset(): void;
  stop(): void;
}

// ---------------------------------------------------------------------------------------------
// Pack D: one-shot FX. Origin = the effect's centre on the floor (bursts, puff) or its pin point (marker, stamp).
// ---------------------------------------------------------------------------------------------

export const FX_ONE_SHOTS = ['burstEmber', 'burstFrost', 'burstIron', 'sniffPuff', 'scoutMarker', 'revengeStamp'] as const;
export type FxOneShot = (typeof FX_ONE_SHOTS)[number];

export const BURST_FOR: Readonly<Record<HazardElement, FxOneShot>> = {
  ember: 'burstEmber',
  frost: 'burstFrost',
  iron: 'burstIron',
};

/** A sniff answer as the asker sees it. */
export type SniffResult = 'yes' | 'no';

/** Base of every pack D effect. Hidden until played; `reset()` hides it again. */
export interface FxView extends Container {
  readonly fx: FxOneShot;
  reset(): void;
  stop(): void;
}

export interface ElementBurstView extends FxView {
  readonly element: HazardElement;
  play(opts?: PlayOptions): Timeline;
}

/** Sniff puff: a nose-twitch puff that resolves into the yes / no answer (never cycles between them, SPEC §9.4). */
export interface SniffPuffView extends FxView {
  play(result: SniffResult, opts?: PlayOptions): Timeline;
}

/** Per-fork scout marker: a little flag or chalk mark, blocked vs clear readable by shape, not colour alone. */
export interface ScoutMarkerView extends FxView {
  readonly mark: ScoutMark | null;
  play(mark: ScoutMark, opts?: PlayOptions): Timeline;
}

/** Revenge stamp: an ink stamp thumped onto a defense report / target card. */
export interface RevengeStampView extends FxView {
  play(opts?: PlayOptions): Timeline;
}

// ---------------------------------------------------------------------------------------------
// Pack E: DOM UI kit (React + inline SVG + CSS modules). In-world objects: paper tags, wood, tins, labels.
// No parallelogram or skewed plates, no hatch fills.
// ---------------------------------------------------------------------------------------------

export const UI_STATES = ['default', 'selected', 'locked'] as const;
/** locked = not unlocked by upgrades yet: still readable, not focusable as a choice, says why on hover/focus. */
export type UiState = (typeof UI_STATES)[number];

export interface ElementIconProps {
  element: Element;
  /** px, default 24. */
  size?: number;
  /** Accessible name; omit for decorative (aria-hidden). */
  title?: string;
}

export interface PieceChipProps {
  kind: PlacedKind;
  /** Manifest count ("×2"); omit for a palette chip. */
  count?: number;
  state?: UiState;
  /** Shows the rig-point cost pips. */
  showCost?: boolean;
  onSelect?(kind: PlacedKind): void;
}

export interface BudgetPipsProps {
  used: number;
  total: number;
  /** Pips a hovered / dragged piece would add (preview, drawn hollow). */
  pending?: number;
}

export interface WhiskerCounterProps {
  have: number;
  max: number;
  /** Whiskers the chosen question would spend (1 scout, 2 vault). */
  spend?: number;
}

export interface CrewSlotCardProps {
  /** 0..2: mouse 1 leads F1 and F4, mouse 2 F2 and F5, mouse 3 F3 and F6 (PIVOT §2.4). */
  index: 0 | 1 | 2;
  element: Element | null;
  state?: UiState;
  onSelect?(index: 0 | 1 | 2): void;
}

export interface ScoutPickerChipProps {
  lane: Lane;
  from: ScoutHalf;
  state?: UiState;
  onSelect?(lane: Lane, from: ScoutHalf): void;
}

// ---------------------------------------------------------------------------------------------
// Pack F: audio. Pack F adds these names to `SFX_NAMES` / `SFX_BRIEF` in `audio/names.ts`, a
// recipe each to `scripts/sfx/generate.mjs`, and the generated files + credits to `public/sfx`.
// ---------------------------------------------------------------------------------------------

export const SFX_V2_NAMES = ['sizzle', 'freeze', 'clang', 'guardSqueak', 'sniff', 'scoutPatter', 'revengeSting'] as const;
export type SfxV2Name = (typeof SFX_V2_NAMES)[number];

/** Which sound each moment wants (P4 wires them; packs A–E never import `audio/`). */
export const SFX_CUE = {
  counterEmber: 'sizzle', // ember melts frost
  counterFrost: 'freeze', // frost freezes iron
  counterIron: 'clang', // iron shrugs off ember
  guardAlert: 'guardSqueak',
  sniffPuff: 'sniff',
  scoutRun: 'scoutPatter',
  revengeStamp: 'revengeSting',
} as const satisfies Record<string, SfxV2Name>;

// ---------------------------------------------------------------------------------------------
// Gallery: each pack exports one `GalleryPack` from its pre-created module (see `art/v2/gallery.ts`).
// ---------------------------------------------------------------------------------------------

export type PackId = 'A' | 'B' | 'C' | 'D' | 'E' | 'F';

export interface GalleryPack {
  id: PackId;
  /** Pixi entries: one per item and state, plus a "live" entry with play buttons per item. */
  entries: readonly GalleryEntry[];
  /** Characters for the 32 px silhouette check (guards, crew mice, scout). */
  silhouetteUnits: readonly SilhouetteUnit[];
  /** DOM entries (UI kit, audio). Rendered in their own sections below the Pixi ones. */
  domEntries: readonly DomGalleryEntry[];
}

export type { DomGalleryEntry, GalleryEntry, SilhouetteUnit };
