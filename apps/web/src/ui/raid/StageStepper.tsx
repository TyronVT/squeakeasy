'use client';
import { useRef, type CSSProperties, type ReactElement } from 'react';
import { useRescueFocus } from '@/ui/common/useRescueFocus';
import type { MockLatency, RaidStage } from '@/client/GameClient';
import { InfoTip, LoadingMice } from '@/ui/kit';
import { RAID_STEPS, stepIndex } from './raidCopy';
import styles from './raid.module.css';

export interface StageStepperProps {
  stage: RaidStage | null;
  latency: MockLatency;
}

function Mark({ state, n }: { state: 'done' | 'now' | 'todo'; n: number }): ReactElement {
  if (state === 'done') {
    // A boxed survey node, filled and ticked.
    return (
      <svg className={styles.stepMark} viewBox="0 0 28 28" aria-hidden focusable={false}>
        <rect x="1.5" y="1.5" width="25" height="25" rx="2.5" />
        <path d="M8 14.5l4 4 8-9" fill="none" />
      </svg>
    );
  }
  return (
    <span className={styles.stepMark} aria-hidden>
      {n}
      {state === 'now' ? (
        // Marching ants around the live node (static, but still drawn, under reduced motion).
        <svg className={styles.ants} viewBox="0 0 64 64" preserveAspectRatio="none" focusable={false}>
          <rect x="1.5" y="1.5" width="61" height="61" pathLength="100" />
        </svg>
      ) : null}
    </span>
  );
}

/**
 * The 4 phases of one raid transaction, driven by `raid()`'s `onProgress` (SPEC §5, §6), drawn as
 * a heist blueprint (docs/ui-revision.md "Shapes and materials"): a square drafting sheet with
 * registration crosshairs and a title block, a survey line whose dashed "planned" route turns
 * solid stage by stage, and boxed survey nodes (the live one in cipher teal marching ants: these
 * are encryption steps, SPEC §7.2). The digging mouse works while the chain does.
 */
export function StageStepper({ stage, latency }: StageStepperProps): ReactElement {
  const at = stepIndex(stage);
  const current = RAID_STEPS[at];
  // "Launch raid" is gone once raid() starts: land focus here so the live status is in context.
  const ref = useRef<HTMLElement>(null);
  useRescueFocus(ref, true);
  const status = current ? `Step ${at + 1} of ${RAID_STEPS.length}: ${current.title}` : 'The crew is back. Rolling the tape…';
  const fill = Math.min(1, (at + (current ? 0.5 : 0)) / RAID_STEPS.length);
  return (
    <section
      ref={ref}
      tabIndex={-1}
      className={styles.band}
      aria-labelledby="raid-steps-title"
      data-testid="raid-stepper"
      data-done={current ? undefined : ''}
      style={{ '--fill': fill } as CSSProperties}
    >
      {/* The sheet draws itself on: crosshairs, then the four frame lines from the corners. */}
      <span className={styles.draft} aria-hidden>
        <i className={styles.edge} data-edge="t" />
        <i className={styles.edge} data-edge="r" />
        <i className={styles.edge} data-edge="b" />
        <i className={styles.edge} data-edge="l" />
        <i className={styles.cross} data-corner="tl" />
        <i className={styles.cross} data-corner="tr" />
        <i className={styles.cross} data-corner="br" />
        <i className={styles.cross} data-corner="bl" />
      </span>
      <div className={styles.bandHead}>
        <LoadingMice size={92} className={styles.bandMice} />
        <div className={styles.bandTitles}>
          <span className={styles.bandKicker}>Raid underway</span>
          <h2 id="raid-steps-title" className={styles.bandTitle}>
            Your crew is on the move
          </h2>
          <p className={styles.status} role="status" aria-live="polite" data-testid="raid-status">
            {status}
          </p>
        </div>
        {/* Architectural title block (decorative: the live status above says the same). */}
        <span className={styles.titleBlock} aria-hidden>
          <span className={styles.tbCell} data-wide="">
            <small>Drawing</small>
            <b>Raid plan</b>
          </span>
          <span className={styles.tbCell}>
            <small>Stage</small>
            <b>
              {Math.min(at + 1, RAID_STEPS.length)}/{RAID_STEPS.length}
            </b>
          </span>
          <span className={styles.tbCell}>
            <small>Sheet</small>
            <b>1/1</b>
          </span>
        </span>
      </div>
      <div className={styles.bandTrack}>
        <span className={styles.trackRail} aria-hidden>
          <span className={styles.trackPlan} />
          <span className={styles.trackFill} />
        </span>
        <ol className={styles.steps}>
          {RAID_STEPS.map((s, i) => {
            const state = i < at ? 'done' : i === at ? 'now' : 'todo';
            return (
              <li
                key={s.stage}
                className={styles.step}
                data-state={state}
                data-stage={s.stage}
                aria-current={state === 'now' ? 'step' : undefined}
                style={{ '--i': i } as CSSProperties}
              >
                <Mark state={state} n={i + 1} />
                <span className={styles.stepText}>
                  <b>{s.title}</b>
                  <span>{s.detail}</span>
                </span>
              </li>
            );
          })}
        </ol>
      </div>
      <p className={styles.bandNote}>
        A raid takes about a minute{latency === 'fast' ? ', sped up here' : ''}, whatever your crew runs into.
        <InfoTip label="What the chain is doing" steps={RAID_STEPS.map((s) => s.tech)}>
          The whole raid is one transaction. On Sepolia each FHE step takes about 12 seconds, and a raid uses about 4.5M of the 20M
          HCU cap whether it hits traps or not.
        </InfoTip>
      </p>
    </section>
  );
}
