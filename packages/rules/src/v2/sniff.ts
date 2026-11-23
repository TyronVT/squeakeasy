import { FORKS } from '../constants';
import { HAZARD_ELEMENTS, SNIFF_MAX_SPAN, UPPER_LANES } from './constants';
import { elementOf } from './resolveRaid';
import type { Layout, SniffQuestion } from './types';

/** Is this a question the contract accepts? `maxSpan` = widest fork range for element questions. */
export function isValidSniff(q: SniffQuestion, maxSpan: number = SNIFF_MAX_SPAN): boolean {
  if (q.family === 'vaultUpper') return true;
  return (
    (HAZARD_ELEMENTS as readonly string[]).includes(q.element) &&
    Number.isInteger(q.from) &&
    Number.isInteger(q.to) &&
    q.from >= 0 &&
    q.to < FORKS &&
    q.from <= q.to &&
    q.to - q.from + 1 <= maxSpan
  );
}

/** The answer the contract computes on ciphertext; only the asker can decrypt it. */
export function answerSniff(layout: Layout, q: SniffQuestion): boolean {
  if (q.family === 'vaultUpper') return (UPPER_LANES as readonly number[]).includes(layout.vault);
  for (let j = q.from; j <= q.to; j++) {
    const f = layout.forks[j];
    if (f && elementOf(f.kind) === q.element) return true;
  }
  return false;
}

/** Short player-facing wording of a question. Forks are 1-based for players. */
export function describeSniff(q: SniffQuestion): string {
  if (q.family === 'vaultUpper') return 'Is the vault in the top two lanes?';
  const range = q.from === q.to ? `F${q.from + 1}` : `F${q.from + 1}–F${q.to + 1}`;
  return `Any ${q.element} in ${range}?`;
}
