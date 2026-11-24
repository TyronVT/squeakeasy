'use client';
import { useEffect, useRef, useState, type CSSProperties, type ReactElement, type ReactNode } from 'react';
import { defenderTrophyDelta } from '@squeakeasy/rules';
import { css } from '@/art/tokens';
import { sfx } from '@/audio/sfx';
import { matchupLine } from '@/replay/a11yLog';
import type { ReplayPlan } from '@/replay/types';
import { useRescueFocus } from '@/ui/common/useRescueFocus';
import { CoinIcon, TrophyIcon } from '@/ui/icons';
import { motionReduced, shake, useCountUp } from '@/ui/kit';
import styles from './replay.module.css';

export interface ResultCardProps {
  plan: ReplayPlan;
  className?: string;
  /** Raider only: split the gold into "from pantry" and "from vault" (the /raid result). */
  breakdown?: boolean;
  /** Raider only: gold that didn't fit your pantry and spilled into your vault. */
  spill?: number;
  /**
   * `card` (default): a paper HUD card. `splash`: the full-screen victory / defeat splash (a huge
   * slammed-in banner word, light rays, stars popping in one by one, screen shake on impact).
   */
  variant?: 'card' | 'splash';
  /** Extra lines and actions under the stats (notes, buttons). */
  children?: ReactNode;
}

/** When the banner word lands and the first star pops (ms; matches replay.module.css). */
const SLAM_MS = 380;
const STAR0_MS = 640;
const STAR_GAP_MS = 280;

function Star({ filled, i }: { filled: boolean; i: number }): ReactElement {
  return (
    <span className={styles.star} data-filled={filled ? '' : undefined} style={{ '--i': i } as CSSProperties}>
      <svg viewBox="0 0 32 32" aria-hidden focusable={false}>
        <path
          d="M16 3.2l3.9 8 8.8 1.2-6.4 6.1 1.6 8.7L16 23l-7.9 4.2 1.6-8.7-6.4-6.1 8.8-1.2z"
          fill={filled ? css('vaultGold') : 'none'}
          stroke={css('outline')}
          strokeWidth={2.5}
          strokeLinejoin="round"
          strokeDasharray={filled ? undefined : '3 2.5'}
        />
        {filled ? <path d="M11.5 11.5l2.4-.4" stroke={css('vaultLight')} strokeWidth="2" strokeLinecap="round" /> : null}
      </svg>
      {filled ? <span className={styles.starRing} aria-hidden /> : null}
    </span>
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

/** The splash's banner word (decorative; the <h2> carries the story). */
function bannerFor(plan: ReplayPlan): { word: string; mood: 'win' | 'big' | 'lose' } {
  const { outcome, perspective } = plan.input;
  if (perspective === 'defender') return outcome.vaulted ? { word: 'Breached', mood: 'lose' } : { word: 'Defended!', mood: 'win' };
  if (outcome.stars >= 3) return { word: 'Flawless!', mood: 'big' };
  if (outcome.stars >= 1) return { word: 'Victory!', mood: 'win' };
  return { word: 'Defeat', mood: 'lose' };
}

/** Counts up from 0 to `value` after `delay` ms (straight to the value under reduced motion). */
function useRollIn(value: number, delay: number): number {
  const [target, setTarget] = useState(() => (motionReduced() ? value : 0));
  useEffect(() => {
    if (motionReduced()) {
      setTarget(value);
      return;
    }
    const t = window.setTimeout(() => setTarget(value), delay);
    return () => window.clearTimeout(t);
  }, [value, delay]);
  return useCountUp(target, 900);
}

/** End-of-replay summary (SPEC §6 /raid): stars, gold looted and the trophy change. */
export function ResultCard({ plan, className, breakdown = false, spill = 0, variant = 'card', children }: ResultCardProps): ReactElement {
  const { outcome, perspective } = plan.input;
  const { title, line } = story(plan);
  const matchups = matchupLine(plan);
  const splash = variant === 'splash';
  const banner = bannerFor(plan);
  // `outcome.trophyDelta` is the raider's; the defender sees their own side of it, as the client
  // reported it (dev scenarios without a report fall back to the rules' table).
  const trophies = perspective === 'defender' ? (plan.input.defenderTrophyDelta ?? defenderTrophyDelta(outcome.stars)) : outcome.trophyDelta;
  const sign = trophies > 0 ? '+' : trophies < 0 ? '−' : '';
  const statsAt = STAR0_MS + STAR_GAP_MS * 3;
  const store = useRollIn(outcome.storeLoot, statsAt);
  const vault = useRollIn(outcome.vaultLoot, statsAt + 120);
  const total = useRollIn(plan.totalLoot, statsAt);
  const troph = useRollIn(Math.abs(trophies), statsAt + 240);
  // Skip disables itself as the replay ends: land focus on the result.
  const ref = useRef<HTMLElement>(null);
  useRescueFocus(ref, true);

  // Impact: the banner slams in, then each earned star lands with a thump (no-ops under reduced motion).
  useEffect(() => {
    if (motionReduced()) return;
    const timers: number[] = [];
    const el = ref.current;
    if (splash) timers.push(window.setTimeout(() => shake(el, banner.mood === 'lose' ? 7 : 12), SLAM_MS));
    for (let i = 0; i < outcome.stars; i++) {
      timers.push(
        window.setTimeout(() => {
          sfx.play('coin', { rate: 1 + i * 0.14, volume: 0.6 });
          if (splash) shake(el, 3 + i * 1.5);
        }, STAR0_MS + i * STAR_GAP_MS),
      );
    }
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [splash, banner.mood, outcome.stars]);

  return (
    <section
      ref={ref}
      tabIndex={-1}
      className={[styles.card, splash ? styles.splash : '', className].filter(Boolean).join(' ')}
      aria-labelledby="result-card-title"
      aria-describedby="result-card-line"
      data-testid="result-card"
      data-mood={banner.mood}
      data-variant={variant}
    >
      {splash ? (
        <div className={styles.banner} aria-hidden>
          <span className={styles.rays} />
          <span className={styles.bannerWord} data-text={banner.word}>
            {banner.word}
          </span>
        </div>
      ) : null}
      <h2 id="result-card-title" className={styles.cardTitle}>
        {title}
      </h2>
      <div className={styles.stars} role="img" aria-label={`${outcome.stars} of 3 stars`}>
        {[0, 1, 2].map((i) => (
          <Star key={i} i={i} filled={i < outcome.stars} />
        ))}
        <span className={styles.starsText} aria-hidden>
          {outcome.stars}/3
        </span>
      </div>
      {/* Read with the title when the card takes focus at the end of the replay. */}
      <p id="result-card-line" className={styles.cardLine}>
        {line}
      </p>
      <ul className={styles.stats}>
        {breakdown && perspective !== 'defender' ? (
          <>
            <li className={styles.stat}>
              <CoinIcon size={24} /> <b className={styles.loot}>+{store.toLocaleString('en-US')}</b> from the pantry
            </li>
            <li className={styles.stat}>
              <CoinIcon size={24} /> <b className={styles.loot}>+{vault.toLocaleString('en-US')}</b> from the vault
            </li>
          </>
        ) : (
          <li className={styles.stat}>
            <CoinIcon size={24} /> <b className={styles.loot}>{gold(total)}</b> {perspective === 'defender' ? 'lost' : 'looted'}
          </li>
        )}
        <li className={`${styles.stat} ${trophies >= 0 ? styles.good : styles.bad}`}>
          <TrophyIcon size={24} />{' '}
          <b>
            {sign}
            {troph}
          </b>{' '}
          {Math.abs(trophies) === 1 ? 'trophy' : 'trophies'}
        </li>
      </ul>
      {matchups ? (
        <p className={styles.cardNote} data-testid="result-matchups">
          {matchups}
        </p>
      ) : null}
      {spill > 0 && <p className={styles.cardNote}>Pantry full: {gold(spill)} spilled into your vault.</p>}
      {children ? <div className={styles.cardExtra}>{children}</div> : null}
    </section>
  );
}

export default ResultCard;
