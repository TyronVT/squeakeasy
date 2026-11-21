import type { ReactElement } from 'react';
import { css } from '@/art/tokens';
import styles from './misc.module.css';

export interface LoadingMiceProps {
  /** Visible caption under the mouse, e.g. "Digging to the raid". */
  label?: string;
  /** Pixel width of the drawing (height is 3/4 of it). */
  size?: number;
  /**
   * Caption colour: `auto` follows the theme's page text (default: for the page / glass / stage chrome),
   * `ink` for paper surfaces, `paper` for surfaces that stay dark in both themes.
   */
  tone?: 'auto' | 'paper' | 'ink';
  /** Announce the label politely (role="status"). Off when a parent already announces. */
  live?: boolean;
  className?: string;
}

const O = css('outline');

/**
 * A miner mouse swinging a pickaxe at a rock, chips flying (inline SVG + CSS loop; static under
 * reduced motion by the global kill switch). Procedural art from the SPEC §7.2 tokens.
 */
export function LoadingMice({ label, size = 120, tone = 'auto', live = false, className }: LoadingMiceProps): ReactElement {
  return (
    <span
      className={className ? `${styles.mice} ${className}` : styles.mice}
      data-tone={tone}
      role={live ? 'status' : undefined}
      aria-live={live ? 'polite' : undefined}
    >
      <svg className={styles.miceArt} width={size} height={size * 0.75} viewBox="0 0 120 90" aria-hidden focusable={false}>
        {/* tunnel floor */}
        <path d="M2 72c18-4 40-5 60-4s40 3 56 1v19H2Z" fill={css('soil2')} />
        <path d="M2 72c18-4 40-5 60-4s40 3 56 1" fill="none" stroke={O} strokeWidth="3" strokeLinecap="round" />
        <circle cx="20" cy="80" r="2" fill={css('soil3')} />
        <circle cx="52" cy="84" r="1.6" fill={css('soil3')} />
        <circle cx="100" cy="82" r="2.2" fill={css('soil3')} />
        {/* the rock being dug */}
        <g className={styles.miceRock}>
          <path d="M86 70 89 56l9-6 11 3 6 10-1 8Z" fill={css('pebble')} stroke={O} strokeWidth="3" strokeLinejoin="round" />
          <path d="M97 55l-2 7 5 4" fill="none" stroke={O} strokeWidth="2" strokeLinecap="round" className={styles.miceCrack} />
          <path d="M92 58l3-3" stroke={css('uiPaper')} strokeWidth="2" strokeLinecap="round" opacity="0.6" />
        </g>
        {/* chips */}
        <circle className={`${styles.miceChip} ${styles.c1}`} cx="90" cy="58" r="2.6" fill={css('pebble')} stroke={O} strokeWidth="1.5" />
        <circle className={`${styles.miceChip} ${styles.c2}`} cx="91" cy="60" r="2" fill={css('soil1')} stroke={O} strokeWidth="1.5" />
        <circle className={`${styles.miceChip} ${styles.c3}`} cx="89" cy="62" r="1.8" fill={css('pebble')} stroke={O} strokeWidth="1.5" />
        <g className={styles.miceBody}>
          {/* tail */}
          <path d="M28 62c-10 2-16-3-14-9s9-4 8 1" fill="none" stroke={O} strokeWidth="5" strokeLinecap="round" />
          <path d="M28 62c-10 2-16-3-14-9s9-4 8 1" fill="none" stroke={css('mouseEar')} strokeWidth="2.2" strokeLinecap="round" />
          {/* body + feet */}
          <ellipse cx="38" cy="69" rx="6" ry="3.5" fill={css('mouseFurShade')} stroke={O} strokeWidth="2.5" />
          <ellipse cx="54" cy="69" rx="6" ry="3.5" fill={css('mouseFurShade')} stroke={O} strokeWidth="2.5" />
          <ellipse cx="45" cy="57" rx="18" ry="14" fill={css('mouseFur')} stroke={O} strokeWidth="3" />
          <ellipse cx="44" cy="61" rx="9" ry="6" fill={css('uiPaper')} opacity="0.7" />
          {/* head */}
          <circle cx="56" cy="27" r="7.5" fill={css('mouseFur')} stroke={O} strokeWidth="3" />
          <circle cx="56" cy="27" r="3.8" fill={css('mouseEar')} />
          <ellipse cx="64" cy="41" rx="13" ry="12" fill={css('mouseFur')} stroke={O} strokeWidth="3" />
          {/* miner's helmet with a lantern */}
          <path d="M51.5 34.5a13 11 0 0 1 25 0Z" fill={css('soil3')} stroke={O} strokeWidth="2.6" strokeLinejoin="round" />
          <circle cx="73" cy="31" r="3.2" fill={css('lantern')} stroke={O} strokeWidth="2" className={styles.miceLamp} />
          <ellipse cx="69" cy="41" rx="2.6" ry="3.2" fill={css('eyeWhite')} />
          <circle cx="70" cy="42" r="1.7" fill={css('pupil')} />
          <circle cx="70.6" cy="41.2" r="0.6" fill={css('eyeWhite')} />
          <circle cx="77" cy="45" r="2.2" fill={css('mouseNose')} stroke={O} strokeWidth="1.5" />
          <path d="M70 49q3 2 6 0" fill="none" stroke={O} strokeWidth="1.6" strokeLinecap="round" />
        </g>
        {/* arm + pickaxe: swings around the shoulder */}
        <g className={styles.miceSwing}>
          <path d="M58 54 86 36" stroke={O} strokeWidth="6" strokeLinecap="round" />
          <path d="M58 54 86 36" stroke={css('root')} strokeWidth="2.6" strokeLinecap="round" />
          <path d="M79.5 26.5Q91 31 92.5 46" fill="none" stroke={O} strokeWidth="7.5" strokeLinecap="round" />
          <path d="M79.5 26.5Q91 31 92.5 46" fill="none" stroke={css('trapMetal')} strokeWidth="3.6" strokeLinecap="round" />
          <ellipse cx="66" cy="49" rx="5" ry="4" fill={css('mouseFur')} stroke={O} strokeWidth="2.5" />
        </g>
      </svg>
      {label ? (
        <span className={styles.miceLabel}>
          {label}
          <span className={styles.miceDots} aria-hidden>
            <i>.</i>
            <i>.</i>
            <i>.</i>
          </span>
        </span>
      ) : null}
    </span>
  );
}
