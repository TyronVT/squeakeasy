'use client';
import { useRef, type ReactElement } from 'react';
import { useRescueFocus } from '@/ui/common/useRescueFocus';
import type { MockLatency, RaidStage } from '@/client/GameClient';
import { RAID_STEPS, stepIndex } from './raidCopy';
import styles from './raid.module.css';

export interface StageStepperProps {
  stage: RaidStage | null;
  latency: MockLatency;
}

function Mark({ state, n }: { state: 'done' | 'now' | 'todo'; n: number }): ReactElement {
  if (state === 'done') {
    return (
      <svg className={styles.stepMark} viewBox="0 0 28 28" aria-hidden focusable={false}>
        <circle cx="14" cy="14" r="12" />
        <path d="M8 14.5l4 4 8-9" fill="none" />
      </svg>
    );
  }
  return (
    <span className={styles.stepMark} aria-hidden>
      {n}
    </span>
  );
}

/** The 4 phases of one raid transaction, driven by `raid()`'s `onProgress` (SPEC §5, §6). */
export function StageStepper({ stage, latency }: StageStepperProps): ReactElement {
  const at = stepIndex(stage);
  const current = RAID_STEPS[at];
  // "Launch raid" is gone once raid() starts: land focus here so the live status is in context.
  const ref = useRef<HTMLElement>(null);
  useRescueFocus(ref, true);
  const status = current ? `Step ${at + 1} of ${RAID_STEPS.length}: ${current.title}` : 'Replay decrypted. Rolling the tape…';
  return (
    <section ref={ref} tabIndex={-1} className={styles.side} aria-labelledby="raid-steps-title" data-testid="raid-stepper">
      <h2 id="raid-steps-title" className={styles.sideTitle}>
        One raid, one transaction
      </h2>
      <ol className={styles.steps}>
        {RAID_STEPS.map((s, i) => {
          const state = i < at ? 'done' : i === at ? 'now' : 'todo';
          return (
            <li key={s.stage} className={styles.step} data-state={state} data-stage={s.stage} aria-current={state === 'now' ? 'step' : undefined}>
              <Mark state={state} n={i + 1} />
              <span className={styles.stepText}>
                <b>{s.title}</b>
                <span>{s.detail}</span>
              </span>
            </li>
          );
        })}
      </ol>
      <p className={styles.status} role="status" aria-live="polite" data-testid="raid-status">
        {status}
      </p>
      <p className={styles.small}>
        On Sepolia each FHE step takes about 12 seconds{latency === 'fast' ? '; sped up here' : ''}. Estimated ≈4.5M of the 20M HCU cap,
        identical whether you hit traps or not.
      </p>
    </section>
  );
}
