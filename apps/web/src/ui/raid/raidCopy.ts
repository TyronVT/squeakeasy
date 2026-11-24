// Pure copy and state helpers for /raid (SPEC §1.1 voice). No React, no Pixi.
import { TROPHY_BAND } from '@squeakeasy/rules';
import { durationLabel } from '@/client/MockGameClient';
import type { GameMinutes, RaidStage, TargetSummary } from '@/client/GameClient';

export interface TargetAction {
  label: string;
  disabled: boolean;
}

/** The raid button on a target card (prototype `targetList`). */
export function targetAction(t: TargetSummary, energy: number, now: GameMinutes): TargetAction {
  if (t.cleared) return { label: 'Cleared today', disabled: true };
  if (now < t.shieldUntil) return { label: `Shutters down ${durationLabel(t.shieldUntil - now)}`, disabled: true };
  if (energy < 1) return { label: 'Out of energy', disabled: true };
  return { label: 'Raid · 1 energy', disabled: false };
}

/** Matchmaking band around the player's trophies. */
export function trophyBand(trophies: number): { lo: number; hi: number } {
  return { lo: Math.max(0, trophies - TROPHY_BAND), hi: trophies + TROPHY_BAND };
}

/** "N pieces, N rig points": a manifest's size, as the target card and the crew step say it. */
export function manifestLine(pieces: number, points: number): string {
  return `${plural(pieces, 'piece')}, ${plural(points, 'rig point')}`;
}

/** Trap hits the crew survives: it goes down on hit `ceil(hp / dmg)`. */
export function survivableHits(hp: number, dmg: number): number {
  if (!(dmg > 0)) return Infinity;
  return Math.max(0, Math.ceil(hp / dmg) - 1);
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * The 4 steps of a raid transaction (prototype `vRaid` enc stage). `title`/`detail` are on screen in
 * game terms; `tech` is what the chain is doing, shown in the stepper's [i].
 */
export const RAID_STEPS: readonly { stage: Exclude<RaidStage, 'done'>; title: string; detail: string; tech: string }[] = [
  { stage: 'encrypting', title: 'Seal your orders', detail: 'only your crew knows the way', tech: 'Your route and crew are packed into one euint32 and encrypted on your device, with an input proof.' },
  { stage: 'submitted', title: 'Crew sets off', detail: 'checking energy and shutters', tech: 'raid() is sent to the chain and checks energy, shutters and trophy band in plaintext.' },
  { stage: 'computing', title: 'Into the dark', detail: 'six forks and the back door', tech: 'The FHE coprocessor walks your encrypted route and crew through the hidden layout, at the same cost whatever happens.' },
  { stage: 'decrypting', title: 'Crew reports back', detail: 'only you and the defender see it', tech: 'The outcome is decrypted for you; the ACL grants it to you and the defender only.' },
];

/** Index of the step in progress (RAID_STEPS.length once done), from the latest stage. */
export function stepIndex(stage: RaidStage | null): number {
  if (stage === null) return 0;
  if (stage === 'done') return RAID_STEPS.length;
  return Math.max(0, RAID_STEPS.findIndex((s) => s.stage === stage));
}
