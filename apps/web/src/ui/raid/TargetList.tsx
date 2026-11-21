'use client';
import type { ReactElement } from 'react';
import type { PlayerState, TargetSummary } from '@/client/GameClient';
import { PadlockIcon } from '@/ui/icons';
import { plural, targetAction, trophyBand } from './raidCopy';
import styles from './raid.module.css';

export interface TargetListProps {
  state: PlayerState;
  targets: readonly TargetSummary[];
  /** Target ids with intel from a past raid. */
  intel: ReadonlySet<string>;
  busy: boolean;
  onRaid(t: TargetSummary): void;
}

/** "Pick a target" (prototype `targetList`): balances stay sealed, so you choose on trophies and level. */
export function TargetList({ state, targets, intel, busy, onRaid }: TargetListProps): ReactElement {
  const { lo, hi } = trophyBand(state.trophies);
  return (
    <section aria-labelledby="raid-targets-title" data-testid="raid-targets">
      <header className={styles.head}>
        <h1 id="raid-targets-title" className={styles.title} tabIndex={-1}>
          Pick a target
        </h1>
        <p className={styles.sub}>
          Matchmaking band {lo}–{hi} trophies · {plural(state.energy, 'energy', 'energy')} left · camps refresh daily
        </p>
      </header>

      <ul className={styles.targets}>
        {targets.map((t) => {
          const camp = t.kind === 'camp';
          const action = targetAction(t, state.energy, state.now);
          const titleId = `target-${t.id}`;
          return (
            <li key={t.id} className={styles.card} aria-labelledby={titleId} data-testid="target-card" data-target={t.id}>
              <div className={styles.cardTop}>
                <h2 id={titleId} className={styles.cardName}>
                  {t.name}
                </h2>
                <span className={`${styles.badge} ${camp ? styles.badgeCamp : styles.badgeRival}`}>{camp ? 'Bandit camp' : 'Rival'}</span>
              </div>
              <p className={styles.meta}>
                {camp ? 'Contract-run · 1 random layout' : `${t.trophies} trophies · ${plural(t.deckSize, 'rotating layout')}`} · trap level{' '}
                {t.trapLevel + 1}
              </p>
              <p className={styles.goldRow}>
                <span>Gold:</span>
                <span className={styles.handle} data-testid="target-gold" title="Encrypted balance: nobody can read it">
                  <PadlockIcon size={18} />
                  <code>{t.sealedHandle}</code>
                </span>
              </p>
              <p className={styles.meta} data-testid="target-intel">
                {intel.has(t.id) ? 'You have intel from a past raid.' : 'No intel yet.'}
              </p>
              <button
                type="button"
                className={`${styles.btn} ${action.disabled ? '' : styles.pri}`}
                disabled={action.disabled || busy}
                onClick={() => onRaid(t)}
                aria-describedby={titleId}
              >
                {action.label}
              </button>
            </li>
          );
        })}
      </ul>
      <p className={styles.note}>
        Rival names and burrows are sample data. Balances are hidden, so you choose on trophies and level, not on wealth.
      </p>
    </section>
  );
}
