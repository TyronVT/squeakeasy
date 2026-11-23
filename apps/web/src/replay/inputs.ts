// Shared contract (P4): the one place screens turn GameClient results into a `ReplayInput`.
// /raid, /burrow and the tutorial call these; the replay piece may change what they fill in,
// never their signatures. Pure: no Pixi, no React.
import { FORKS } from '@squeakeasy/rules/v2';
import type { Manifest } from '@squeakeasy/rules/v2';
import { trapTypeFor } from '@/art/trapType';
import type { DefenseReport, RaidResult } from '@/client/GameClient';
import type { ReplayInput, ReplayTrapType } from './types';

/** Cosmetic v1 trap art for a burrow id (the same in the editor and in every replay of it). */
export function trapTypesFor(ownerId: string): ReplayTrapType[] {
  return Array.from({ length: FORKS }, (_, j) => trapTypeFor(ownerId, j));
}

/** The raider's replay (SPEC §9.2): their route, crew and decrypted outcome, never a layout. */
export function raiderReplayInput(
  result: RaidResult,
  target: { id: string; name: string; manifest?: Manifest },
  attackerName = 'you',
): ReplayInput {
  return {
    perspective: 'raider',
    route: result.route,
    crew: result.crew,
    outcome: result.outcome,
    manifest: target.manifest,
    attackerName,
    defenderName: target.name,
    trapTypes: trapTypesFor(target.id),
  };
}

/** The defender's replay of a defense report: their own layout open, the attacker's route and crew. */
export function defenderReplayInput(report: DefenseReport, owner: { id: string; name: string } = { id: 'you', name: 'you' }): ReplayInput {
  return {
    perspective: 'defender',
    route: report.route,
    crew: report.crew,
    outcome: report.outcome,
    layout: report.layout,
    manifest: report.manifest,
    attackerName: report.attacker,
    defenderName: owner.name,
    trapTypes: trapTypesFor(owner.id),
    defenderTrophyDelta: report.trophyDelta,
  };
}
