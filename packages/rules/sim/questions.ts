// Sniff questions the simulation can ask: PIVOT §2.5's families (A: element in a fork range,
// B: vault in the top two lanes), the scout family S (added after P1's first gate), and an
// exploratory lane family C. Answers are numbers: 0/1 for yes/no, a bitmask for a scout.
import { covers, answerSniff, type Lane, type Layout, type SniffQuestion } from '../src/v2';

/** Exploratory, not in PIVOT §2.5: "does anything at fork `fork` cover lane `lane`?" */
export interface CellQuestion {
  family: 'cell';
  fork: number;
  lane: Lane;
}

/** Forks a scout walks. */
export const SCOUT_SPAN = 3;

/**
 * Scout: "send a scout down `lane` through forks from..from+2: which of them block it?"
 * Answer bit i is set when fork from+i covers the lane (any piece, guards on either of their lanes).
 */
export interface ScoutQuestion {
  family: 'scout';
  lane: Lane;
  from: number;
}

export type SimQuestion = SniffQuestion | CellQuestion | ScoutQuestion;

export function answer(layout: Layout, q: SimQuestion): number {
  if (q.family === 'cell') {
    const f = layout.forks[q.fork];
    return f !== undefined && covers(f, q.lane) ? 1 : 0;
  }
  if (q.family === 'scout') {
    let mask = 0;
    for (let i = 0; i < SCOUT_SPAN; i++) {
      const f = layout.forks[q.from + i];
      if (f !== undefined && covers(f, q.lane)) mask |= 1 << i;
    }
    return mask;
  }
  return answerSniff(layout, q) ? 1 : 0;
}

export function qKey(q: SimQuestion): string {
  if (q.family === 'vaultUpper') return 'V';
  if (q.family === 'cell') return `c${q.fork}${q.lane}`;
  if (q.family === 'scout') return `s${q.from}${q.lane}`;
  return `${q.element[0]}${q.from}${q.to}`;
}
