import type { ReactElement } from 'react';
import { css } from '@/art/tokens';
import styles from './common.module.css';

function Star({ filled, size }: { filled: boolean; size: number }): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden focusable={false}>
      <path
        d="M16 3.2l3.9 8 8.8 1.2-6.4 6.1 1.6 8.7L16 23l-7.9 4.2 1.6-8.7-6.4-6.1 8.8-1.2z"
        fill={filled ? css('vaultGold') : 'none'}
        stroke={css('outline')}
        strokeWidth={2.5}
        strokeLinejoin="round"
        strokeDasharray={filled ? undefined : '3 2.5'}
      />
    </svg>
  );
}

/** 0–3 raid stars (gold = loot). Filled vs dashed outline, so colour is not the only signal. */
export function Stars({ count, size = 28 }: { count: number; size?: number }): ReactElement {
  const n = Math.max(0, Math.min(3, Math.round(count)));
  return (
    <span className={styles.stars} role="img" aria-label={`${n} of 3 stars`}>
      {[0, 1, 2].map((i) => (
        <Star key={i} filled={i < n} size={size} />
      ))}
    </span>
  );
}
