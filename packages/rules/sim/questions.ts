// Sniff questions the simulation can ask: PIVOT §2.5's families (A: element in a fork range,
// B: vault in the top two lanes), plus an exploratory lane family C that PIVOT does not include.
import { covers, answerSniff, type Lane, type Layout, type SniffQuestion } from '../src/v2';

/** Exploratory, not in PIVOT §2.5: "does anything at fork `fork` cover lane `lane`?" */
export interface CellQuestion {
  family: 'cell';
  fork: number;
  lane: Lane;
}

export type SimQuestion = SniffQuestion | CellQuestion;

export function answer(layout: Layout, q: SimQuestion): boolean {
  if (q.family === 'cell') {
    const f = layout.forks[q.fork];
    return f !== undefined && covers(f, q.lane);
  }
  return answerSniff(layout, q);
}

export function qKey(q: SimQuestion): string {
  if (q.family === 'vaultUpper') return 'V';
  if (q.family === 'cell') return `c${q.fork}${q.lane}`;
  return `${q.element[0]}${q.from}${q.to}`;
}
