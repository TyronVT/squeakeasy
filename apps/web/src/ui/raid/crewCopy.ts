// Pure crew-step helpers for /raid (PIVOT §2.1, §2.4). No React, no Pixi.
//
// Everything here only restates the public tables (BEATS, PIECES, the target's manifest, the
// player's unlocks). Nothing predicts an outcome: where the pieces sit stays sealed, so the page
// can say "iron counters ember grates" but never "your crew will counter F2".
import {
  BEATS,
  ELEMENTS,
  HAZARD_ELEMENTS,
  PIECES,
  PLACED_KINDS,
  WEAK_MULTIPLIER,
  type Crew,
  type Element,
  type HazardElement,
  type Manifest,
  type PlacedKind,
} from '@squeakeasy/rules/v2';
import { ELEMENT_LABEL } from '@/art/v2/contracts';
import { elementLockReason } from '@/ui/v2/logic';

export type CrewIndex = 0 | 1 | 2;
export const CREW_INDEXES: readonly CrewIndex[] = [0, 1, 2];

/** The crew with mouse `index` swapped to `element` (a new tuple; the input is never changed). */
export function withSlot(crew: Crew, index: CrewIndex, element: Element): Crew {
  const next = [...crew] as [Element, Element, Element];
  next[index] = element;
  return next;
}

/** Any mouse whose element is not unlocked goes back to plain (plain is always allowed). */
export function fitCrew(crew: Crew, allowed: readonly Element[]): Crew {
  const ok = (e: Element) => e === 'plain' || allowed.includes(e);
  return [ok(crew[0]) ? crew[0] : 'plain', ok(crew[1]) ? crew[1] : 'plain', ok(crew[2]) ? crew[2] : 'plain'];
}

export interface ElementChoice {
  element: Element;
  locked: boolean;
  /** Why it is locked ("Not yet: …"), or null. */
  reason: string | null;
}

/** One choice per element, rules order (plain, ember, iron, frost); locked ones say why. */
export function elementChoices(allowed: readonly Element[]): ElementChoice[] {
  return ELEMENTS.map((element) => {
    const locked = element !== 'plain' && !allowed.includes(element);
    return { element, locked, reason: locked ? elementLockReason(element) : null };
  });
}

/** The element that counters a hazard element (BEATS[counter] === hazard). */
export function counterOf(hazard: HazardElement): HazardElement {
  const c = HAZARD_ELEMENTS.find((e) => BEATS[e] === hazard);
  if (!c) throw new Error(`nothing counters ${hazard}`);
  return c;
}

/** What a crew element does, in a few words: "counters Frost", "steady: never weak". */
export function elementHint(element: Element): string {
  if (element === 'plain') return 'steady: never weak';
  return `counters ${ELEMENT_LABEL[BEATS[element]]}`;
}

/** "Ember grates", "Spikes". */
export function piecePlural(kind: PlacedKind): string {
  return `${PIECES[kind].name}s`;
}

/** "a", "a and b", "a, b and c". */
export function joinAnd(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

export interface MatchupNote {
  /** counter: a crew element beats these pieces. weak: these pieces hit that element harder. steady: plain pieces. */
  kind: 'counter' | 'weak' | 'steady';
  /** The crew element the note is about (plain for `steady`). */
  element: Element;
  /** The manifest's pieces it covers, rules order. */
  pieces: PlacedKind[];
  text: string;
}

const HARDER = WEAK_MULTIPLIER === 2 ? 'twice as hard' : `${WEAK_MULTIPLIER}× as hard`;

/**
 * Matchup notes for the pieces a manifest holds, from BEATS and PIECES only ("Iron counters Ember
 * grates", "Ember grates hit Frost mice twice as hard"). Kinds the manifest does not hold are left out.
 */
export function matchupNotes(manifest: Manifest): MatchupNote[] {
  const held = PLACED_KINDS.filter((k) => (manifest[k] ?? 0) > 0);
  const notes: MatchupNote[] = [];
  for (const hazard of HAZARD_ELEMENTS) {
    const pieces = held.filter((k) => PIECES[k].element === hazard);
    if (pieces.length === 0) continue;
    const names = joinAnd(pieces.map(piecePlural));
    const counter = counterOf(hazard);
    const victim = BEATS[hazard];
    notes.push({ kind: 'counter', element: counter, pieces, text: `${ELEMENT_LABEL[counter]} counters ${names}` });
    notes.push({ kind: 'weak', element: victim, pieces, text: `${names} hit ${ELEMENT_LABEL[victim]} mice ${HARDER}` });
  }
  const plain = held.filter((k) => PIECES[k].element === 'plain');
  if (plain.length > 0) {
    notes.push({ kind: 'steady', element: 'plain', pieces: plain, text: `${joinAnd(plain.map(piecePlural))} hit every mouse the same` });
  }
  return notes;
}

/** "Ember, Plain and Plain": the crew in lead order. */
export function crewSpoken(crew: Crew): string {
  return joinAnd(crew.map((e) => ELEMENT_LABEL[e]));
}
