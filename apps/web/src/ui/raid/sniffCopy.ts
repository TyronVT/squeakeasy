// Words and choices for the /raid sniff panel (PIVOT §2.5, §2.9). Pure: no React. The rules package
// owns the costs, limits and wording of questions and answers; this file only arranges them.
import {
  describeSniff,
  describeSniffAnswer,
  isValidSniff,
  LANES,
  SCOUT_STARTS,
  scoutForks,
  SNIFFS_PER_SEAL,
  sniffCost,
  shuttersBlockSniff,
  sniffProblem,
  type Lane,
  type SniffAnswer,
  type SniffQuestion,
} from '@squeakeasy/rules/v2';
import { durationLabel, type GameMinutes, type TargetSummary } from '@/client';
import type { HintMark } from '@/scene/sniffHints';

/** Every scout the panel offers: lane 1–4 through F1–F3, then F4–F6. */
export const SCOUT_QUESTIONS: readonly Extract<SniffQuestion, { family: 'scout' }>[] = SCOUT_STARTS.flatMap((from) =>
  Array.from({ length: LANES }, (_, lane) => ({ family: 'scout' as const, lane: lane as Lane, from })),
);

export const VAULT_QUESTION: SniffQuestion = { family: 'vaultUpper' };

export function sameQuestion(a: SniffQuestion | null, b: SniffQuestion | null): boolean {
  if (!a || !b || a.family !== b.family) return false;
  if (a.family === 'vaultUpper' || b.family === 'vaultUpper') return true;
  return a.lane === b.lane && a.from === b.from;
}

/** What the panel needs to know about the player and the target. */
export interface SniffBudget {
  whiskers: number;
  /** Whiskers' worth of sniffs left on the target's current seal. */
  sniffsLeft: number;
}

export interface SniffChoice {
  question: SniffQuestion;
  cost: number;
  /** Why it can't be asked right now (player-facing), or null. */
  problem: string | null;
}

export const ALREADY_ASKED = 'You already sniffed that one out. The answer is below.';

/** A question as a choice: its cost and why it is out of reach (rules `sniffProblem`, plus "asked already"). */
export function sniffChoice(question: SniffQuestion, budget: SniffBudget, asked: readonly { question: SniffQuestion }[] = []): SniffChoice {
  const cost = isValidSniff(question) ? sniffCost(question) : 0;
  const spentOnSeal = Math.max(0, SNIFFS_PER_SEAL - Math.max(0, Math.floor(budget.sniffsLeft)));
  let problem = sniffProblem(question, { whiskers: budget.whiskers, spentOnSeal });
  if (!problem && asked.some((r) => sameQuestion(r.question, question))) problem = ALREADY_ASKED;
  return { question, cost, problem };
}

export const whiskerWord = (n: number): string => `${n} ${n === 1 ? 'whisker' : 'whiskers'}`;

/** The ask button's label. */
export function askLabel(choice: SniffChoice | null, pending: boolean): string {
  if (pending) return 'Sniffing…';
  if (!choice) return 'Pick a question';
  return `Sniff · ${whiskerWord(choice.cost)}`;
}

/** "2 sniffs left on this seal". */
export function sniffsLeftLine(n: number): string {
  if (n <= 0) return 'No sniffs left on this seal. A re-rig starts it over.';
  return `${n} ${n === 1 ? 'sniff' : 'sniffs'} left on this seal`;
}

/** "Next whisker in 3h 10m" / "Whiskers full". */
export function regrowLine(nextIn: number | null): string {
  return nextIn === null ? 'Whiskers full' : `Next whisker in ${durationLabel(nextIn)}`;
}

/** A scout answer as one mark per fork it walked, in fork order. */
export function answerMarks(question: SniffQuestion, answer: SniffAnswer): { fork: number; label: string; mark: HintMark }[] {
  if (question.family !== 'scout') return [];
  return scoutForks(question.from).map((fork, i) => ({ fork, label: `F${fork + 1}`, mark: (answer >> i) & 1 ? 'blocked' : 'clear' }));
}

/** One answered sniff, worded for the list (and for screen readers). */
export function answerLine(question: SniffQuestion, answer: SniffAnswer): { asked: string; heard: string } {
  return { asked: describeSniff(question), heard: describeSniffAnswer(question, answer) };
}

/**
 * Where keyboard focus lands once a sniff settles, if the Ask button dropped it (WCAG 2.4.3): back
 * on Ask when it can be pressed again (a failed sniff keeps its question picked), otherwise on the
 * notebook, where the new answer was just pinned.
 */
export function focusAfterSniff(askEnabled: boolean): 'ask' | 'notebook' {
  return askEnabled ? 'ask' : 'notebook';
}

/** Spoken name of a choice for a button: "Is the vault in the top two lanes? 2 whiskers". */
export function choiceSpoken(choice: SniffChoice): string {
  return `${describeSniff(choice.question)} ${whiskerWord(choice.cost)}`;
}

/**
 * Why the sniff panel is shut on this target, as a short line for the route view, or null when it is open.
 * Camps keep no seal to sniff (P7 open question 7); shutters stop every sniff, a revenge raid's included
 * (P7 open question 8).
 */
export function sniffClosedReason(target: Pick<TargetSummary, 'kind' | 'sniffable' | 'shieldUntil'>, now: GameMinutes): string | null {
  if (target.kind === 'camp' || target.sniffable === false) return 'Camps keep no seal to sniff. Save your whiskers for a rival.';
  if (shuttersBlockSniff(target.shieldUntil, now)) return `Their shutters are down, so noses stay out for ${durationLabel(target.shieldUntil - now)}. Your crew can still walk in.`;
  return null;
}
