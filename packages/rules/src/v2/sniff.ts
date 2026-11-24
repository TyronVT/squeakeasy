// Sniffs (PIVOT §2.5, §2.9): the scout and the vault question. The question is public calldata; the
// contract computes the answer on ciphertext and only the asker can decrypt it. A sniff answer is the one
// deliberate exception to the privacy rule: it reveals exactly what it says, to the asker only.
import { isLane } from '../resolveRaid';
import {
  SCOUT_FORKS,
  SCOUT_STARTS,
  SNIFFS_PER_SEAL,
  UPPER_LANES,
  WHISKERS_PER_SNIFF,
  WHISKERS_PER_VAULT_SNIFF,
} from './constants';
import { covers } from './resolveRaid';
import type { Lane, Layout, ScoutStart, SniffAnswer, SniffQuestion } from './types';

export function isScoutStart(n: unknown): n is ScoutStart {
  return (SCOUT_STARTS as readonly unknown[]).includes(n);
}

/** Is this a question the contract accepts? Safe on untrusted input. */
export function isValidSniff(q: unknown): q is SniffQuestion {
  if (typeof q !== 'object' || q === null) return false;
  const o = q as Record<string, unknown>;
  if (o.family === 'vaultUpper') return true;
  return o.family === 'scout' && isLane(o.lane) && isScoutStart(o.from);
}

/** Bit i set when fork from+i covers `lane` (any piece; a guard on either of its lanes). */
export function scoutMask(layout: Layout, lane: Lane, from: number): number {
  let mask = 0;
  for (let i = 0; i < SCOUT_FORKS; i++) {
    const f = layout.forks[from + i];
    if (f !== undefined && covers(f, lane)) mask |= 1 << i;
  }
  return mask;
}

/** The answer the contract computes on ciphertext: a scout's 3-bit mask, or 1/0 for the vault question. */
export function answerSniff(layout: Layout, q: SniffQuestion): SniffAnswer {
  if (q.family === 'vaultUpper') return (UPPER_LANES as readonly number[]).includes(layout.vault) ? 1 : 0;
  return scoutMask(layout, q.lane, q.from);
}

/** Whiskers a question costs: a scout 1, the vault question 2. */
export function sniffCost(q: SniffQuestion): number {
  return q.family === 'vaultUpper' ? WHISKERS_PER_VAULT_SNIFF : WHISKERS_PER_SNIFF;
}

/** The forks a scout walks (0-based). */
export function scoutForks(from: ScoutStart): number[] {
  return Array.from({ length: SCOUT_FORKS }, (_, i) => from + i);
}

/** The forks (0-based) a scout's answer says are blocked. */
export function scoutBlocked(from: ScoutStart, mask: SniffAnswer): number[] {
  return scoutForks(from).filter((_, i) => ((mask >> i) & 1) === 1);
}

const forkNames = (forks: readonly number[]): string => {
  const names = forks.map((j) => `F${j + 1}`);
  return names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
};

/** Short player-facing wording of a question. Forks and lanes are 1-based for players. */
export function describeSniff(q: SniffQuestion): string {
  if (q.family === 'vaultUpper') return 'Is the vault in the top two lanes?';
  return `Scout lane ${q.lane + 1} through F${q.from + 1}–F${q.from + SCOUT_FORKS}?`;
}

/** Short player-facing wording of an answer. */
export function describeSniffAnswer(q: SniffQuestion, a: SniffAnswer): string {
  if (q.family === 'vaultUpper') return a === 1 ? 'Yes: the vault is in the top two lanes.' : 'No: the vault is in the bottom two lanes.';
  const blocked = scoutBlocked(q.from, a);
  const clear = scoutForks(q.from).filter((j) => !blocked.includes(j));
  if (blocked.length === 0) return `Lane ${q.lane + 1} runs clear through ${forkNames(clear)}.`;
  if (clear.length === 0) return `Blocked at ${forkNames(blocked)}. Not a whisker of room.`;
  return `Blocked at ${forkNames(blocked)}; ${forkNames(clear)} ${clear.length > 1 ? 'are' : 'is'} clear.`;
}

// Calldata: one byte. Family in bits 0–1 (1 vault, 2 scout; 0 and 3 are rejected so empty calldata
// never reads as a question), lane in bits 2–3, start half in bit 4 (0 = F1–F3, 1 = F4–F6).
export const SNIFF_FAMILY_VAULT = 1;
export const SNIFF_FAMILY_SCOUT = 2;

export function packSniff(q: SniffQuestion): number {
  if (!isValidSniff(q)) throw new RangeError('not a sniff the contract accepts');
  if (q.family === 'vaultUpper') return SNIFF_FAMILY_VAULT;
  return SNIFF_FAMILY_SCOUT | (q.lane << 2) | ((q.from === 0 ? 0 : 1) << 4);
}

export function unpackSniff(packed: number): SniffQuestion {
  if (!Number.isInteger(packed) || packed < 0 || packed > 0x1f) throw new RangeError('packed sniff must be 0..31');
  const family = packed & 3;
  if (family === SNIFF_FAMILY_VAULT) {
    if (packed !== SNIFF_FAMILY_VAULT) throw new RangeError('vault sniff carries no lane or start');
    return { family: 'vaultUpper' };
  }
  if (family !== SNIFF_FAMILY_SCOUT) throw new RangeError('unknown sniff family');
  const from = SCOUT_STARTS[packed >> 4] as ScoutStart;
  return { family: 'scout', lane: ((packed >> 2) & 3) as Lane, from };
}

/** Whiskers' worth of sniffs one raider may still spend on a target's current seal. */
export function sealSniffRoom(spentOnSeal: number): number {
  return Math.max(0, SNIFFS_PER_SEAL - spentOnSeal);
}

/**
 * Do the target's shutters stop a sniff? Shutters are up while `now < shieldUntil` (as for raids), and they stop
 * every sniff: unlike a raid, there is no revenge exception. The contract reverts `Shielded`.
 */
export function shuttersBlockSniff(shieldUntil: number, now: number): boolean {
  return now < shieldUntil;
}

/** `sniffProblem`'s line for a shuttered target (clients reuse it for the contract's `Shielded` on a sniff). */
export const SNIFF_SHUTTERED = 'Their shutters are down. No sniffing till they lift.';

/**
 * Why a raider cannot ask `q` right now, as a player-facing line, or null if they can, in the contract's order
 * (BadSniff, Shielded, SniffLimit, OutOfWhiskers).
 * `whiskers` are the raider's settled whiskers; `spentOnSeal` the whiskers they already spent on this seal.
 * `shieldUntil` and `now` (game minutes, both or neither) are the target's shutters: a sniff waits until they lift.
 */
export function sniffProblem(
  q: unknown,
  s: { whiskers: number; spentOnSeal: number; shieldUntil?: number; now?: number },
): string | null {
  if (!isValidSniff(q)) return 'That scout has nowhere to go.';
  if (s.shieldUntil !== undefined && s.now !== undefined && shuttersBlockSniff(s.shieldUntil, s.now)) {
    return SNIFF_SHUTTERED;
  }
  const cost = sniffCost(q);
  const room = sealSniffRoom(s.spentOnSeal);
  if (room === 0) return 'You have sniffed this burrow enough until it reseals.';
  if (cost > room) return 'Not enough sniffs left on this seal for that one.';
  if (s.whiskers < cost) return cost > 1 ? `That one takes ${cost} whiskers. They grow back.` : 'Out of whiskers. They grow back.';
  return null;
}
