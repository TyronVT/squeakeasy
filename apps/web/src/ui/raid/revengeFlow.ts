// Starting a revenge raid on /raid (PIVOT §2.6). The defense report links to `/raid?revenge=<raidId>`, and a
// rival's card on the target list offers it too (owner's call, P7 open question 10); either way the page opens
// the crew step on that rival with the token. Only the newest token per rival counts (P7 open question 9).
// Pure: no React.
import { durationLabel, REVENGE_SUPERSEDED, type RevengeEntry, type TargetSummary } from '@/client';
import { newestRevengeEntries } from '@/client/recent';

/** The raid id in `?revenge=…`, or null. */
export function revengeParam(search: string): string | null {
  try {
    const v = new URLSearchParams(search).get('revenge');
    return v && v.trim() ? v.trim() : null;
  } catch {
    return null;
  }
}

/** Target ids compare case-insensitively (chain addresses may come checksummed or not). */
const sameId = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export type RevengeStart = { ok: true; entry: RevengeEntry; target: TargetSummary } | { ok: false; problem: string };

/** The token and the rival to hit back, or why the revenge can't start. */
export function findRevenge(raidId: string, tokens: readonly RevengeEntry[], targets: readonly TargetSummary[]): RevengeStart {
  const entry = tokens.find((t) => t.raidId === raidId);
  if (!entry) return { ok: false, problem: "That revenge isn't yours to take." };
  if (entry.status === 'used') return { ok: false, problem: 'You already took your revenge.' };
  // Rules v2 `newestRevenge`: a newer raid by the same rival replaced this token.
  if (!newestRevengeEntries(tokens).includes(entry)) return { ok: false, problem: REVENGE_SUPERSEDED };
  if (entry.status === 'expired') return { ok: false, problem: 'Too late: that grudge has gone cold.' };
  const target = targets.find((t) => sameId(t.id, entry.rivalId));
  if (!target) return { ok: false, problem: `${entry.rivalName} is nowhere to be found.` };
  return { ok: true, entry, target };
}

/** The revenge the player can take on this target right now (their newest token from that rival, if ready), or null. */
export function revengeOn(targetId: string, tokens: readonly RevengeEntry[]): RevengeEntry | null {
  const newest = newestRevengeEntries(tokens).find((t) => sameId(t.rivalId, targetId));
  return newest && newest.status === 'ready' ? newest : null;
}

/** The line on a rival's card when you can hit back. */
export function revengeCardLine(entry: Pick<RevengeEntry, 'minutesLeft'>): string {
  return `They raided you. ${durationLabel(entry.minutesLeft)} left to hit back, on the house.`;
}

/** The launch tile's small print. */
export function launchCost(revenge: boolean): string {
  return revenge ? 'free · revenge' : '1 energy';
}
