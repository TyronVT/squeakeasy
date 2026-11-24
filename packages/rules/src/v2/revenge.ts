// Revenge raids (PIVOT §2.6). A rival raid gives its defender one token against that raider, valid
// REVENGE_TTL_MIN game minutes and single use. A revenge raid costs no energy and ignores the rival's shutters,
// and earns no token back (as in SqueakeasyGameV2): otherwise two players could trade free, shutter-ignoring
// raids forever. Only the newest token per (defender, raider) pair counts: a newer raid by the same raider
// replaces the older token (owner's call, P7 open question 9; the contract reverts `RevengeSuperseded`).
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

/** `revengeProblem`'s line for a replaced token (clients reuse it for the contract's `RevengeSuperseded`). */
export const REVENGE_SUPERSEDED = 'They raided you again since: use the newer grudge.';

const samePair = <Id>(a: RevengeToken<Id>, b: RevengeToken<Id>): boolean => a.holder === b.holder && a.rival === b.rival;

/**
 * Has a newer token of the same (holder, rival) pair in `tokens` replaced `t`? Newer means a later `issuedAt`;
 * on a tie, the one later in `tokens` (callers keep tokens in issue order, as the contract's raid ids are). A
 * token is matched to its place in `tokens` by `raidId`; if `t` is not in `tokens`, a tie counts as newer.
 */
export function revengeSuperseded<Id>(t: RevengeToken<Id>, tokens: readonly RevengeToken<Id>[]): boolean {
  const at = tokens.findIndex((u) => u.raidId === t.raidId);
  return tokens.some(
    (u, i) =>
      u.raidId !== t.raidId &&
      samePair(u, t) &&
      (u.issuedAt > t.issuedAt || (u.issuedAt === t.issuedAt && i > at)),
  );
}

/** The tokens still in play: the newest per (holder, rival) pair, in their original order. */
export function newestRevenge<Id>(tokens: readonly RevengeToken<Id>[]): RevengeToken<Id>[] {
  return tokens.filter((t) => !revengeSuperseded(t, tokens));
}

/**
 * Add a freshly issued token (from `issueRevenge`; null adds nothing), dropping any older token of the same
 * pair: a newer raid by the same raider replaces the grudge, and its clock starts again.
 */
export function addRevenge<Id>(tokens: readonly RevengeToken<Id>[], token: RevengeToken<Id> | null): RevengeToken<Id>[] {
  if (token === null) return [...tokens];
  return newestRevenge([...tokens.filter((u) => u.raidId !== token.raidId), token]);
}

/**
 * Why `by` cannot use this token on `target` now, as a player-facing line, or null if they can, in the
 * contract's order (NoRevenge, RevengeUsed, RevengeSuperseded, RevengeExpired). Pass the holder's `tokens` to
 * refuse a token a newer raid by the same rival replaced; without them that check is skipped.
 */
export function revengeProblem<Id>(
  t: RevengeToken<Id>,
  by: Id,
  target: Id,
  now: number,
  tokens?: readonly RevengeToken<Id>[],
): string | null {
  if (by !== t.holder) return 'That revenge belongs to someone else.';
  if (target !== t.rival) return 'Revenge only works on the mouse who raided you.';
  const status = revengeStatus(t, now);
  if (status === 'used') return 'You already took your revenge.';
  if (tokens !== undefined && revengeSuperseded(t, tokens)) return REVENGE_SUPERSEDED;
  if (status === 'expired') return 'Too late: that grudge has gone cold.';
  return null;
}

/**
 * Use the token. Throws with the player-facing reason if it cannot be used. Pass the holder's `tokens` to refuse
 * a superseded token, as `revengeProblem` does.
 */
export function useRevenge<Id>(
  t: RevengeToken<Id>,
  by: Id,
  target: Id,
  now: number,
  tokens?: readonly RevengeToken<Id>[],
): RevengeToken<Id> {
  const problem = revengeProblem(t, by, target, now, tokens);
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
