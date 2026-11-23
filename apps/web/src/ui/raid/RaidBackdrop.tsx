import type { ReactElement } from 'react';
import { RaidCrew } from '@/ui/scenes/RaidCrew';
import styles from './raid.module.css';

/**
 * The /raid war-room backdrop (decorative, CSS only): deep soil, a perspective map grid rolling
 * toward the viewer, a lantern glow on the left and a bandit-blue glow on the right, a slow scan
 * sweep, a giant faded "RAID" stamp and the squad
 * gearing up to charge a bandit camp (RaidCrew). Static under reduced motion (globals.css kill switch) and
 * stripped down in low power (`:root[data-power='low']`).
 */
export function RaidBackdrop(): ReactElement {
  return (
    <div className={styles.backdrop} aria-hidden>
      <span className={styles.bdGlow} />
      <span className={styles.bdFloor} />
      <span className={styles.bdSweep} />
      <span className={styles.bdStamp}>RAID</span>
      <span className={styles.bdHatch} />
      <span className={styles.bdVignette} />
      <RaidCrew />
    </div>
  );
}

/** Deterministic hex soup for the sealing overlay (no Math.random in render). */
const GLYPHS = Array.from({ length: 36 }, (_, i) => {
  const h = (Math.imul(i + 7, 2654435761) >>> 0).toString(16).padStart(8, '0');
  return {
    text: `0x${h.slice(0, 4)}`,
    left: (i * 37) % 100,
    top: (i * 53 + 11) % 100,
    delay: (i % 9) * 0.31,
    dur: 2.4 + (i % 5) * 0.5,
  };
});

/**
 * While raid() runs: the stage goes under a cipher-teal scrim (encryption visuals, SPEC §7.2)
 * with rolling scanlines and shimmering ciphertext, so the sealing reads as one cinematic beat.
 */
export function SealingVeil(): ReactElement {
  return (
    <div className={styles.veil} aria-hidden>
      <span className={styles.veilScan} />
      <span className={styles.veilGlyphs}>
        {GLYPHS.map((g, i) => (
          <i
            key={i}
            style={{ left: `${g.left}%`, top: `${g.top}%`, animationDelay: `${g.delay}s`, animationDuration: `${g.dur}s` }}
          >
            {g.text}
          </i>
        ))}
      </span>
    </div>
  );
}
