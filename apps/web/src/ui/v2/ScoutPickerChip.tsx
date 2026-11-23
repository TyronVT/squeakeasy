'use client';
import type { ReactElement } from 'react';
import type { ScoutPickerChipProps } from '@/art/v2/contracts';
import { KnotGlyph, PawGlyph } from './glyphs';
import { pressed, useLock } from './lock';
import { laneLabel, SCOUT_LOCK_REASON, spanLabel, spanSpoken } from './logic';
import styles from './uiKitV2.module.css';

export interface ScoutPickerChipExtraProps {
  /** Why it is locked (default: no whisker to spend). */
  lockedReason?: string;
}

/** A wooden peg: "Lane 2 · F1–F3", with a running paw on the peg head. Picks where a scout runs. */
export function ScoutPickerChip({ lane, from, state = 'default', onSelect, lockedReason }: ScoutPickerChipProps & ScoutPickerChipExtraProps): ReactElement {
  const interactive = onSelect != null;
  const lock = useLock(state, lockedReason ?? SCOUT_LOCK_REASON, interactive);

  const inner = (
    <>
      <span className={styles.pegHead} aria-hidden>
        <PawGlyph size={26} />
        {lock.locked ? <KnotGlyph size={18} className={`${styles.knot} ${styles.pegKnot}`} /> : null}
      </span>
      <span className={styles.pegText}>
        <span className="sr-only">Scout </span>
        <span className={styles.pegLane}>{laneLabel(lane)}</span>
        <span className={styles.pegSpan}>
          <span aria-hidden>{spanLabel(from)}</span>
          <span className="sr-only">, {spanSpoken(from)}</span>
        </span>
      </span>
    </>
  );

  return (
    <span className={styles.wrap}>
      {interactive ? (
        <button
          type="button"
          className={styles.peg}
          data-state={state}
          {...pressed(state, true)}
          {...lock.a11y}
          onClick={() => {
            if (!lock.locked) onSelect(lane, from);
          }}
        >
          {inner}
        </button>
      ) : (
        <span className={styles.peg} data-state={state} {...lock.a11y}>
          {inner}
        </span>
      )}
      {lock.note}
    </span>
  );
}
