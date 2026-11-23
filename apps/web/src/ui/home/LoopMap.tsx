'use client';
// The game loop (prototype `ringSVG` + `vLoop`), two ways:
//  - LoopRing: 6 linked nodes around "while you're offline", the current phase highlighted, an
//    ordered list on narrow screens. Lives in the "How it works" sheet.
//  - LoopStepper: the same 6 steps as stops on a subway line on the home HUD (Missions panel).
// Both name each link by its visible words first (WCAG 2.5.3), then a hidden "(step n of 6)".
import Link from 'next/link';
import { useId, type CSSProperties, type MouseEvent, type ReactElement } from 'react';
import type { LoopPhase } from '@/client/GameClient';
import { LOOP_CORE, LOOP_NODES } from '@/copy';
import { PadlockIcon } from '@/ui/icons';
import { navigate } from '@/ui/kit';
import styles from './loop.module.css';

const CX = 360;
const CY = 210;
const RX = 250;
const RY = 150;
const ANGLES = [-90, -30, 30, 90, 150, 210] as const;
const P = (deg: number): [number, number] => [CX + RX * Math.cos((deg * Math.PI) / 180), CY + RY * Math.sin((deg * Math.PI) / 180)];
const f = (n: number) => n.toFixed(1);

const stepText = (i: number, on: boolean) => `(step ${i + 1} of 6${on ? ', you are here' : ''})`;

/** SVG <a> is not a next/link: route it through the kit so the shutter veil plays. */
const go = (href: string) => (e: MouseEvent) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  navigate(href);
};

function Ring({ phase }: { phase: LoopPhase | null }): ReactElement {
  const id = useId();
  return (
    <svg className={styles.ringSvg} viewBox="0 0 720 420" role="list" aria-label="The game loop, step by step">
      <defs>
        <marker id={`${id}-arrow`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M0 0L10 5L0 10z" className={styles.mk} />
        </marker>
      </defs>
      <g aria-hidden>
        {ANGLES.map((a, i) => {
          const [x1, y1] = P(a + 20);
          const [x2, y2] = P((ANGLES[(i + 1) % 6] ?? -90) - 20);
          return (
            <path
              key={a}
              className={styles.arc}
              d={`M${f(x1)} ${f(y1)}A${RX} ${RY} 0 0 1 ${f(x2)} ${f(y2)}`}
              markerEnd={`url(#${id}-arrow)`}
              style={{ '--i': i } as CSSProperties}
            />
          );
        })}
        <g className={styles.core}>
          <rect x="204" y="152" width="312" height="124" rx="22" />
          <text x="360" y="190" className={styles.coreTitle}>
            {LOOP_CORE.title}
          </text>
          {LOOP_CORE.lines.map((l, i) => (
            <text key={l} x="360" y={214 + i * 20} className={styles.coreLine}>
              {l}
            </text>
          ))}
          <g transform="translate(216 160)">
            <PadlockIcon size={26} />
          </g>
        </g>
        <path className={styles.away} d="M360 150V92" markerEnd={`url(#${id}-arrow)`} />
      </g>
      {LOOP_NODES.map((n, i) => {
        const [x, y] = P(ANGLES[i] ?? 0);
        const on = phase === n.phase;
        return (
          <g key={n.phase} role="listitem">
            <a
              href={n.href}
              onClick={go(n.href)}
              className={styles.node}
              data-on={on || undefined}
              aria-labelledby={`${id}-${n.phase}-text ${id}-${n.phase}-step`}
              aria-current={on ? 'step' : undefined}
            >
              <rect className={styles.focus} x={x - 74} y={y - 33} width="148" height="66" rx="33" />
              <rect className={styles.pillShadow} x={x - 66} y={y - 22} width="132" height="50" rx="25" />
              <rect className={styles.pill} x={x - 66} y={y - 25} width="132" height="50" rx="25" />
              {/* One <text>, two lines: the space between the tspans keeps the words apart in the name. */}
              <text id={`${id}-${n.phase}-text`}>
                <tspan x={x} y={y - 3} className={styles.nodeTitle}>
                  {n.title}
                </tspan>{' '}
                <tspan x={x} y={y + 15} className={styles.nodeSub}>
                  {n.sub}
                </tspan>
              </text>
              <text id={`${id}-${n.phase}-step`} display="none">
                {stepText(i, on)}
              </text>
              {on ? <path className={styles.here} d={`M${x - 8} ${y - 42}h16l-8 10z`} /> : null}
            </a>
          </g>
        );
      })}
    </svg>
  );
}

/** The full loop diagram (ring on wide screens, an ordered list on narrow ones). */
export function LoopRing({ phase }: { phase: LoopPhase | null }): ReactElement {
  return (
    <div className={styles.loop}>
      <div className={styles.ring}>
        <Ring phase={phase} />
      </div>
      <ol className={styles.ringlist}>
        {LOOP_NODES.map((n) => (
          <li key={n.phase} data-on={phase === n.phase || undefined}>
            <Link prefetch={false} href={n.href} aria-current={phase === n.phase ? 'step' : undefined}>
              {n.title}
            </Link>
            : {n.sub}
            {phase === n.phase ? <span className={styles.youAreHere}> · you are here</span> : null}
          </li>
        ))}
        <li className={styles.coreItem}>{LOOP_CORE.sentence}</li>
      </ol>
    </div>
  );
}

/**
 * The 6 loop steps as stops on a straight subway line (home Missions panel). The current stop glows and
 * carries a "you are here" pin; the track up to it reads as travelled.
 */
export function LoopStepper({ phase, className }: { phase: LoopPhase | null; className?: string }): ReactElement {
  const id = useId();
  const at = LOOP_NODES.findIndex((n) => n.phase === phase);
  return (
    <ol className={className ? `${styles.stepper} ${className}` : styles.stepper} aria-label="Where you are in the loop">
      {LOOP_NODES.map((n, i) => {
        const on = i === at;
        return (
          <li key={n.phase} className={styles.step} data-on={on || undefined} data-past={at >= 0 && i < at ? '' : undefined} style={{ '--i': i } as CSSProperties}>
            <Link
              prefetch={false}
              href={n.href}
              className={styles.stepLink}
              aria-labelledby={`${id}-${n.phase}-t ${id}-${n.phase}-s`}
              aria-current={on ? 'step' : undefined}
            >
              <span className={styles.stepNum} aria-hidden>
                {i + 1}
              </span>
              <span id={`${id}-${n.phase}-t`} className={styles.stepText}>
                <span className={styles.stepTitle}>{n.title}</span> <span className={styles.stepSub}>{n.sub}</span>
              </span>
              <span id={`${id}-${n.phase}-s`} hidden>
                {stepText(i, on)}
              </span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
