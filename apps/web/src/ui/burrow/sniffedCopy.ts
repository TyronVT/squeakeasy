// Words for the "you were sniffed" note on /burrow (owner's call, P7 open question 11). Pure: no React.
// A sniff's question is public calldata; its answer is sealed to the asker, so the defender only ever
// learns what was asked, never what it told them.
import { SCOUT_FORKS } from '@squeakeasy/rules/v2';
import type { SniffOnYou } from '@/client/GameClient';

/** "sent a scout down lane 2, F1–F3, on layout 1" / "asked if layout 1's vault is in the top two lanes". */
export function sniffedAsked(s: Pick<SniffOnYou, 'question' | 'slot'>): string {
  const layout = `layout ${s.slot + 1}`;
  const q = s.question;
  if (q.family === 'vaultUpper') return `asked if ${layout}'s vault is in the top two lanes`;
  return `sent a scout down lane ${q.lane + 1}, F${q.from + 1}–F${q.from + SCOUT_FORKS}, on ${layout}`;
}

/** One sniff as a full sentence (screen readers and tests): "nyx.eth sent a scout down lane 2, F1–F3, on layout 1." */
export function sniffedLine(s: Pick<SniffOnYou, 'byName' | 'question' | 'slot'>): string {
  return `${s.byName} ${sniffedAsked(s)}.`;
}

export const SNIFFED_TITLE = 'Noses at your door';
export const SNIFFED_FOOT = 'What they asked is public. The answer went to them alone.';
