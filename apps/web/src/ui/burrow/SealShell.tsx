'use client';
// A landed seal's finale on /burrow (SPEC §9.3): a cipher shell slowly closes over the board from
// its edges to the middle (a veil of hex glyphs behind a bright front, a rim tracing the frame),
// then a padlock clicks on in the centre and the shell fades back to the board's own fog.
// DOM only, cipher teal (these are encryption visuals). The glyphs are a fixed pattern: they say
// nothing about the layout. Reduced motion: the closed shell shows still (globals.css stops the
// animations), then the caller removes it.
import type { CSSProperties, ReactElement } from 'react';
import { hashSeed, rng } from '@/art/rng';
import { PadlockIcon } from '@/ui/icons';
import styles from './burrow.module.css';

/** When the padlock clicks on (ms from mount): the shell has just closed. Matches the CSS. */
export const SEAL_SHELL_LOCK_MS = 2400;
/** Whole effect (ms from mount); the caller unmounts it then. Matches the CSS. */
export const SEAL_SHELL_MS = 4100;

const ROWS = 10;
const PAIRS = 44;

/** Rows of hex pairs, deterministic (the same every seal). */
export function shellRows(): string[] {
  return Array.from({ length: ROWS }, (_, row) => {
    const r = rng(hashSeed(`shell:${row}`));
    return Array.from({ length: PAIRS }, () => Math.floor(r() * 256).toString(16).padStart(2, '0')).join(' ');
  });
}

const GLYPH_ROWS = shellRows();

export function SealShell(): ReactElement {
  return (
    <span className={styles.shell} aria-hidden data-testid="seal-shell">
      <span className={styles.shellVeil}>
        {GLYPH_ROWS.map((text, i) => (
          <span key={i} className={styles.shellRow} style={{ '--row': i } as CSSProperties}>
            {text}
          </span>
        ))}
      </span>
      <span className={styles.shellFront} />
      <span className={styles.shellRim} />
      <span className={styles.shellLock}>
        <span className={styles.shellPulse} />
        <span className={styles.shellDisc}>
          <PadlockIcon size={46} />
        </span>
        <span className={styles.shellTag}>Sealed</span>
      </span>
    </span>
  );
}

export default SealShell;
