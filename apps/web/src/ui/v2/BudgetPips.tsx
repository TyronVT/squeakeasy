'use client';
import type { ReactElement } from 'react';
import type { BudgetPipsProps } from '@/art/v2/contracts';
import { budgetLabel, splitPips } from './logic';
import styles from './uiKitV2.module.css';

/**
 * Rig budget as brass tacks pressed into a wooden strip: a tack per point used, a hollow ring per
 * point the hovered piece would add, an empty hole per free point, and crossed rings past the end
 * of the strip if a preview would overspend. A tack pops in as it lands (CSS; off under reduced motion).
 */
export function BudgetPips({ used, total, pending = 0 }: BudgetPipsProps): ReactElement {
  const split = splitPips(used, total, pending);
  const label = budgetLabel(used, total, pending);
  return (
    <div className={styles.budget} role="img" aria-label={label} title={label} data-over={split.over > 0 ? '' : undefined}>
      <span className={styles.budgetStrip}>
        {split.pips.map((kind, i) => (
          // Keyed by kind too, so a pip that changes kind remounts and plays its landing.
          <span key={`${i}-${kind}`} className={styles.pip} data-kind={kind} />
        ))}
      </span>
      <span className={styles.budgetLabel} aria-hidden>
        <span className={styles.budgetWord}>Budget</span>
        <span className={styles.budgetNum}>
          {Math.max(0, Math.floor(used))}
          {split.pending > 0 || split.over > 0 ? <span className={styles.budgetPlus}>+{Math.max(0, Math.floor(pending))}</span> : null}/
          {Math.max(0, Math.floor(total))}
        </span>
      </span>
    </div>
  );
}
