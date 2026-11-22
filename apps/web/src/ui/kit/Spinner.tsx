import type { ReactElement } from 'react';
import styles from './misc.module.css';

/** Small inline spinner for buttons (decorative: the control carries `aria-busy`). Uses currentColor. */
export function Spinner({ size = 20, className }: { size?: number; className?: string }): ReactElement {
  return (
    <svg
      className={className ? `${styles.spinner} ${className}` : styles.spinner}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden
      focusable={false}
    >
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3.5" />
      <path d="M12 3a9 9 0 0 1 9 9" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
      <circle cx="21" cy="12" r="1.9" fill="currentColor" />
    </svg>
  );
}
