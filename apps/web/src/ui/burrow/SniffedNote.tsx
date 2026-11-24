'use client';
// "You were sniffed" on /burrow (owner's call, P7 open question 11): rivals' recent sniffs on your burrow and
// what they asked. The chain client reads them from the contract's `Sniffed` events; mock rivals sometimes
// case the joint before an incoming raid. Answers are never shown: only the asker can decrypt them.
import type { ReactElement } from 'react';
import { clockLabel, type SniffOnYou } from '@/client';
import { HudPanel } from '@/ui/kit';
import { SNIFFED_FOOT, SNIFFED_TITLE, sniffedAsked } from './sniffedCopy';
import styles from './burrow.module.css';

/** A little nose with whiskers. Decorative. */
function NoseGlyph(): ReactElement {
  return (
    <svg className={styles.sniffedGlyph} width={22} height={22} viewBox="0 0 24 24" aria-hidden focusable={false}>
      <path d="M2.5 9.5 8 11M2 14h6M2.5 18.5 8 17M21.5 9.5 16 11M22 14h-6M21.5 18.5 16 17" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <ellipse cx="12" cy="13.5" rx="4.6" ry="3.8" fill="var(--mouse-ear, #f2a7b5)" stroke="var(--ui-ink)" strokeWidth="2" />
      <ellipse cx="10.6" cy="12.3" rx="1.3" ry="0.9" fill="var(--ui-paper)" />
    </svg>
  );
}

export interface SniffedNoteProps {
  sniffs: readonly SniffOnYou[];
  enter?: number | false;
}

export function SniffedNote({ sniffs, enter = 2 }: SniffedNoteProps): ReactElement | null {
  if (sniffs.length === 0) return null;
  return (
    <HudPanel title={SNIFFED_TITLE} titleAs="h2" kicker="Sniffed" tone="glass" accent="ops" enter={enter} className={styles.sniffed} testId="sniffed-note">
      <ol className={styles.sniffedList}>
        {sniffs.map((s, i) => (
          <li key={`${s.at}-${i}`} className={styles.sniffedItem} data-testid="sniffed-item" data-family={s.question.family}>
            <NoseGlyph />
            <span>
              <b>{s.byName}</b> {sniffedAsked(s)}.{' '}
              <span className={styles.sniffedWhen}>{clockLabel(s.at)}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className={styles.fine}>{SNIFFED_FOOT}</p>
    </HudPanel>
  );
}

export default SniffedNote;
