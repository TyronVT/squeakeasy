import type { ReactElement, ReactNode } from 'react';
import styles from './misc.module.css';

export interface BadgeProps {
  /** A count, or nothing for a "!" alert. */
  children?: ReactNode;
  /** `alert` (deep red, wiggles), `glow` (lantern, for counts like energy), `ink`. */
  tone?: 'alert' | 'glow' | 'ink';
  /** Screen-reader text after the visible badge, e.g. "(new raid report)". */
  srLabel?: string;
  /** Wiggle to draw the eye (default: on for `alert`). */
  wiggle?: boolean;
  testId?: string;
  className?: string;
}

/** Round notification badge with an ink outline (Bloons/Clash style). */
export function Badge({ children, tone = 'alert', srLabel, wiggle, testId, className }: BadgeProps): ReactElement {
  const shake = wiggle ?? tone === 'alert';
  return (
    <span
      className={className ? `${styles.badge} ${className}` : styles.badge}
      data-tone={tone}
      data-wiggle={shake ? '' : undefined}
      data-testid={testId}
    >
      {/* Counts paint via CSS attr() and are read from the sr-only copy, so an icon button's
          aria-label stays the only "visible text" (axe label-content-name-mismatch). */}
      {children == null || typeof children === 'string' || typeof children === 'number' ? (
        <>
          <span className={styles.badgeText} data-text={children ?? '!'} aria-hidden />
          {children != null ? <span className="sr-only">{children}</span> : null}
        </>
      ) : (
        <span>{children}</span>
      )}
      {srLabel ? <span className="sr-only"> {srLabel}</span> : null}
    </span>
  );
}
