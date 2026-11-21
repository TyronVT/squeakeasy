'use client';
// Player plate (Arknights level plate / Bloons avatar): the mascot in a trophy ring that fills
// toward the next league, the league in big type, the burrow name and the trophy count.
// Decorative copy of numbers the ResourceBar already carries, so no test ids here.
import type { ReactElement } from 'react';
import { leagueFor } from '@squeakeasy/rules';
import { MascotMark } from '@/ui/Wordmark';
import { TrophyIcon } from '@/ui/icons';
import { useHudState } from './useHudState';
import styles from './hud.module.css';

/** League floors (packages/rules `leagueFor`): Bronze < 150 ≤ Silver < 300 ≤ Gold < 500 ≤ Crystal. */
const FLOORS = [0, 150, 300, 500] as const;

function leagueProgress(trophies: number): { frac: number; next: number | null } {
  let i = FLOORS.length - 1;
  while (i > 0 && trophies < FLOORS[i]!) i--;
  const lo = FLOORS[i]!;
  const hi = FLOORS[i + 1];
  if (hi == null) return { frac: 1, next: null };
  return { frac: Math.max(0, Math.min(1, (trophies - lo) / (hi - lo))), next: hi };
}

export interface PlayerPlateProps {
  className?: string;
}

export function PlayerPlate({ className }: PlayerPlateProps): ReactElement {
  const s = useHudState();
  const trophies = s?.trophies ?? 0;
  const { frac, next } = leagueProgress(trophies);
  const league = s ? leagueFor(trophies) : '…';
  const r = 30;
  const c = 2 * Math.PI * r;
  return (
    <div className={className ? `${styles.plate} ${className}` : styles.plate} role="group" aria-label="Player">
      <span className={styles.avatar} aria-hidden>
        <svg className={styles.ring} viewBox="0 0 72 72" width="72" height="72">
          <circle cx="36" cy="36" r={r} fill="none" stroke="rgba(251,244,230,0.18)" strokeWidth="6" />
          <circle
            cx="36"
            cy="36"
            r={r}
            fill="none"
            stroke="var(--glow)"
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={`${c * frac} ${c}`}
            transform="rotate(-90 36 36)"
            className={styles.ringFill}
          />
        </svg>
        <span className={styles.avatarFace}>
          <MascotMark size={46} />
        </span>
      </span>
      <span className={styles.plateText}>
        <span className={styles.plateLeague}>
          {league}
          <span className={styles.plateLeagueWord}> league</span>
        </span>
        <span className={styles.plateName}>{s?.name ?? 'Your burrow'}</span>
        <span className={styles.plateTrophies}>
          <TrophyIcon size={18} />
          <span>
            {trophies.toLocaleString('en-US')}
            {next != null ? <span className={styles.plateNext}> / {next} to next league</span> : null}
          </span>
        </span>
      </span>
    </div>
  );
}
