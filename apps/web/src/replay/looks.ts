// What each walked fork plays and shows in a v2 replay (PIVOT §3.2–3.3, P4 "replay v2").
// Pure: no Pixi, no GSAP. Everything here comes from the rules' derive helpers on the decrypted
// outcome (`eventAt`, `damageAt`, `hitSource`) plus the crew's lead order (`leadAt`), so the replay
// never recomputes a raid.
//
// Raider privacy (SPEC §4, PIVOT §3.2): for the raider, a look is a function of (route, crew, outcome)
// only. The art it asks for is the least the outcome implies:
// - countered → a hazard of the element the lead beats (`BEATS[lead]`);
// - weak hit → a hazard (or, when `hitSource` says so, a guard) of the element that beats the lead;
// - plain hit → the generic trap (cosmetic v1 art, the same for every piece kind);
// - guard hit → a guard on the walked lane only: of the lead's element when the matchup implies it
//   (a normal hit on an Ember lead can only be an Ember guard), else a shadowed guard.
// Never a kind, lane or fork beyond that. The defender sees their own layout instead.
import {
  BEATS,
  damageAt,
  elementOf,
  eventAt,
  FORKS,
  hitSource,
  isGuard,
  leadAt,
  type Crew,
  type Element,
  type ForkEvent,
  type HazardElement,
  type Lane,
  type Layout,
  type RaidOutcome,
  type Route,
} from '@squeakeasy/rules/v2';
import type { SfxName } from '@/audio/names';

/** How a `resolve` beat plays. `hit` and `clear` are the v1 beats, unchanged. */
export type ResolveStyle = 'clear' | 'counter' | 'hit' | 'weak' | 'guard';

export type HazardPiece = 'spike' | 'grate' | 'axe' | 'vent';
export type GuardPiece = 'guardEmber' | 'guardIron' | 'guardFrost';

/**
 * What the raider's stage draws in a walked cell:
 * - `trap`: the generic v1 trap (its cosmetic type comes from `ReplayInput.trapTypes`);
 * - `hazard`: an element hazard;
 * - `guard`: a guard mouse on the walked lane; `kind: null` is a shadowed guard whose element is unknown.
 */
export type CellShow = { as: 'trap' } | { as: 'hazard'; kind: HazardPiece } | { as: 'guard'; kind: GuardPiece | null };

export interface ForkLook {
  col: number;
  /** The lane the crew walked at this fork. */
  lane: Lane;
  event: ForkEvent;
  style: ResolveStyle;
  /** Double damage (the hazard beat the lead). Set with style `weak`, or `guard` for a weak guard hit. */
  weak: boolean;
  /** Crew mouse leading this fork (0..2) and its element. */
  leadIndex: 0 | 1 | 2;
  lead: Element;
  /** HP lost here. */
  damage: number;
  /** Element burst on the cell: the lead's element on a counter, the hazard's on a weak hit. */
  burst: HazardElement | null;
  /** Raider only: what to draw in the walked cell (null: nothing, a safe mark). Defender: null (their layout is drawn). */
  show: CellShow | null;
}

export const HAZARD_OF: Readonly<Record<HazardElement, HazardPiece>> = { ember: 'grate', iron: 'axe', frost: 'vent' };
export const GUARD_OF: Readonly<Record<HazardElement, GuardPiece>> = { ember: 'guardEmber', iron: 'guardIron', frost: 'guardFrost' };

/** The counter / burst sound per element (art/v2 SFX_CUE: ember sizzles, frost freezes, iron clangs). */
export const BURST_SOUND: Readonly<Record<HazardElement, SfxName>> = { ember: 'sizzle', frost: 'freeze', iron: 'clang' };

const isHazardElement = (e: Element | null): e is HazardElement => e === 'ember' || e === 'iron' || e === 'frost';

/** The element that beats `el` (the one whose `BEATS` entry is `el`). */
export function beatenBy(el: HazardElement): HazardElement {
  return (Object.keys(BEATS) as HazardElement[]).find((k) => BEATS[k] === el)!;
}

/** Lead index for fork j (mouse 1 leads F1 and F4, ...). */
export function leadIndexAt(j: number): 0 | 1 | 2 {
  return (j % 3) as 0 | 1 | 2;
}

/** The raider's look at fork j, from (route, crew, outcome) alone. Null for unreached forks. */
export function raiderLook(route: Route, crew: Crew, outcome: RaidOutcome, j: number): ForkLook | null {
  const event = eventAt(outcome, j);
  const lane = route[j];
  if (event === null || lane === undefined) return null;
  const lead = leadAt(crew, j);
  const base = { col: j, lane, event, leadIndex: leadIndexAt(j), lead, damage: damageAt(outcome, j) };
  switch (event) {
    case 'clear':
      return { ...base, style: 'clear', weak: false, burst: null, show: null };
    case 'countered': {
      // Rules: only an element lead counters. Its burst, and the hazard it beats.
      if (!isHazardElement(lead)) return { ...base, style: 'counter', weak: false, burst: null, show: null };
      return { ...base, style: 'counter', weak: false, burst: lead, show: { as: 'hazard', kind: HAZARD_OF[BEATS[lead]] } };
    }
    case 'weak': {
      if (!isHazardElement(lead)) return { ...base, style: 'weak', weak: true, burst: null, show: { as: 'trap' } };
      const by = beatenBy(lead);
      if (hitSource(outcome, j) === 'guard') {
        return { ...base, style: 'guard', weak: true, burst: by, show: { as: 'guard', kind: GUARD_OF[by] } };
      }
      return { ...base, style: 'weak', weak: true, burst: by, show: { as: 'hazard', kind: HAZARD_OF[by] } };
    }
    case 'hit': {
      if (hitSource(outcome, j) === 'guard') {
        // A guard is never plain: a normal hit on an element lead means a guard of that same element.
        const kind = isHazardElement(lead) ? GUARD_OF[lead] : null;
        return { ...base, style: 'guard', weak: false, burst: null, show: { as: 'guard', kind } };
      }
      return { ...base, style: 'hit', weak: false, burst: null, show: { as: 'trap' } };
    }
  }
}

/** The defender's look at fork j: the same events, played by their own piece at that fork. */
export function defenderLook(route: Route, crew: Crew, outcome: RaidOutcome, layout: Layout, j: number): ForkLook | null {
  const event = eventAt(outcome, j);
  const lane = route[j];
  if (event === null || lane === undefined) return null;
  const lead = leadAt(crew, j);
  const piece = layout.forks[j];
  const kind = piece?.kind ?? 'empty';
  const guard = isGuard(kind);
  const el = elementOf(kind);
  const base = { col: j, lane, event, leadIndex: leadIndexAt(j), lead, damage: damageAt(outcome, j), show: null };
  switch (event) {
    case 'clear':
      return { ...base, style: 'clear', weak: false, burst: null };
    case 'countered':
      return { ...base, style: 'counter', weak: false, burst: isHazardElement(lead) ? lead : null };
    case 'weak':
      return { ...base, style: guard ? 'guard' : 'weak', weak: true, burst: isHazardElement(el) ? el : null };
    case 'hit':
      return { ...base, style: guard ? 'guard' : 'hit', weak: false, burst: null };
  }
}

/** Looks for every reached fork, in order (stops where the crew fell). */
export function forkLooks(input: {
  perspective: 'raider' | 'defender';
  route: Route;
  crew: Crew;
  outcome: RaidOutcome;
  layout?: Layout;
}): ForkLook[] {
  const defender = input.perspective === 'defender' && input.layout !== undefined;
  const looks: ForkLook[] = [];
  for (let j = 0; j < FORKS; j++) {
    const look = defender
      ? defenderLook(input.route, input.crew, input.outcome, input.layout!, j)
      : raiderLook(input.route, input.crew, input.outcome, j);
    if (!look) break;
    looks.push(look);
  }
  return looks;
}

/** A resolve that hurts the crew (hit, weak hit or guard fight). */
export function hurts(style: ResolveStyle): boolean {
  return style === 'hit' || style === 'weak' || style === 'guard';
}
