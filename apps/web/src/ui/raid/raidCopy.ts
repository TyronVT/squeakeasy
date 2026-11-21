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

/** Trap hits the crew survives: it goes down on hit `ceil(hp / dmg)`. */
export function survivableHits(hp: number, dmg: number): number {
  if (!(dmg > 0)) return Infinity;
  return Math.max(0, Math.ceil(hp / dmg) - 1);
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The 4 steps of a raid transaction (prototype `vRaid` enc stage). */
export const RAID_STEPS: readonly { stage: Exclude<RaidStage, 'done'>; title: string; detail: string }[] = [
  { stage: 'encrypting', title: 'Encrypt route on device', detail: 'euint16 + input proof' },
  { stage: 'submitted', title: 'Send raid() to Sepolia', detail: 'plaintext checks: energy, shutters, trophy band' },
  { stage: 'computing', title: 'Coprocessor fights the hidden layout', detail: '6 forks + the back door on ciphertext, constant cost' },
  { stage: 'decrypting', title: 'Decrypt your replay', detail: 'outcome ACL-granted to you and the defender' },
];

/** Index of the step in progress (RAID_STEPS.length once done), from the latest stage. */
export function stepIndex(stage: RaidStage | null): number {
  if (stage === null) return 0;
  if (stage === 'done') return RAID_STEPS.length;
  return Math.max(0, RAID_STEPS.findIndex((s) => s.stage === stage));
}
