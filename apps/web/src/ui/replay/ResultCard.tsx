'use client';
import { useRef, type ReactElement, type ReactNode } from 'react';
import { defenderTrophyDelta } from '@squeakeasy/rules';
import { css } from '@/art/tokens';
import type { ReplayPlan } from '@/replay/types';
import { useRescueFocus } from '@/ui/common/useRescueFocus';
import { CoinIcon, TrophyIcon } from '@/ui/icons';
import styles from './replay.module.css';

export interface ResultCardProps {
  plan: ReplayPlan;
  className?: string;
  /** Raider only: split the gold into "from pantry" and "from vault" (the /raid result). */
  breakdown?: boolean;
  /** Raider only: gold that didn't fit your pantry and spilled into your vault. */
  spill?: number;
  /** Extra lines and actions under the stats (notes, buttons). */
  children?: ReactNode;
}

function Star({ filled }: { filled: boolean }): ReactElement {
  return (
    <svg width={30} height={30} viewBox="0 0 32 32" aria-hidden focusable={false}>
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

const forks = (n: number) => `${n} ${n === 1 ? 'fork' : 'forks'}`;
const gold = (g: number) => `${g.toLocaleString('en-US')} gold`;

function story(plan: ReplayPlan): { title: string; line: string } {
  const { outcome, perspective, attackerName } = plan.input;
  const survived = outcome.hpAfter.filter((h) => h > 0).length;
  const downIdx = outcome.hpAfter.findIndex((h) => h <= 0);
  const downFork = `F${downIdx + 1}`;
  const g = plan.totalLoot;

  if (perspective === 'defender') {
    if (outcome.vaulted) {
      return { title: 'They found your vault', line: `${attackerName} slipped past ${forks(survived)} and nicked ${gold(g)} from your burrow.` };
    }
    if (downIdx < 0) {
      return {
        title: 'Your vault held',
        line: `${attackerName} slipped past all 6 forks but opened the wrong back door. They nicked ${gold(g)} from your pantry.`,
      };
    }
    return {
      title: 'Your traps held',
      line:
        survived > 0
          ? `${attackerName}'s crew went down at ${downFork} after nicking ${gold(g)} from your pantry.`
          : `${attackerName}'s crew went down at ${downFork} with nothing to show for it.`,
    };
  }

  if (outcome.vaulted) {
    return { title: 'Vault cracked!', line: `Your crew slipped past ${forks(survived)} and nicked ${gold(g)}.` };
  }
  if (downIdx < 0) {
    return {
      title: 'Empty chamber',
      line: `Your crew slipped past all 6 forks and nicked ${gold(g)}, but the vault hid behind another back door.`,
    };
  }
  return {
    title: `Crew down at ${downFork}`,
    line:
      survived > 0
        ? `Your crew slipped past ${forks(survived)} and nicked ${gold(g)} before a trap at ${downFork} sent them home.`
        : `Your crew tripped a trap at ${downFork} and scurried home empty-pawed.`,
  };
}

/** End-of-replay summary (SPEC §6 /raid): stars, gold looted and the trophy change. */
export function ResultCard({ plan, className, breakdown = false, spill = 0, children }: ResultCardProps): ReactElement {
  const { outcome, perspective } = plan.input;
  const { title, line } = story(plan);
  // `outcome.trophyDelta` is the raider's; the defender sees their own side of it.
  const trophies = perspective === 'defender' ? defenderTrophyDelta(outcome.stars) : outcome.trophyDelta;
  const sign = trophies > 0 ? '+' : trophies < 0 ? '−' : '';
  // Skip disables itself as the replay ends: land focus on the result.
  const ref = useRef<HTMLElement>(null);
  useRescueFocus(ref, true);

  return (
    <section
      ref={ref}
      tabIndex={-1}
      className={[styles.card, className].filter(Boolean).join(' ')}
      aria-labelledby="result-card-title"
      data-testid="result-card"
    >
      <h2 id="result-card-title" className={styles.cardTitle}>
        {title}
      </h2>
      <div className={styles.stars} role="img" aria-label={`${outcome.stars} of 3 stars`}>
        {[0, 1, 2].map((i) => (
          <Star key={i} filled={i < outcome.stars} />
        ))}
        <span className={styles.starsText} aria-hidden>
          {outcome.stars}/3
        </span>
      </div>
      <p className={styles.cardLine}>{line}</p>
      <ul className={styles.stats}>
        {breakdown && perspective !== 'defender' ? (
          <>
            <li className={styles.stat}>
              <CoinIcon size={22} /> +{outcome.storeLoot.toLocaleString('en-US')} from the pantry
            </li>
            <li className={styles.stat}>
              <CoinIcon size={22} /> +{outcome.vaultLoot.toLocaleString('en-US')} from the vault
            </li>
          </>
        ) : (
          <li className={styles.stat}>
            <CoinIcon size={22} /> {gold(plan.totalLoot)} {perspective === 'defender' ? 'lost' : 'looted'}
          </li>
        )}
        <li className={`${styles.stat} ${trophies >= 0 ? styles.good : styles.bad}`}>
          <TrophyIcon size={22} /> {sign}
          {Math.abs(trophies)} {Math.abs(trophies) === 1 ? 'trophy' : 'trophies'}
        </li>
      </ul>
      {spill > 0 && <p className={styles.cardNote}>Pantry full: {gold(spill)} spilled into your vault.</p>}
      {children}
    </section>
  );
}

export default ResultCard;
