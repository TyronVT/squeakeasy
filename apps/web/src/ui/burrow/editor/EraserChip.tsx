'use client';
// The palette's empty tag: a blank luggage tag with a little hand broom. Picked, a tap on a fork
// sweeps it bare. Same paper tag as the UI kit's PieceChip (ui/v2), so the palette reads as one row.
import type { ReactElement } from 'react';
import { css } from '@/art/tokens';
import kit from '@/ui/v2/uiKitV2.module.css';
import styles from './editor.module.css';

const INK = css('outline');
const TWINE = css('laneFloor');

export interface EraserChipProps {
  selected: boolean;
  onSelect(): void;
}

/** The tag's tapered end with its hole and string (the UI kit's tag end, default and selected). */
function TagEnd({ selected }: { selected: boolean }): ReactElement {
  const string = 'M10 19C8 12.6 4.6 7.4-3 4.6';
  return (
    <svg className={kit.tagEnd} width="22" height="44" viewBox="0 0 22 44" aria-hidden focusable={false}>
      <path d="M22 1.25H8.6L1.25 11v22l7.35 9.75H22" className={kit.tagFill} stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
      {selected ? (
        <path d="M22 5H10.4L5 12.4v19.2l5.4 7.4H22" fill="none" stroke={INK} strokeWidth="1.4" strokeDasharray="3 2.6" opacity="0.6" />
      ) : null}
      <circle cx="10" cy="22" r="5.4" fill="none" className={kit.tagRing} strokeWidth="2.2" />
      <circle cx="10" cy="22" r="3.2" className={kit.tagHole} stroke={INK} strokeWidth="1.8" />
      <path d={string} fill="none" stroke={INK} strokeWidth="4.2" strokeLinecap="round" />
      <path d={string} fill="none" stroke={TWINE} strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

/** A hand broom: a wooden handle, a twine binding and a straw head, sweeping right. */
export function BroomGlyph({ size = 28 }: { size?: number }): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden focusable={false} className={kit.glyph}>
      <path d="M5 4.5 14.6 15" stroke={INK} strokeWidth="5" strokeLinecap="round" />
      <path d="M5 4.5 14.6 15" stroke={css('root')} strokeWidth="2.6" strokeLinecap="round" />
      <path
        d="M13.2 13.4c3.6-1 7.4.6 9.6 3.6l4.6 7.2c.5.8-.3 1.8-1.2 1.4l-3-1.2.6 3c.2 1-1 1.6-1.7.9l-2.4-2.2-.9 2.6c-.3.9-1.6.9-1.9 0l-3-8.6c-.8-2.4-.7-4.8.3-6.7Z"
        fill={css('lantern')}
        stroke={INK}
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M12.8 15.6c2.6-1.6 5.6-1.6 7.8-.2" fill="none" stroke={INK} strokeWidth="2.2" strokeLinecap="round" />
      <path d="M17.2 19.6l2.2 5.6M20.6 18.4l3.2 4.4" stroke={INK} strokeWidth="1.3" strokeLinecap="round" opacity="0.55" />
    </svg>
  );
}

/** "Clear fork": the palette's empty tag (costs nothing). A toggle like the piece tags. */
export function EraserChip({ selected, onSelect }: EraserChipProps): ReactElement {
  const state = selected ? 'selected' : 'default';
  return (
    <span className={kit.wrap}>
      <button
        type="button"
        className={kit.tag}
        data-state={state}
        data-kind="empty"
        aria-pressed={selected}
        onClick={onSelect}
      >
        <TagEnd selected={selected} />
        <span className={kit.tagBody}>
          <BroomGlyph size={28} />
          <span className={kit.tagText}>
            <span className={kit.tagName}>Clear fork</span>
            <span className={styles.free}>
              free<span className="sr-only">, costs nothing</span>
            </span>
          </span>
        </span>
      </button>
    </span>
  );
}
