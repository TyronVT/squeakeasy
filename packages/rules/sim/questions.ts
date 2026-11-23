// Sniff questions the simulation can ask: the shipped families from the rules (the scout S and the
// vault question B), PIVOT §2.5's original element family A (dropped at the P1 gate; kept here so
// the report can still compare it), and an exploratory lane family C. Answers are numbers: 0/1 for
// yes/no, a bitmask for a scout.
import { SCOUT_FORKS, answerSniff, covers, elementOf, type HazardElement, type Lane, type Layout, type SniffQuestion } from '../src/v2';

/** Dropped at the P1 gate (PIVOT §2.9): "is there any piece of `element` in forks from..to (inclusive)?" */
export interface ElementQuestion {
  family: 'element';
  element: HazardElement;
  from: number;
  to: number;
}

/** Exploratory, not in PIVOT §2.5: "does anything at fork `fork` cover lane `lane`?" */
export interface CellQuestion {
  family: 'cell';
  fork: number;
  lane: Lane;
}

/** Forks a scout walks (the rules' constant). */
export const SCOUT_SPAN = SCOUT_FORKS;

export type SimQuestion = SniffQuestion | ElementQuestion | CellQuestion;

/** The element family's answer: 1 if any piece (hazard or guard) of that element sits in the range. */
export function answerElement(layout: Layout, q: ElementQuestion): number {
  for (let j = q.from; j <= q.to; j++) {
    const f = layout.forks[j];
    if (f && elementOf(f.kind) === q.element) return 1;
  }
  return 0;
}

export function answer(layout: Layout, q: SimQuestion): number {
  if (q.family === 'cell') {
    const f = layout.forks[q.fork];
    return f !== undefined && covers(f, q.lane) ? 1 : 0;
  }
  if (q.family === 'element') return answerElement(layout, q);
  // The scout and the vault question: one implementation, the rules'.
  return answerSniff(layout, q);
}

export function qKey(q: SimQuestion): string {
  if (q.family === 'vaultUpper') return 'V';
  if (q.family === 'cell') return `c${q.fork}${q.lane}`;
  if (q.family === 'scout') return `s${q.from}${q.lane}`;
  return `${q.element[0]}${q.from}${q.to}`;
}
