'use client';
import { useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { PlusIcon } from '@/ui/icons';
import { motionReduced } from './feedback';
import { IconButton } from './IconButton';
import { useCountUp } from './useCountUp';
import styles from './pill.module.css';

export interface ResourcePillProps {
  icon: ReactNode;
  /** A number animates (count-up, pop, floating delta); anything else (a handle chip, "5/5") renders as is. */
  value: number | ReactNode;
  /** Screen-reader name, e.g. "Pantry". */
  label: string;
  /** Formats a numeric value (default `1,234`). */
  format?: (n: number) => string;
  /** Small caption under the value ("holds 2,000", "Bronze league"). */
  sub?: ReactNode;
  /** Shown as "/ max" after the value. */
  max?: ReactNode;
  onPlus?: () => void;
  plusHref?: string;
  /** Accessible name of the "+" button (default "Get more <label>"). */
  plusLabel?: string;
  /** `gold` only for gold amounts (SPEC §7.2); `cipher` only for sealed values. */
  tone?: 'paper' | 'gold' | 'cipher';
  /** Goes on the value element (its text is exactly the formatted value). */
  testId?: string;
  className?: string;
}

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');

interface Delta {
  id: number;
  text: string;
  up: boolean;
}

let deltaSeq = 0;

/**
 * Top-bar resource readout: a ticket stub (medal on the tear-off stub, value on the ticket). Numeric changes count up,
 * pop the number and float a "+120" / "−80" delta off the pill.
 */
export function ResourcePill({
  icon,
  value,
  label,
  format = fmt,
  sub,
  max,
  onPlus,
  plusHref,
  plusLabel,
  tone = 'paper',
  testId,
  className,
}: ResourcePillProps): ReactElement {
  const numeric = typeof value === 'number';
  const target = numeric ? value : 0;
  const prev = useRef<number | null>(numeric ? value : null);
  // First number after a placeholder ("…") or a handle: show it, don't roll up from 0.
  const shown = useCountUp(target, 650, prev.current == null);
  const valueEl = useRef<HTMLSpanElement>(null);
  const [deltas, setDeltas] = useState<Delta[]>([]);

  useEffect(() => {
    if (!numeric) {
      prev.current = null;
      return;
    }
    const before = prev.current;
    prev.current = target;
    if (before == null || before === target) return;
    const diff = target - before;
    valueEl.current?.animate?.(
      [{ transform: 'scale(1)' }, { transform: 'scale(1.32) rotate(-3deg)' }, { transform: 'scale(1)' }],
      { duration: motionReduced() ? 0 : 420, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' },
    );
    if (motionReduced()) return;
    const d: Delta = { id: ++deltaSeq, text: `${diff > 0 ? '+' : '−'}${format(Math.abs(diff))}`, up: diff > 0 };
    setDeltas((list) => [...list.slice(-2), d]);
  }, [numeric, target, format]);

  return (
    <div className={className ? `${styles.pill} ${className}` : styles.pill} data-tone={tone} data-flash={deltas.length ? '' : undefined}>
      {/* Ticket stub: the medal sits on the tear-off stub, the value on the ticket proper. */}
      <span className={styles.stub} data-part="stub" aria-hidden>
        <span className={styles.medal} data-part="medal">
          {icon}
        </span>
      </span>
      <span className={styles.main} data-part="main">
        <span className={styles.body}>
          <span className={styles.line}>
            <span className="sr-only">{label}: </span>
            <span ref={valueEl} className={styles.value} data-part="value" data-testid={testId}>
              {numeric ? format(shown) : value}
            </span>
            {max != null ? <span className={styles.max}>/ {max}</span> : null}
          </span>
          {sub ? (
            <span className={styles.sub} data-part="sub">
              {sub}
            </span>
          ) : null}
        </span>
        {onPlus || plusHref ? (
          <IconButton
            className={styles.plus}
            label={plusLabel ?? `Get more ${label.toLowerCase()}`}
            icon={<PlusIcon />}
            variant="play"
            size="sm"
            tooltip={false}
            href={plusHref}
            onClick={onPlus}
          />
        ) : null}
      </span>
      {deltas.map((d) => (
        <span
          key={d.id}
          className={styles.delta}
          data-up={d.up ? '' : undefined}
          aria-hidden
          onAnimationEnd={() => setDeltas((list) => list.filter((x) => x.id !== d.id))}
        >
          {d.text}
        </span>
      ))}
    </div>
  );
}
