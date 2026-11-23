// Starting a revenge raid on /raid (PIVOT §2.6). The defense report links to `/raid?revenge=<raidId>`;
// the page opens the crew step on that rival with the token. Pure: no React.
import type { RevengeEntry, TargetSummary } from '@/client/GameClient';

/** The raid id in `?revenge=…`, or null. */
export function revengeParam(search: string): string | null {
  try {
    const v = new URLSearchParams(search).get('revenge');
    return v && v.trim() ? v.trim() : null;
  } catch {
    return null;
  }
}

export type RevengeStart = { ok: true; entry: RevengeEntry; target: TargetSummary } | { ok: false; problem: string };

/** The token and the rival to hit back, or why the revenge can't start. */
export function findRevenge(raidId: string, tokens: readonly RevengeEntry[], targets: readonly TargetSummary[]): RevengeStart {
  const entry = tokens.find((t) => t.raidId === raidId);
  if (!entry) return { ok: false, problem: "That revenge isn't yours to take." };
  if (entry.status === 'used') return { ok: false, problem: 'You already took your revenge.' };
  if (entry.status === 'expired') return { ok: false, problem: 'Too late: that grudge has gone cold.' };
  const target = targets.find((t) => t.id === entry.rivalId);
  if (!target) return { ok: false, problem: `${entry.rivalName} is nowhere to be found.` };
  return { ok: true, entry, target };
}

/** The launch tile's small print. */
export function launchCost(revenge: boolean): string {
  return revenge ? 'free · revenge' : '1 energy';
}
