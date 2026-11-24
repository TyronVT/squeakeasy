'use client';
import type { ReactElement } from 'react';
import { ELEMENT_LABEL, type CrewSlotCardProps } from '@/art/v2/contracts';
import { ElementIcon } from './ElementIcon';
import { KnotGlyph, TackGlyph } from './glyphs';
import { pressed, useLock } from './lock';
import { elementLockReason, leadsLabel, leadsSpoken, SLOT_LOCK_REASON } from './logic';
import styles from './uiKitV2.module.css';

export interface CrewSlotCardExtraProps {
  /** Why it is locked (default: the Crew elements level its element comes with). */
  lockedReason?: string;
}

/**
 * A paper card pinned with a brass tack: crew mouse 1–3, its element, and the forks it leads.
 * An empty slot shows a dashed ring to drop a mouse in. Locked: dimmed, the tack swapped for a knot.
 */
export function CrewSlotCard({ index, element, state = 'default', onSelect, lockedReason }: CrewSlotCardProps & CrewSlotCardExtraProps): ReactElement {
  const interactive = onSelect != null;
  const reason = lockedReason ?? (element ? elementLockReason(element) : SLOT_LOCK_REASON);
  const lock = useLock(state, reason, interactive);

  const inner = (
    <>
      <span className={styles.cardPin} aria-hidden>
        {lock.locked ? <KnotGlyph size={22} className={styles.knot} /> : <TackGlyph size={18} />}
      </span>
      <span className={styles.cardTitle}>Mouse {index + 1}</span>
      <span className={styles.medal} data-empty={element ? undefined : ''} aria-hidden>
        {element ? <ElementIcon element={element} size={36} /> : null}
      </span>
      <span className={styles.cardElement}>{element ? ELEMENT_LABEL[element] : 'Empty slot'}</span>
      <span className={styles.cardLeads}>
        <span aria-hidden>{leadsLabel(index)}</span>
        <span className="sr-only">, {leadsSpoken(index)}</span>
      </span>
    </>
  );

  return (
    <span className={styles.wrap}>
      {interactive ? (
        <button
          type="button"
          className={styles.card}
          data-state={state}
          data-empty={element ? undefined : ''}
          {...pressed(state, true)}
          {...lock.a11y}
          onClick={() => {
            if (!lock.locked) onSelect(index);
          }}
        >
          {inner}
        </button>
      ) : (
        <span className={styles.card} data-state={state} data-empty={element ? undefined : ''} {...lock.a11y}>
          {inner}
        </span>
      )}
      {lock.note}
    </span>
  );
}
