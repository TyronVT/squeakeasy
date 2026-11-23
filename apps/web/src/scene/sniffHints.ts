// Pure sniff-hint helpers for /raid (no Pixi), so the page can use them without pulling the scene
// into its first-load bundle. A hint repeats the player's own decrypted sniff answer on the route
// board (PIVOT §2.9: the one deliberate exception to the privacy rule, shown to the asker only).
import { COLUMNS, LANES, type Lane } from '@squeakeasy/rules';
import { isValidSniff, scoutForks, type SniffAnswer, type SniffQuestion } from '@squeakeasy/rules/v2';

/** A scout's verdict on one fork of its lane. */
export type HintMark = 'blocked' | 'clear';

export interface ScoutHint {
  /** Fork column, 0..5. */
  col: number;
  lane: Lane;
  mark: HintMark;
}

/** The vault question's answer: is the vault in the top two lanes? */
export interface VaultHint {
  upper: boolean;
}

export interface SniffHints {
  scouts: ScoutHint[];
  vault: VaultHint | null;
}

export const NO_HINTS: SniffHints = { scouts: [], vault: null };

/** The back door's column. */
export const GATE_COL = COLUMNS - 1;
/** The lanes the vault question asks about (0-based). */
const UPPER = new Set<number>([0, 1]);

/** A record as `sniffHints` reads it. */
export interface HintInput {
  question: SniffQuestion;
  answer: SniffAnswer;
}

/**
 * Board hints from the player's own sniff answers: one mark per fork a scout walked (first answer
 * wins per cell), and the vault answer. Invalid records are skipped.
 */
export function sniffHints(records: readonly HintInput[]): SniffHints {
  const seen = new Set<string>();
  const scouts: ScoutHint[] = [];
  let vault: VaultHint | null = null;
  for (const r of records) {
    if (!isValidSniff(r.question) || !Number.isInteger(r.answer)) continue;
    const q = r.question;
    if (q.family === 'vaultUpper') {
      vault ??= { upper: r.answer === 1 };
      continue;
    }
    scoutForks(q.from).forEach((col, i) => {
      const k = hintKey(col, q.lane);
      if (seen.has(k)) return;
      seen.add(k);
      scouts.push({ col, lane: q.lane, mark: (r.answer >> i) & 1 ? 'blocked' : 'clear' });
    });
  }
  return { scouts, vault };
}

export function hintKey(col: number, lane: number): string {
  return `${col}:${lane}`;
}

/** Does the vault answer mark this door as possible? */
export function vaultMayBeAt(hint: VaultHint, lane: number): boolean {
  return UPPER.has(lane) === hint.upper;
}

/** Words for the CellGrid label ("sniff: scout found it blocked"), or null when there is no hint. */
export function hintWords(hints: SniffHints, col: number, lane: number): string | null {
  if (!Number.isInteger(lane) || lane < 0 || lane >= LANES) return null;
  if (col === GATE_COL) {
    if (!hints.vault) return null;
    if (!vaultMayBeAt(hints.vault, lane)) return 'sniff: no vault behind this door';
    return hints.vault.upper ? 'sniff: the vault is behind one of the top two doors' : 'sniff: the vault is behind one of the bottom two doors';
  }
  const s = hints.scouts.find((h) => h.col === col && h.lane === lane);
  if (!s) return null;
  return s.mark === 'blocked' ? 'sniff: your scout was blocked here' : 'sniff: your scout ran clear here';
}
