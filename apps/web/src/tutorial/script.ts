// The first-run tutorial ("Heist school") as a pure step list: which chapter each step belongs to
// and how the player moves it on. The player plays one pass of the loop with their own hands:
// read a sleeping rival's manifest, kit out a crew that counters it, send one scout, raid; spend a rig
// budget on their own burrow and seal it; bank gold; sleep through a counter-raid and earn a revenge
// token; buy an unlock. Pure: no React, no Pixi.

export type Chapter = 'raid' | 'rig' | 'bank' | 'sleep' | 'grow';

export const CHAPTERS: readonly { id: Chapter; label: string }[] = [
  { id: 'raid', label: 'Raid' },
  { id: 'rig', label: 'Rig' },
  { id: 'bank', label: 'Bank' },
  { id: 'sleep', label: 'Sleep' },
  { id: 'grow', label: 'Grow' },
];

/**
 * How a step moves on:
 * - `talk`: the coach speaks; tap anywhere (or Next) to continue.
 * - `do`: the player has to act on the highlighted target; the step advances itself.
 * - `watch`: an animation or replay plays; it advances when it ends.
 */
export type StepKind = 'talk' | 'do' | 'watch';

export type StepId =
  | 'hello'
  | 'manifest'
  | 'crew'
  | 'sniff'
  | 'pick'
  | 'launch'
  | 'sending'
  | 'replay'
  | 'loot'
  | 'fog'
  | 'angry'
  | 'rig'
  | 'seal'
  | 'sealing'
  | 'eye'
  | 'bank'
  | 'sleep'
  | 'night'
  | 'defense'
  | 'report'
  | 'upgrade'
  | 'building'
  | 'done';

export interface StepDef {
  id: StepId;
  chapter: Chapter;
  kind: StepKind;
}

export const STEPS: readonly StepDef[] = [
  // Raid: the hook. Read the rival's manifest, pick a crew that counters it, scout once, sneak in.
  { id: 'hello', chapter: 'raid', kind: 'talk' },
  { id: 'manifest', chapter: 'raid', kind: 'talk' },
  { id: 'crew', chapter: 'raid', kind: 'do' },
  { id: 'sniff', chapter: 'raid', kind: 'do' },
  { id: 'pick', chapter: 'raid', kind: 'do' },
  { id: 'launch', chapter: 'raid', kind: 'do' },
  { id: 'sending', chapter: 'raid', kind: 'watch' },
  { id: 'replay', chapter: 'raid', kind: 'watch' },
  { id: 'loot', chapter: 'raid', kind: 'do' },
  { id: 'fog', chapter: 'raid', kind: 'talk' },
  // Rig: the rival wakes up angry. Spend your rig budget, hide the vault, seal, look through their eyes.
  { id: 'angry', chapter: 'rig', kind: 'talk' },
  { id: 'rig', chapter: 'rig', kind: 'do' },
  { id: 'seal', chapter: 'rig', kind: 'do' },
  { id: 'sealing', chapter: 'rig', kind: 'watch' },
  { id: 'eye', chapter: 'rig', kind: 'do' },
  // Bank: tuck the loot behind the back door.
  { id: 'bank', chapter: 'bank', kind: 'do' },
  // Sleep: get raided while offline, watch your pieces work, earn a revenge token.
  { id: 'sleep', chapter: 'sleep', kind: 'do' },
  { id: 'night', chapter: 'sleep', kind: 'watch' },
  { id: 'defense', chapter: 'sleep', kind: 'watch' },
  { id: 'report', chapter: 'sleep', kind: 'do' },
  // Grow: spend loot on an unlock (Trap kinds brings the axe), then the loop recap.
  { id: 'upgrade', chapter: 'grow', kind: 'do' },
  { id: 'building', chapter: 'grow', kind: 'watch' },
  { id: 'done', chapter: 'grow', kind: 'do' },
];

export function stepDef(id: StepId): StepDef {
  const s = STEPS.find((d) => d.id === id);
  if (!s) throw new RangeError(`unknown tutorial step ${id}`);
  return s;
}

/** The step after `id`, or null after the last one. */
export function nextStep(id: StepId): StepId | null {
  const i = STEPS.findIndex((d) => d.id === id);
  return STEPS[i + 1]?.id ?? null;
}

/** 0-based chapter index of a step (for the progress pips). */
export function chapterIndex(id: StepId): number {
  const ch = stepDef(id).chapter;
  return CHAPTERS.findIndex((c) => c.id === ch);
}

/** Which scene owns the stage during a step. */
export type StageView = 'route' | 'raidReplay' | 'edit' | 'defenseReplay';

export function stageViewFor(id: StepId): StageView {
  switch (id) {
    case 'hello':
    case 'manifest':
    case 'crew':
    case 'sniff':
    case 'pick':
    case 'launch':
    case 'sending':
      return 'route';
    case 'replay':
    case 'loot':
    case 'fog':
      return 'raidReplay';
    case 'defense':
    case 'report':
      return 'defenseReplay';
    default:
      return 'edit';
  }
}
