'use client';
// The revenge entry on a defense report (PIVOT §2.6): pack D's ink stamp, the time left on the token
// (game time) and the way into a revenge raid, which runs through the normal crew → route → replay
// flow on /raid. A revenge raid costs no energy and ignores the rival's shutters.
import { useId, useState, type ReactElement } from 'react';
import { durationLabel } from '@/client';
import type { RevengeEntry } from '@/client/GameClient';
import { selectReducedMotion, useGame } from '@/store/useGame';
import { PlayIcon } from '@/ui/icons';
import { HudButton } from '@/ui/kit';
import RevengeStampLazy from './RevengeStampLazy';
import styles from './revenge.module.css';

/** Tokens whose stamp already thumped down this session (it only lands once). */
const stamped = new Set<string>();

/** Where the revenge raid starts: /raid opens the crew step on the rival with the token. */
export function revengeHref(raidId: string): string {
  return `/raid?revenge=${encodeURIComponent(raidId)}`;
}

/** The slip's words for a token as it stands. */
export function revengeCopy(e: Pick<RevengeEntry, 'status' | 'rivalName' | 'minutesLeft'>): { title: string; line: string; left: string | null } {
  switch (e.status) {
    case 'ready':
      return {
        title: `Revenge on ${e.rivalName}`,
        line: "It's on the house: no energy, and their shutters can't keep you out.",
        left: `${durationLabel(e.minutesLeft)} left`,
      };
    case 'used':
      return { title: 'Revenge taken', line: `You paid ${e.rivalName} back. Call it square.`, left: null };
    case 'expired':
      return { title: 'That grudge has gone cold', line: 'A revenge raid keeps for a day. Quicker paws next time.', left: null };
  }
}

export interface RevengeSlipProps {
  entry: RevengeEntry;
  /** Buttons disable (a transaction is in flight). */
  disabled?: boolean;
  /** Heist school: the token is shown, but there is no raid to start (the slip says so instead). */
  practice?: boolean;
}

export function RevengeSlip({ entry, disabled, practice = false }: RevengeSlipProps): ReactElement {
  const reducedMotion = useGame(selectReducedMotion);
  const id = useId();
  const copy = revengeCopy(entry);
  // A fresh grudge thumps the stamp down once; after that (or once used) it just sits there.
  const [animate] = useState(() => {
    const fresh = entry.status === 'ready' && !stamped.has(entry.raidId);
    stamped.add(entry.raidId);
    return fresh;
  });

  return (
    <section className={styles.revenge} data-status={entry.status} aria-labelledby={id} data-testid="revenge-slip">
      <div className={styles.stampBox} aria-hidden>
        {entry.status === 'expired' ? (
          <span className={styles.stampStill} data-status="expired">
            COLD
          </span>
        ) : (
          <RevengeStampLazy animate={animate} reducedMotion={reducedMotion} />
        )}
      </div>
      <div className={styles.revengeText}>
        <h3 id={id} className={styles.revengeTitle}>
          {copy.title}
        </h3>
        <p className={styles.revengeLine}>{copy.line}</p>
        {copy.left ? (
          <p className={styles.revengeLine} data-testid="revenge-countdown">
            <span className={styles.countdown}>{copy.left}</span> <span className="sr-only">of game time</span>
          </p>
        ) : null}
        {practice && entry.status === 'ready' ? (
          <p className={styles.revengeLine} data-testid="revenge-practice">
            Practice grudge: the real ones come pinned to your raid reports.
          </p>
        ) : null}
      </div>
      {entry.status === 'ready' && !practice ? (
        <div className={styles.revengeActions}>
          <HudButton variant="danger" sound="confirm" icon={<PlayIcon />} href={revengeHref(entry.raidId)} disabled={disabled} testId="revenge-go">
            Take revenge
          </HudButton>
        </div>
      ) : null}
    </section>
  );
}

export default RevengeSlip;
