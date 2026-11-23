'use client';
// The packed-bits panel (SPEC §6 /burrow, §9.3, §12): a layout as the contract's euint16 (7 × 2
// bits, F1 at bits 0–1, the back door at 12–13), its value, and the ciphertext handle chip that
// flies in from the board at the end of "Encrypt & seal". Shared by /burrow and /dev/seal.
import { useLayoutEffect, useMemo, useRef, type ReactElement, type ReactNode, type Ref } from 'react';
import { COLUMNS } from '@squeakeasy/rules';
import { bitGroups, hex16, shortHandle } from '@/client/handles';
import { PadlockIcon } from '@/ui/icons';
import { InfoTip } from '@/ui/kit/InfoTip';
import styles from './PackedBitsPanel.module.css';

/** The handle chip: not shown, flying in from a viewport point, or sitting in its slot. */
export type ChipState = { phase: 'none' } | { phase: 'flying'; from: { x: number; y: number } } | { phase: 'landed' };

export const CHIP_MS = 600;

export interface PackedBitsPanelProps {
  packed: number;
  /** Ciphertext handle, full or short (`0x7f3a…c1`). */
  handle: string;
  heading: string;
  /** A line under the heading. */
  description?: ReactNode;
  /** Technical detail for the [i] button next to the heading (phrasing content). */
  info?: ReactNode;
  /** Chain observer view: the bits are masked; only the handle is readable. */
  observer: boolean;
  chip: ChipState;
  onChipLanded(): void;
  /** Text in the empty chip slot ("not sealed yet", "sealing…"). */
  emptyText: string;
  /** Extra words after the value (owner view only). */
  note?: ReactNode;
  /** Replaces the value line in observer view. */
  observerNote?: ReactNode;
  reducedMotion: boolean;
  /** Animation speed multiplier (dev `?speed=`). */
  speed?: number;
  className?: string;
  /** The panel's <section> (a focus landing point after "Encrypt & seal"). */
  ref?: Ref<HTMLElement>;
}

/** Fly the chip from `from` (viewport px) into its slot, or fade it in place in reduced motion. */
function useChipFlight(
  ref: React.RefObject<HTMLSpanElement | null>,
  chip: ChipState,
  reducedMotion: boolean,
  speed: number,
  onLanded: () => void,
): void {
  const landed = useRef(onLanded);
  useLayoutEffect(() => {
    landed.current = onLanded;
  });
  useLayoutEffect(() => {
    if (chip.phase !== 'flying') return;
    const el = ref.current;
    if (!el) return;
    const done = () => landed.current();
    if (typeof el.animate !== 'function') {
      done();
      return;
    }
    let anim: Animation;
    if (reducedMotion) {
      anim = el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 / speed, easing: 'linear' });
    } else {
      const r = el.getBoundingClientRect();
      const dx = chip.from.x - (r.left + r.width / 2);
      const dy = chip.from.y - (r.top + r.height / 2);
      anim = el.animate(
        [
          { transform: `translate(${dx}px, ${dy}px) scale(0.55)`, opacity: 0 },
          { transform: `translate(${dx * 0.9}px, ${dy * 0.9}px) scale(0.9)`, opacity: 1, offset: 0.12 },
          { transform: 'translate(0, 0) scale(1.08)', opacity: 1, offset: 0.82 },
          { transform: 'translate(0, 0) scale(1)', opacity: 1 },
        ],
        { duration: CHIP_MS / speed, easing: 'cubic-bezier(0.22, 0.9, 0.3, 1)' },
      );
    }
    anim.onfinish = done;
    return () => {
      anim.onfinish = null;
      anim.cancel();
    };
  }, [ref, chip, reducedMotion, speed]);
}

export function PackedBitsPanel({
  packed,
  handle,
  heading,
  description,
  info,
  observer,
  chip,
  onChipLanded,
  emptyText,
  note,
  observerNote,
  reducedMotion,
  speed = 1,
  className,
  ref,
}: PackedBitsPanelProps): ReactElement {
  const chipRef = useRef<HTMLSpanElement>(null);
  const groups = useMemo(() => bitGroups(packed), [packed]);
  const short = handle.length > 14 ? shortHandle(handle) : handle;
  const showBits = !observer;
  useChipFlight(chipRef, chip, reducedMotion, speed, onChipLanded);

  return (
    <section
      ref={ref}
      tabIndex={-1}
      className={[styles.panel, className].filter(Boolean).join(' ')}
      aria-labelledby="packed-heading"
      data-testid="packed-panel"
    >
      <div className={styles.panelHead}>
        <div className={styles.titleRow}>
          <h2 id="packed-heading" className={styles.panelTitle}>
            {heading}
          </h2>
          {info ? <InfoTip label="How sealing works">{info}</InfoTip> : null}
        </div>
        <div className={styles.handleRow}>
          <span className={styles.handleLabel}>Seal</span>
          <span className={styles.chipSlot} data-testid="chip-slot">
            {chip.phase === 'none' ? (
              <span className={styles.chipEmpty}>{emptyText}</span>
            ) : (
              <span
                ref={chipRef}
                className={styles.chip}
                data-testid="handle-chip"
                data-landed={chip.phase === 'landed' ? 'true' : 'false'}
                title={handle}
                // role="img": aria-label on a plain span is ignored by many screen readers (ARIA 1.2).
                role="img"
                aria-label={`Seal ${short}`}
              >
                <PadlockIcon size={18} />
                <span className={styles.chipText}>{short}</span>
              </span>
            )}
          </span>
        </div>
      </div>
      {description ? <p className={styles.description}>{description}</p> : null}

      <ol className={styles.bits} aria-label="Layout code per column, F1 first">
        {groups.map((g) => (
          <li key={g.col} className={styles.group} data-gate={g.col === COLUMNS - 1 ? 'true' : undefined}>
            <span className={styles.groupLabel}>
              <span className={styles.long}>{g.label}</span>
              <span className={styles.short}>{g.short}</span>
            </span>
            <span className={styles.bitPair} role="img" aria-label={showBits ? `bits ${g.bits.join('')}` : 'bits hidden'}>
              {g.bits.map((b, i) => (
                <span key={i} className={styles.bit} data-hidden={showBits ? undefined : 'true'} data-bit={showBits ? String(b) : undefined}>
                  {showBits ? b : '?'}
                </span>
              ))}
            </span>
            <span className={styles.groupLane}>{showBits ? `lane ${g.lane + 1}` : '—'}</span>
            <span className={styles.groupShift}>
              b{g.shift}–{g.shift + 1}
            </span>
          </li>
        ))}
      </ol>

      <p className={styles.value} data-testid="packed-value">
        {showBits ? (
          <>
            = <code>{hex16(packed)}</code> · <code>{packed}</code>
            {note ? <span className={styles.note}> {note}</span> : null}
          </>
        ) : (
          <span className={styles.note}>{observerNote ?? 'Rivals see only the seal, never your traps.'}</span>
        )}
      </p>
    </section>
  );
}

export default PackedBitsPanel;
