'use client';
import { useEffect, useReducer, useRef, type ReactElement } from 'react';
import type { ReplayController, ReplaySpeed } from '@/replay/ReplayController';
import styles from './replay.module.css';

export interface ReplayControlsProps {
  controller: ReplayController;
  className?: string;
}

const SPEEDS: ReplaySpeed[] = [1, 2];

function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Inline glyphs; the visible text label carries the meaning. */
function Glyph({ kind }: { kind: 'play' | 'pause' | 'skip' | 'restart' }): ReactElement {
  const common = { width: 18, height: 18, viewBox: '0 0 20 20', 'aria-hidden': true, focusable: false } as const;
  switch (kind) {
    case 'play':
      return (
        <svg {...common}>
          <path d="M5 3.5v13l11-6.5z" fill="currentColor" />
        </svg>
      );
    case 'pause':
      return (
        <svg {...common}>
          <rect x="4" y="3.5" width="4" height="13" rx="1" fill="currentColor" />
          <rect x="12" y="3.5" width="4" height="13" rx="1" fill="currentColor" />
        </svg>
      );
    case 'skip':
      return (
        <svg {...common}>
          <path d="M3 4v12l7.5-6zM10 4v12l7.5-6z" fill="currentColor" />
        </svg>
      );
    case 'restart':
      return (
        <svg {...common}>
          <path d="M4.5 10a5.5 5.5 0 1 0 1.8-4.1" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M3.5 3v4.5H8" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
  }
}

/**
 * Replay playback controls (SPEC §9.2, WCAG 2.2.2): Play/Pause, 1x/2x, Skip, a progress bar,
 * and Restart once the replay is done. Every control is a native button (≥ 44 px).
 */
export function ReplayControls({ controller, className }: ReplayControlsProps): ReactElement {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const trackRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);

  // Discrete state (playing, speed, done) re-renders on controller events.
  useEffect(() => {
    rerender();
    const offChange = controller.on('change', rerender);
    const offComplete = controller.on('complete', rerender);
    return () => {
      offChange();
      offComplete();
    };
  }, [controller]);

  // Continuous progress: write the DOM directly each frame instead of re-rendering React.
  useEffect(() => {
    let raf = 0;
    let lastPct = -1;
    const tick = () => {
      const p = Math.min(1, Math.max(0, controller.progress || 0));
      if (fillRef.current) fillRef.current.style.transform = `scaleX(${p})`;
      const pct = Math.round(p * 100);
      if (pct !== lastPct && trackRef.current) {
        lastPct = pct;
        trackRef.current.setAttribute('aria-valuenow', String(pct));
        trackRef.current.setAttribute('aria-valuetext', `${pct}% watched`);
      }
      if (timeRef.current) timeRef.current.textContent = `${clock(controller.time)} / ${clock(controller.duration)}`;
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [controller]);

  const { playing, done, speed } = controller;

  return (
    <div className={[styles.controls, className].filter(Boolean).join(' ')} role="group" aria-label="Replay controls">
      {done ? (
        <button type="button" className={`${styles.button} ${styles.primary}`} onClick={() => controller.restart()}>
          <Glyph kind="restart" /> Restart
        </button>
      ) : (
        <button type="button" className={`${styles.button} ${styles.primary}`} onClick={() => controller.toggle()}>
          <Glyph kind={playing ? 'pause' : 'play'} /> {playing ? 'Pause' : 'Play'}
        </button>
      )}

      <div className={styles.speed} role="group" aria-label="Speed">
        {SPEEDS.map((s) => (
          <button
            key={s}
            type="button"
            className={styles.button}
            aria-pressed={speed === s}
            aria-label={`${s}x speed`}
            onClick={() => controller.setSpeed(s)}
          >
            {s}x
          </button>
        ))}
      </div>

      <button type="button" className={styles.button} onClick={() => controller.skip()} disabled={done}>
        <Glyph kind="skip" /> Skip
      </button>

      <div
        ref={trackRef}
        className={styles.track}
        role="progressbar"
        aria-label="Replay progress"
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div ref={fillRef} className={styles.fill} />
      </div>
      <span ref={timeRef} className={styles.time} aria-hidden="true" />
    </div>
  );
}

export default ReplayControls;
