import type { CSSProperties, ReactElement } from 'react';
import styles from './misc.module.css';

/**
 * Three ink dots that swell one after another, like a quill catching up: the "working on it" mark
 * inside busy buttons and tiles. Decorative (the control carries `aria-busy`); uses currentColor.
 * Reduced motion: the global rule stops the pulse and the dots stay put as a still "...".
 */
export function InkDots({ size = 18, className }: { size?: number; className?: string }): ReactElement {
  return (
    <span
      className={className ? `${styles.inkDots} ${className}` : styles.inkDots}
      style={{ '--dot': `${Math.max(4, Math.round(size / 3.6))}px` } as CSSProperties}
      aria-hidden
    >
      <span />
      <span />
      <span />
    </span>
  );
}
