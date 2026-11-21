'use client';
import Link from 'next/link';
import type { CSSProperties, ReactElement } from 'react';
import type { LayoutSlot } from '@/client';
import { PadlockIcon, ShieldIcon } from '@/ui/icons';
import { useFeedback } from '@/ui/kit';
import styles from './burrow.module.css';

export interface SlotTabsProps {
  deck: LayoutSlot[];
  selected: number;
  nextSlot: number;
  onSelect(slot: number): void;
  disabled?: boolean;
}

/** The selected slot's tick: the inverted fill is not the only sign of "selected" (SPEC §11). */
function Tick(): ReactElement {
  return (
    <svg width={16} height={16} viewBox="0 0 32 32" aria-hidden focusable={false} className={styles.tick}>
      <path d="M7 16.5l6 6L25.5 9.5" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** The slots a burrow can hold: 3, plus one from the upgrade (prototype `dsize()`). */
const MAX_SLOTS = 4;

/**
 * Layout slot picker (SPEC §6 /burrow) as Arknights squad tabs: slanted plates with a big index,
 * Sealed / Empty: auto-fills, and which one defends next.
 */
export function SlotTabs({ deck, selected, nextSlot, onSelect, disabled }: SlotTabsProps): ReactElement {
  const fx = useFeedback();
  return (
    <div className={styles.slots} role="group" aria-label="Layout slots">
      {Array.from({ length: MAX_SLOTS }, (_, i) => {
        const slot = deck[i];
        const style = { '--i': i } as CSSProperties;
        const index = (
          <span className={styles.slotIndex} aria-hidden>
            {String(i + 1).padStart(2, '0')}
          </span>
        );
        if (!slot) {
          return (
            <Link
              prefetch={false}
              key={i}
              href="/upgrades"
              className={styles.slot}
              data-locked="true"
              data-testid={`slot-${i}`}
              style={style}
              onPointerEnter={(e) => e.pointerType === 'mouse' && fx.hover()}
              onClick={() => fx.press('tap')}
            >
              {index}
              <span className={styles.slotText}>
                <b>
                  <PadlockIcon size={16} /> Layout {i + 1}
                </b>
                <small>Unlock in upgrades</small>
              </span>
            </Link>
          );
        }
        const status = slot.saved ? 'Sealed' : 'Empty: auto-fills';
        return (
          <button
            key={i}
            type="button"
            className={styles.slot}
            aria-pressed={i === selected}
            data-testid={`slot-${i}`}
            data-sealed={slot.saved ? 'true' : 'false'}
            disabled={disabled && i !== selected}
            style={style}
            onPointerEnter={(e) => e.pointerType === 'mouse' && fx.hover()}
            onClick={() => onSelect(i)}
          >
            {index}
            {i === nextSlot ? (
              <span className={styles.next}>
                <ShieldIcon size={14} /> defends next
              </span>
            ) : null}
            <span className={styles.slotText}>
              <b>
                {i === selected ? <Tick /> : null}
                Layout {i + 1}
              </b>
              <small>
                {slot.saved ? (
                  <span className={styles.slotLock}>
                    <PadlockIcon size={14} />
                  </span>
                ) : null}
                {status}

              </small>
            </span>
          </button>
        );
      })}
    </div>
  );
}

export default SlotTabs;
