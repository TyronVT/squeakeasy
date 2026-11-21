'use client';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { narrate } from '@/replay/a11yLog';
import type { ReplayController } from '@/replay/ReplayController';
import styles from './replay.module.css';

export interface ReplayLogProps {
  controller: ReplayController;
  /** Lines kept on screen (older ones scroll out). Default 6. */
  maxLines?: number;
  className?: string;
}

interface Line {
  id: number;
  text: string;
}

/**
 * Narration log for screen readers and anyone watching with the sound off (SPEC §11).
 * `role="log"` + `aria-live="polite"`: each beat's line is announced once, in order.
 */
export function ReplayLog({ controller, maxLines = 6, className }: ReplayLogProps): ReactElement {
  const [lines, setLines] = useState<Line[]>([]);
  const nextId = useRef(0);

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

  return (
    <section className={[styles.log, className].filter(Boolean).join(' ')} aria-labelledby="replay-log-title">
      <h2 id="replay-log-title" className={styles.logTitle}>
        What happened
      </h2>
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
    </section>
  );
}

export default ReplayLog;
