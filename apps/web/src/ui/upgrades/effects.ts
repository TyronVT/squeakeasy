// What each upgrade track does, in plain words (SPEC §1.1, PIVOT §2.7). v2 tracks unlock options and
// never raise damage or HP: `kinds` brings pieces, `crew` brings crew elements, `budget` adds rig
// points, `nose` adds whiskers. Every number comes from the rules package; nothing here is a rule.
import { BASE_DECK, PRODUCTION_PER_HOUR, STORE_CAP } from '@squeakeasy/rules';
import {
  BEATS,
  budgetFor,
  CREW_UNLOCKS,
  KIND_UNLOCKS,
  PIECES,
  PIECE_COST,
  unlockedElements,
  unlockedKinds,
  whiskerCap,
  type Element,
  type HazardElement,
  type PlacedKind,
  type UpgradeKey,
} from '@squeakeasy/rules/v2';

const n = (v: number | undefined) => (v ?? 0).toLocaleString('en-US');
const plural = (count: number, one: string, many = `${one}s`) => `${n(count)} ${count === 1 ? one : many}`;
const signed = (count: number, one: string, many?: string) => `+${plural(count, one, many)}`;
const lower = (s: string) => s.toLowerCase();
const cap1 = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

/** "a", "a and b", "a, b and c". */
function joinAnd(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

const isGuard = (k: PlacedKind) => PIECES[k].guard;
const allGuards = (kinds: readonly PlacedKind[]) => kinds.length > 1 && kinds.every(isGuard);

/** "the swinging axe", "guard mice", "the spike and the ember grate". */
function piecesPhrase(kinds: readonly PlacedKind[]): string {
  if (allGuards(kinds)) return 'guard mice';
  return joinAnd(kinds.map((k) => `the ${lower(PIECES[k].name)}`));
}

/** "Iron", "Frost" (the rules use lower-case element ids). */
const elementWord = (e: Element) => cap1(e);

/** Pieces the next `kinds` level brings (none past the track's end). */
export function nextKinds(l: number): readonly PlacedKind[] {
  return KIND_UNLOCKS[l + 1] ?? [];
}

/** Crew elements the next `crew` level brings (none past the track's end). */
export function nextElements(l: number): readonly Element[] {
  return CREW_UNLOCKS[l + 1] ?? [];
}

export const UPGRADE_BLURB: Record<UpgradeKey, string> = {
  cap: 'Your pantry holds more gold before it spills over.',
  prod: 'Your burrow digs up more gold every hour.',
  slot: 'One more layout takes turns defending, so a raider’s notes go stale faster.',
  kinds: 'New pieces for your forks: an axe, a frost vent, then guard mice.',
  crew: 'New elements for your raiding crew, to counter what a burrow shows.',
  budget: 'More rig points, so each layout holds more pieces.',
  nose: 'More whiskers in the tin, so you can sniff out more burrows before you run dry.',
};

/** The next level of a track in plain words: a short headline and one line of detail. */
export interface UpgradeStep {
  /** "Unlocks the swinging axe", "+1 rig point", "+1 whisker". */
  headline: string;
  /** "Iron piece, 2 rig points. It joins your rig kit." */
  detail: string;
}

/** What buying level index `l + 1` of `key` gives (`l` is the current level index, 0 = level 1). */
export function upgradeStep(key: UpgradeKey, l: number): UpgradeStep {
  switch (key) {
    case 'cap': {
      const a = STORE_CAP[l] ?? 0;
      const b = STORE_CAP[l + 1] ?? a;
      return { headline: `+${n(b - a)} gold of pantry room`, detail: `${n(a)} → ${n(b)} gold in the pantry.` };
    }
    case 'prod': {
      const a = PRODUCTION_PER_HOUR[l] ?? 0;
      const b = PRODUCTION_PER_HOUR[l + 1] ?? a;
      return { headline: `+${n(b - a)} gold an hour`, detail: `${n(a)} → ${n(b)} gold an hour from your mine.` };
    }
    case 'slot':
      return {
        headline: '+1 layout in the rotation',
        detail: `${BASE_DECK + l} → ${BASE_DECK + l + 1} layouts take turns defending.`,
      };
    case 'kinds': {
      const kinds = nextKinds(l);
      if (kinds.length === 0) return { headline: 'Nothing new', detail: 'Every piece is already yours.' };
      const costs = [...new Set(kinds.map((k) => PIECE_COST[k]))];
      const detail = allGuards(kinds)
        ? `${cap1(joinAnd(kinds.map((k) => lower(elementWord(PIECES[k].element)))))} guards, ${plural(costs[0]!, 'rig point')} each. A guard covers two lanes.`
        : kinds.length === 1
          ? `${elementWord(PIECES[kinds[0]!].element)} piece, ${plural(PIECE_COST[kinds[0]!], 'rig point')}. It joins your rig kit.`
          : `New pieces for your rig kit.`;
      return { headline: `Unlocks ${piecesPhrase(kinds)}`, detail };
    }
    case 'crew': {
      const els = nextElements(l);
      if (els.length === 0) return { headline: 'Nothing new', detail: 'Every crew element is already yours.' };
      const counters = els
        .filter((e): e is HazardElement => e !== 'plain')
        .map((e) => `${elementWord(e)} mice counter ${lower(elementWord(BEATS[e]))} pieces.`);
      return {
        headline: `Unlocks ${joinAnd(els.map((e) => lower(elementWord(e))))} mice`,
        detail: `${counters.join(' ')} Pick them for your crew before a raid.`.trim(),
      };
    }
    case 'budget': {
      const a = budgetFor(l);
      const b = budgetFor(l + 1);
      return { headline: signed(b - a, 'rig point'), detail: `${a} → ${b} rig points for every layout.` };
    }
    case 'nose': {
      const a = whiskerCap(l);
      const b = whiskerCap(l + 1);
      return { headline: signed(b - a, 'whisker'), detail: `${a} → ${b} whiskers to sniff with.` };
    }
  }
}

/** The next level's headline (kept for callers that want one line). */
export function upgradeEffect(key: UpgradeKey, l: number): string {
  return upgradeStep(key, l).headline;
}

/** What the track gives right now, at level index `l`. */
export function upgradeNow(key: UpgradeKey, l: number): string {
  switch (key) {
    case 'cap':
      return `${n(STORE_CAP[l])} gold in the pantry`;
    case 'prod':
      return `${n(PRODUCTION_PER_HOUR[l])} gold an hour`;
    case 'slot':
      return plural(BASE_DECK + l, 'layout');
    case 'kinds':
      return cap1(joinAnd(unlockedKinds(l).map((k) => lower(PIECES[k].name))));
    case 'crew':
      return `${cap1(joinAnd(unlockedElements(l).map((e) => lower(elementWord(e)))))} mice`;
    case 'budget':
      return plural(budgetFor(l), 'rig point');
    case 'nose':
      return plural(whiskerCap(l), 'whisker');
  }
}

/**
 * The toast when a build lands, saying what you can do now. `level` is the new level index
 * (what `PlayerState.levels[key]` reads after the build). Always starts "Upgrade finished".
 */
export function upgradeFinishedNote(key: UpgradeKey, level: number): string {
  const l = Math.max(0, level - 1);
  const say = (s: string) => `Upgrade finished: ${s}`;
  switch (key) {
    case 'cap':
      return say(`your pantry holds ${n(STORE_CAP[level] ?? STORE_CAP[l])} gold.`);
    case 'prod':
      return say(`your mine digs ${n(PRODUCTION_PER_HOUR[level] ?? PRODUCTION_PER_HOUR[l])} gold an hour.`);
    case 'slot':
      return say(`layout ${BASE_DECK + level} is open in your burrow.`);
    case 'kinds': {
      const kinds = nextKinds(l);
      return say(kinds.length ? `${piecesPhrase(kinds)} ${kinds.length === 1 ? 'is' : 'are'} in your rig kit.` : 'every piece is yours.');
    }
    case 'crew': {
      const els = nextElements(l);
      return say(els.length ? `${joinAnd(els.map((e) => lower(elementWord(e))))} mice can join your crew.` : 'every element is yours.');
    }
    case 'budget':
      return say(`${plural(budgetFor(level), 'rig point')} for every layout.`);
    case 'nose':
      return say(`room for ${plural(whiskerCap(level), 'whisker')}.`);
  }
}

/** A small picture of the next level, drawn with the P3 UI kit (see `UpgradePreview`). */
export type UpgradePreviewData =
  | { kind: 'pieces'; pieces: readonly PlacedKind[] }
  | { kind: 'elements'; elements: readonly Element[] }
  | { kind: 'budget'; from: number; to: number }
  | { kind: 'whiskers'; from: number; to: number };

/** What the preview strip shows for the next level of `key`, or null (no preview for gold tracks). */
export function upgradePreview(key: UpgradeKey, l: number): UpgradePreviewData | null {
  switch (key) {
    case 'kinds': {
      const pieces = nextKinds(l);
      return pieces.length ? { kind: 'pieces', pieces } : null;
    }
    case 'crew': {
      const elements = nextElements(l);
      return elements.length ? { kind: 'elements', elements } : null;
    }
    case 'budget':
      return { kind: 'budget', from: budgetFor(l), to: budgetFor(l + 1) };
    case 'nose':
      return { kind: 'whiskers', from: whiskerCap(l), to: whiskerCap(l + 1) };
    default:
      return null;
  }
}
