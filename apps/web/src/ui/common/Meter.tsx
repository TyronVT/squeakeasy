import type { ReactElement } from 'react';
import styles from './common.module.css';

export interface MeterProps {
  /** 0..1 */
  value: number;
  label: string;
  /** Text read out instead of the percentage, e.g. "40m left". */
  valueText?: string;
  tone?: 'grass' | 'ink' | 'low';
}

/** A chunky storybook progress bar (builder timer, crew HP). */
export function Meter({ value, label, valueText, tone = 'grass' }: MeterProps): ReactElement {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <div
      className={styles.meter}
      data-tone={tone}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-valuetext={valueText}
    >
      <i style={{ width: `${pct}%` }} />
    </div>
  );
}
