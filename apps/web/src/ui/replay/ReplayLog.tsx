'use client';
import { useEffect, useId, useRef, useState, type ReactElement } from 'react';
import { narrate } from '@/replay/a11yLog';
import type { ReplayController } from '@/replay/ReplayController';
import { useFeedback } from '@/ui/kit';
import styles from './replay.module.css';

export interface ReplayLogProps {
  controller: ReplayController;
  /** Lines kept on screen (older ones scroll out). Default 6. */
  maxLines?: number;
  /** Adds a Hide / Show toggle (the side feed in immersive replays). The live region keeps announcing. */
  collapsible?: boolean;
  className?: string;
}

interface Line {
  id: number;
  text: string;
}

/**
 * Narration log for screen readers and anyone watching with the sound off (SPEC §11), styled as a
 * HUD feed: each beat slides in, the newest is lit. `role="log"` + `aria-live="polite"`: each beat's
 * line is announced once, in order. Collapsing only hides it visually, so announcements continue.
 */
export function ReplayLog({ controller, maxLines = 6, collapsible = false, className }: ReplayLogProps): ReactElement {
  const [lines, setLines] = useState<Line[]>([]);
  const [open, setOpen] = useState(true);
  const nextId = useRef(0);
  const bodyId = useId();
  const fx = useFeedback();

  useEffect(() => {
    setLines([]);
    return controller.on('beat', (beat, index) => {
      const text = narrate(beat, controller.plan);
      // A replay from the top (restart) starts a fresh log.
      if (index === 0) setLines([]);
      if (!text) return;
      const id = nextId.current++;
      setLines((prev) => [...prev, { id, text }].slice(-maxLines));
    });
  }, [controller, maxLines]);

  const shown = !collapsible || open;

  return (
    <section
      className={[styles.log, className].filter(Boolean).join(' ')}
      aria-labelledby="replay-log-title"
      data-open={shown ? '' : undefined}
    >
      <div className={styles.logHead}>
        <span className={styles.logLive} aria-hidden />
        <h2 id="replay-log-title" className={styles.logTitle}>
          What happened
        </h2>
        {collapsible ? (
          <button
            type="button"
            className={styles.logToggle}
            aria-expanded={open}
            aria-controls={bodyId}
            onClick={() => {
              fx.press('tap');
              setOpen((o) => !o);
            }}
          >
            {open ? 'Hide' : 'Show'}
            <svg width={14} height={14} viewBox="0 0 14 14" aria-hidden focusable={false} data-open={open ? '' : undefined}>
              <path d="M3 5l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        ) : null}
      </div>
      <div id={bodyId} className={shown ? styles.logBody : `${styles.logBody} ${styles.logHidden}`}>
        {/* The live region wraps the list: role="log" on the <ol> itself would strip its list semantics. */}
        <div role="log" aria-live="polite" aria-relevant="additions text" aria-labelledby="replay-log-title" data-testid="replay-log">
          <ol className={styles.logList}>
            {lines.map((l) => (
              <li key={l.id} className={styles.logLine}>
                {l.text}
              </li>
            ))}
          </ol>
        </div>
        {lines.length === 0 && <p className={styles.logEmpty}>The crew is sniffing at the entrance…</p>}
      </div>
    </section>
  );
}

export default ReplayLog;
