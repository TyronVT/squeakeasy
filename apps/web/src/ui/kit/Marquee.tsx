'use client';
import { useEffect, useRef, type CSSProperties, type ReactElement, type ReactNode } from 'react';
import styles from './misc.module.css';

export interface MarqueeProps {
  items: ReactNode[];
  /** Pixels per second (default 60). */
  speed?: number;
  /** Accessible name of the strip (it is a list). */
  label?: string;
  /** `ink` strip (paper text, default) or `paper` strip. */
  tone?: 'ink' | 'paper';
  className?: string;
}

/**
 * Infinite ticker strip. The items render twice (the copy is aria-hidden) and slide by one copy's
 * width; the duration is set from the measured width so the speed is constant. Pauses on hover and
 * focus; static (first copy only, scrollable) under reduced motion via the global kill switch.
 */
export function Marquee({ items, speed = 60, label = 'News', tone = 'ink', className }: MarqueeProps): ReactElement {
  const track = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const list = first.current;
    const t = track.current;
    if (!list || !t) return;
    const apply = () => t.style.setProperty('--marquee-dur', `${Math.max(4, list.scrollWidth / Math.max(10, speed))}s`);
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(list);
    return () => ro.disconnect();
  }, [speed, items.length]);

  const row = (hidden: boolean) => (
    <ul ref={hidden ? undefined : first} className={styles.marqueeRow} aria-hidden={hidden || undefined} inert={hidden || undefined} aria-label={hidden ? undefined : label}>
      {items.map((it, i) => (
        <li key={i} className={styles.marqueeItem}>
          <span className={styles.marqueeDiamond} aria-hidden />
          {it}
        </li>
      ))}
    </ul>
  );

  return (
    // Focusable: under reduced motion the strip is a hand-scrolled region (axe scrollable-region-focusable),
    // and focus also pauses the ticker.
    <div className={className ? `${styles.marquee} ${className}` : styles.marquee} data-tone={tone} role="region" aria-label={label} tabIndex={0}>
      <div ref={track} className={styles.marqueeTrack} style={{ '--marquee-dur': '30s' } as CSSProperties}>
        {row(false)}
        {row(true)}
      </div>
    </div>
  );
}
