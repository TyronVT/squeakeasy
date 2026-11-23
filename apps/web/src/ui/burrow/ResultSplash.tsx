'use client';
import { useEffect, type ReactElement } from 'react';
import type { ReplayPlan } from '@/replay/types';
import { shake } from '@/ui/kit';
import { ResultCard } from '@/ui/replay/ResultCard';
import styles from './burrow.module.css';

export interface ResultSplashProps {
  plan: ReplayPlan;
}

type Verdict = 'defended' | 'raided' | 'vaulted';

function verdict(plan: ReplayPlan): Verdict {
  const o = plan.input.outcome;
  return o.stars === 0 ? 'defended' : o.vaulted ? 'vaulted' : 'raided';
}

const WORD: Record<Verdict, string> = {
  defended: 'Defended!',
  raided: 'Pantry raided',
  vaulted: 'Vault cracked',
};

/**
 * End of the defense replay: a big stamped verdict over light rays, with the ResultCard under it
 * (the card carries the words; the stamp is decorative). A loss lands with a screen shake.
 */
export function ResultSplash({ plan }: ResultSplashProps): ReactElement {
  const v = verdict(plan);
  useEffect(() => {
    // Let the stamp land first (≈ 260 ms into its slam), then shake on a loss.
    if (v === 'defended') return;
    const t = window.setTimeout(() => shake(undefined, 12), 260);
    return () => window.clearTimeout(t);
  }, [v]);

  return (
    <div className={styles.splash} data-verdict={v}>
      <span className={styles.splashRays} aria-hidden />
      <div className={styles.splashInner}>
        <span className={styles.splashWord} aria-hidden data-word={WORD[v]}>
          <span className={styles.splashInk}>{WORD[v]}</span>
        </span>
        <ResultCard plan={plan} className={styles.splashCard} />
      </div>
    </div>
  );
}

export default ResultSplash;
