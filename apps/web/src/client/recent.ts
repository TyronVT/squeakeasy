// Pure list helpers both clients and the UI share (owner's calls on P7 open questions 9 and 11). No React, no
// chain. The revenge rule itself lives in rules v2 (`newestRevenge`); this only adapts the clients' lists to it.
import { newestRevenge, type RevengeToken } from '@squeakeasy/rules/v2';
import { SNIFFED_KEEP, SNIFFED_KEEP_MIN, type RevengeEntry } from './GameClient';

/**
 * Rules v2 `newestRevenge` on a newest-first list (the order the clients keep and show tokens in): the tokens
 * still in play, the newest per rival, in the same order. A newer raid by the same rival replaces the older
 * token. Rules keep tokens oldest first and break an `issuedAt` tie by list order, so the list is reversed for
 * them. Rival ids compare case-insensitively (chain addresses may come checksummed or not).
 */
export function newestRevengeFirst<T>(newestFirst: readonly T[], token: (t: T) => RevengeToken<string>): T[] {
  const oldestFirst = [...newestFirst].reverse();
  const tokens = oldestFirst.map((t, i) => {
    const tok = token(t);
    // Keyed by position, so two entries that share a raid id can't be mistaken for each other.
    return { ...tok, raidId: String(i), holder: tok.holder.toLowerCase(), rival: tok.rival.toLowerCase() };
  });
  const live = new Set(newestRevenge(tokens).map((t) => Number(t.raidId)));
  return oldestFirst.filter((_, i) => live.has(i)).reverse();
}

/** `newestRevengeFirst` on the clients' `RevengeEntry` lists (all held by the player). */
export function newestRevengeEntries<E extends Pick<RevengeEntry, 'raidId' | 'rivalId' | 'issuedAt' | 'usedAt'>>(newestFirst: readonly E[]): E[] {
  return newestRevengeFirst(newestFirst, (e) => ({ raidId: e.raidId, holder: 'me', rival: e.rivalId, issuedAt: e.issuedAt, usedAt: e.usedAt }));
}

/** Sniffs on you worth listing: from a newest-first list, the ones less than `keepMin` old, at most `max`. */
export function recentSniffs<T extends { at: number }>(newestFirst: readonly T[], now: number, keepMin = SNIFFED_KEEP_MIN, max = SNIFFED_KEEP): T[] {
  return newestFirst.filter((s) => now - s.at < keepMin).slice(0, Math.max(0, max));
}
