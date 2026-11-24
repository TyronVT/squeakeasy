'use client';
import type { ReactElement } from 'react';
import { css } from '@/art/tokens';
import type { WhiskerCounterProps } from '@/art/v2/contracts';
import { canSpend, whiskerLabel, whiskerStrands, type StrandKind } from './logic';
import { INK } from './svg';
import styles from './uiKitV2.module.css';

/** Snout box (left) and the whisker fan's height, px. */
const SNOUT_W = 30;
const H = 40;
const NOSE_Y = H / 2;

/** Strand i of n fans out from the nose: top to bottom, gently drooping; a regrowing one is a short stub. */
function strandGeom(i: number, n: number, len: number, kind: StrandKind): { d: string; tip: [number, number] } {
  const gap = Math.min(9.5, 32 / Math.max(1, n - 1));
  const sx = SNOUT_W + 1;
  const sy = NOSE_Y + (i - (n - 1) / 2) * 1.6;
  const ex = sx + (kind === 'empty' ? len * 0.3 : len);
  const ey = NOSE_Y + (i - (n - 1) / 2) * gap * (kind === 'empty' ? 0.3 : 1);
  const cx = (sx + ex) / 2;
  const cy = (sy + ey) / 2 - (kind === 'empty' ? 1 : 4);
  const r = (v: number) => Math.round(v * 10) / 10;
  return { d: `M${r(sx)} ${r(sy)}Q${r(cx)} ${r(cy)} ${r(ex)} ${r(ey)}`, tip: [r(ex), r(ey)] };
}

/**
 * Whiskers as strands fanning from a mouse's snout, in a tin lid. `spend` previews the cost of the
 * chosen question: those strands turn dashed and twitch; ones the question needs but you lack show
 * as dashed red ghosts, and the label says "not enough". Regrowing whiskers are short stubs.
 */
export function WhiskerCounter({ have, max, spend = 0 }: WhiskerCounterProps): ReactElement {
  const strands = whiskerStrands(have, max, spend);
  const label = whiskerLabel(have, max, spend);
  const short = !canSpend(Math.min(have, max), spend);
  const len = 18 + 9 * Math.max(1, strands.length);
  const w = SNOUT_W + len + 6;
  return (
    <div className={styles.whiskers} role="img" aria-label={label} title={label} data-short={short ? '' : undefined}>
      <svg className={styles.strands} width={w} height={H} viewBox={`0 0 ${w} ${H}`} aria-hidden focusable={false}>
        {/* Snout in profile, facing right: fur muzzle, ear, eye, pink nose. */}
        <circle cx="9" cy="9.5" r="6" fill={css('mouseFurShade')} stroke={INK} strokeWidth="2.2" />
        <circle cx="9" cy="9.8" r="3" fill={css('mouseEar')} />
        <path d="M2.5 11.5C10 9 21 13.4 28.6 18.6c1.4 1 1.4 2.8 0 3.6C21 26.8 10 30 2.5 28Z" fill={css('mouseFur')} stroke={INK} strokeWidth="2.2" strokeLinejoin="round" />
        <circle cx="13.6" cy="16.4" r="1.7" fill={css('pupil')} />
        <circle cx="29.6" cy="20.4" r="3.2" fill={css('mouseNose')} stroke={INK} strokeWidth="1.8" />
        {strands.map((kind, i) => {
          const g = strandGeom(i, strands.length, len, kind);
          return (
            <g key={`${i}-${kind}`} className={styles.strand} data-kind={kind} style={{ transformOrigin: `${SNOUT_W + 1}px ${NOSE_Y}px` }}>
              <path d={g.d} />
              {kind === 'have' ? <circle cx={g.tip[0]} cy={g.tip[1]} r="1.5" /> : null}
              {kind === 'spend' || kind === 'short' ? <circle cx={g.tip[0]} cy={g.tip[1]} r="2.2" className={styles.strandTip} /> : null}
            </g>
          );
        })}
      </svg>
      <span className={styles.whiskerNum} aria-hidden>
        {Math.min(Math.max(0, Math.floor(have)), Math.max(0, Math.floor(max)))}/{Math.max(0, Math.floor(max))}
      </span>
    </div>
  );
}
