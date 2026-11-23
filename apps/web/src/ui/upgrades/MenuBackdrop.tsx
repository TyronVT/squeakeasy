// Decorative backdrops for the overlay menus (docs/ui-revision.md "Menu screens"): pure CSS + inline
// SVG, so they cost nothing to load and blur nicely under ScreenFrame's dim layer. The workshop
// has turning cogs, a forge glow and rising embers; the ledger has a conveyor of chained blocks
// and falling cipher bits (teal is fine here: it is encryption imagery, SPEC §7.2).
// Low power hides the moving layers; reduced motion freezes them (globals.css kill switch).
import type { CSSProperties, ReactElement } from 'react';
import { css } from '@/art/tokens';
import { LedgerCrew } from '@/ui/scenes/LedgerCrew';
import { WorkshopCrew } from '@/ui/scenes/WorkshopCrew';
import styles from './menu.module.css';

/** A cog outline: `teeth` trapezoid teeth between radii `r1` (root) and `r2` (tip), hub hole `r0`. */
export function gearPath(teeth: number, r1: number, r2: number, r0: number): string {
  const step = (Math.PI * 2) / teeth;
  const pts: string[] = [];
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    const at = (r: number, t: number) => `${(Math.cos(t) * r).toFixed(2)} ${(Math.sin(t) * r).toFixed(2)}`;
    pts.push(at(r1, a), at(r2, a + step * 0.18), at(r2, a + step * 0.48), at(r1, a + step * 0.66));
  }
  const ring = `M${pts.join(' L')} Z`;
  const hole = `M${r0} 0 A${r0} ${r0} 0 1 0 ${-r0} 0 A${r0} ${r0} 0 1 0 ${r0} 0 Z`;
  return `${ring} ${hole}`;
}

function Cog({ teeth, r, className, style }: { teeth: number; r: number; className: string; style?: CSSProperties }): ReactElement {
  const d = gearPath(teeth, r * 0.82, r, r * 0.26);
  const v = r + 6;
  return (
    <svg className={className} style={style} viewBox={`${-v} ${-v} ${v * 2} ${v * 2}`} aria-hidden focusable={false}>
      <path d={d} fill={css('soil2')} fillRule="evenodd" stroke={css('outline')} strokeWidth={5} strokeLinejoin="round" />
      <path d={d} fill="none" stroke={css('lantern')} strokeWidth={2} strokeLinejoin="round" opacity={0.35} transform="translate(-2 -2)" />
      <circle r={r * 0.56} fill="none" stroke={css('soil1')} strokeWidth={r * 0.08} opacity={0.8} />
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const a = (i / 6) * Math.PI * 2;
        return <circle key={i} cx={Math.cos(a) * r * 0.42} cy={Math.sin(a) * r * 0.42} r={r * 0.07} fill={css('outline')} />;
      })}
    </svg>
  );
}

export function MenuBackdrop({ kind }: { kind: 'workshop' | 'ledger' }): ReactElement {
  return (
    <div className={styles.bd} data-kind={kind} aria-hidden>
      {kind === 'workshop' ? (
        <>
          <span className={styles.forge} />
          <Cog teeth={14} r={180} className={`${styles.cog} ${styles.cogA}`} />
          <Cog teeth={10} r={110} className={`${styles.cog} ${styles.cogB}`} />
          <Cog teeth={18} r={230} className={`${styles.cog} ${styles.cogC}`} />
          <span className={styles.embers} />
          <span className={`${styles.embers} ${styles.embers2}`} />
          <WorkshopCrew />
        </>
      ) : (
        <>
          <span className={styles.cipherGlow} />
          <span className={styles.rain} />
          <span className={`${styles.rain} ${styles.rain2}`} />
          <span className={styles.conveyor}>
            <span className={styles.blocks} />
          </span>
          <span className={`${styles.conveyor} ${styles.conveyor2}`}>
            <span className={styles.blocks} />
          </span>
          <LedgerCrew />
        </>
      )}
      <span className={styles.vignette} />
    </div>
  );
}
