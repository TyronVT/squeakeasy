// Revenge raids (PIVOT §2.6). A rival raid gives its defender one token against that raider, valid
// REVENGE_TTL_MIN game minutes and single use. A revenge raid costs no energy and ignores the rival's shutters,
// and earns no token back (as in SqueakeasyGameV2): otherwise two players could trade free, shutter-ignoring
// raids forever.
import { RAID_ENERGY_COST, REVENGE_ENERGY_COST, REVENGE_TTL_MIN } from './constants';
import type { RevengeToken, TargetKind } from './types';

export type RevengeStatus = 'ready' | 'used' | 'expired';

/**
 * The token a raid earns its defender, or null when it earns none: camps have no defender to avenge, and a
 * revenge raid (`revenge: true`) earns nothing back.
 */
export function issueRevenge<Id>(raid: {
  id: Id;
  raider: Id;
  defender: Id;
  kind: TargetKind;
  at: number;
  revenge?: boolean;
}): RevengeToken<Id> | null {
  if (raid.kind !== 'rival' || raid.raider === raid.defender || raid.revenge === true) return null;
  return { raidId: raid.id, holder: raid.defender, rival: raid.raider, issuedAt: raid.at, usedAt: null };
}

/** First game minute the token no longer works. */
export function revengeExpiresAt(t: RevengeToken<unknown>): number {
  return t.issuedAt + REVENGE_TTL_MIN;
}

export function revengeStatus(t: RevengeToken<unknown>, now: number): RevengeStatus {
  if (t.usedAt !== null) return 'used';
  return now >= revengeExpiresAt(t) ? 'expired' : 'ready';
}

/** Game minutes left on a ready token (0 once used or expired). */
export function revengeMinutesLeft(t: RevengeToken<unknown>, now: number): number {
  return revengeStatus(t, now) === 'ready' ? revengeExpiresAt(t) - now : 0;
}

/** Why `by` cannot use this token on `target` now, as a player-facing line, or null if they can. */
export function revengeProblem<Id>(t: RevengeToken<Id>, by: Id, target: Id, now: number): string | null {
  if (by !== t.holder) return 'That revenge belongs to someone else.';
  if (target !== t.rival) return 'Revenge only works on the mouse who raided you.';
  const status = revengeStatus(t, now);
  if (status === 'used') return 'You already took your revenge.';
  if (status === 'expired') return 'Too late: that grudge has gone cold.';
  return null;
}

/** Use the token. Throws with the player-facing reason if it cannot be used. */
export function useRevenge<Id>(t: RevengeToken<Id>, by: Id, target: Id, now: number): RevengeToken<Id> {
  const problem = revengeProblem(t, by, target, now);
  if (problem) throw new RangeError(problem);
  return { ...t, usedAt: now };
}

/** Energy a raid costs: a revenge raid is free. */
export function raidEnergyCost(revenge: boolean): number {
  return revenge ? REVENGE_ENERGY_COST : RAID_ENERGY_COST;
}

/** Do the target's shutters stop this raid? Shutters are up while `now < shieldUntil`; revenge ignores them. */
export function shuttersBlock(shieldUntil: number, now: number, revenge: boolean): boolean {
  return !revenge && now < shieldUntil;
}
