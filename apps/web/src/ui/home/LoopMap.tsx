'use client';
// Home loop ring (prototype `ringSVG` + `vLoop`): 6 linked nodes around "while you're offline",
// the current phase highlighted, an ordered list on narrow screens, and the demo checklist.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { MouseEvent, ReactElement } from 'react';
import { CHECKLIST, type LoopPhase } from '@/client/GameClient';
import { LOOP_CORE, LOOP_NODES } from '@/copy';
import { useGame, useGameReady } from '@/store/useGame';
import { CheckIcon } from '@/ui/common';
import { PadlockIcon } from '@/ui/icons';
import styles from './home.module.css';

const CX = 360;
const CY = 210;
const RX = 250;
const RY = 150;
const ANGLES = [-90, -30, 30, 90, 150, 210] as const;
const P = (deg: number): [number, number] => [CX + RX * Math.cos((deg * Math.PI) / 180), CY + RY * Math.sin((deg * Math.PI) / 180)];
const f = (n: number) => n.toFixed(1);

function Ring({ phase }: { phase: LoopPhase | null }): ReactElement {
  const router = useRouter();
  const go = (href: string) => (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    router.push(href);
  };
  return (
    <svg className={styles.ringSvg} viewBox="0 0 720 420" role="list" aria-label="The game loop, step by step">
      <defs>
        <marker id="loop-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M0 0L10 5L0 10z" className={styles.mk} />
        </marker>
      </defs>
      <g aria-hidden>
        {ANGLES.map((a, i) => {
          const [x1, y1] = P(a + 20);
          const [x2, y2] = P((ANGLES[(i + 1) % 6] ?? -90) - 20);
          return <path key={a} className={styles.arc} d={`M${f(x1)} ${f(y1)}A${RX} ${RY} 0 0 1 ${f(x2)} ${f(y2)}`} markerEnd="url(#loop-arrow)" />;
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
        <path className={styles.away} d="M360 150V92" markerEnd="url(#loop-arrow)" />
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
              // Named by its visible words first (WCAG 2.5.3 label in name), then a hidden "(step n of 6)".
              aria-labelledby={`loop-${n.phase}-text loop-${n.phase}-step`}
              aria-current={on ? 'step' : undefined}
            >
              <rect className={styles.focus} x={x - 74} y={y - 33} width="148" height="66" rx="33" />
              <rect className={styles.pillShadow} x={x - 66} y={y - 22} width="132" height="50" rx="25" />
              <rect className={styles.pill} x={x - 66} y={y - 25} width="132" height="50" rx="25" />
              {/* One <text>, two lines: the space between the tspans keeps the words apart in the name. */}
              <text id={`loop-${n.phase}-text`}>
                <tspan x={x} y={y - 3} className={styles.nodeTitle}>
                  {n.title}
                </tspan>{' '}
                <tspan x={x} y={y + 15} className={styles.nodeSub}>
                  {n.sub}
                </tspan>
              </text>
              <text id={`loop-${n.phase}-step`} display="none">
                {`(step ${i + 1} of 6${on ? ', you are here' : ''})`}
              </text>
              {on ? <path className={styles.here} d={`M${x - 8} ${y - 42}h16l-8 10z`} /> : null}
            </a>
          </g>
        );
      })}
    </svg>
  );
}

export function LoopMap(): ReactElement {
  const ready = useGameReady();
  const s = useGame((g) => g.state);
  const state = ready ? s : null;
  const phase = state?.phase ?? null;
  const doneCount = state ? CHECKLIST.filter((c) => state.checklist[c.key]).length : 0;

  return (
    <section className={styles.loopwrap} aria-labelledby="loop-title">
      <div>
        <h2 id="loop-title">The loop: hide a burrow, raid sleeping ones</h2>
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
      <section className={`card ${styles.play}`} aria-labelledby="play-title">
        <h3 id="play-title">Play the loop</h3>
        <p className="muted">The highlighted step follows what you are doing. Tick these off for a full demo run.</p>
        <ul className={styles.check} data-testid="checklist">
          {CHECKLIST.map((c) => {
            const done = !!state?.checklist[c.key];
            return (
              <li key={c.key} data-done={done || undefined} data-key={c.key}>
                <span className={styles.ck}>{done ? <CheckIcon size={16} /> : null}</span>
                <span>
                  {c.label}
                  {done ? <span className="sr-only"> (done)</span> : null}
                </span>
              </li>
            );
          })}
        </ul>
        <p className={styles.progress} aria-live="polite">
          {state ? (doneCount === CHECKLIST.length ? 'All done. Nice burrowing!' : `${doneCount} of ${CHECKLIST.length} done`) : ' '}
        </p>
        <Link prefetch={false} href="/burrow" className="btn">
          Start: rig your burrow
        </Link>
      </section>
    </section>
  );
}
