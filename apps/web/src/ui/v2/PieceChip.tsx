'use client';
import type { ReactElement } from 'react';
import { css } from '@/art/tokens';
import { ELEMENT_LABEL, type PieceChipProps, type UiState } from '@/art/v2/contracts';
import { ElementIcon } from './ElementIcon';
import { PieceGlyph } from './glyphs';
import { pressed, useLock } from './lock';
import { pieceCost, pieceElement, pieceLockReason, pieceName } from './logic';
import styles from './uiKitV2.module.css';

export interface PieceChipExtraProps {
  /** Why it is locked (default: the Trap kinds level it comes with). */
  lockedReason?: string;
}

const TWINE = css('laneFloor');
const INK = css('outline');

/**
 * The tapered end of a paper tag: punched hole with a paper ring and its string (tied in a knot
 * when locked). Fixed 22 x 44, so the hole stays round whatever width the tag body takes.
 */
function TagEnd({ state }: { state: UiState }): ReactElement {
  const edge = 'M22 1.25H8.6L1.25 11v22l7.35 9.75H22';
  const string = state === 'locked' ? 'M10 19C8.4 15.4 6.6 12.6 4.6 11' : 'M10 19C8 12.6 4.6 7.4-3 4.6';
  return (
    <svg className={styles.tagEnd} width="22" height="44" viewBox="0 0 22 44" aria-hidden focusable={false}>
      <path d={edge} className={styles.tagFill} stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
      {state === 'selected' ? (
        <path d="M22 5H10.4L5 12.4v19.2l5.4 7.4H22" fill="none" stroke={INK} strokeWidth="1.4" strokeDasharray="3 2.6" opacity="0.6" />
      ) : null}
      <circle cx="10" cy="22" r="5.4" fill="none" className={styles.tagRing} strokeWidth="2.2" />
      <circle cx="10" cy="22" r="3.2" className={styles.tagHole} stroke={INK} strokeWidth="1.8" />
      <path d={string} fill="none" stroke={INK} strokeWidth="4.2" strokeLinecap="round" />
      <path d={string} fill="none" stroke={TWINE} strokeWidth="1.8" strokeLinecap="round" />
      {state === 'locked' ? (
        <g className={styles.knot}>
          <path d="M4.6 11c-2.4-1-3.8.8-3 2.6.8 1.6 3.4 1.4 3.8-.4M3.6 13.8c-.6 2.4-1.6 4-3 5.2" fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" />
          <path d="M4.6 11c-2.4-1-3.8.8-3 2.6.8 1.6 3.4 1.4 3.8-.4M3.6 13.8c-.6 2.4-1.6 4-3 5.2" fill="none" stroke={TWINE} strokeWidth="1.7" strokeLinecap="round" />
        </g>
      ) : null}
    </svg>
  );
}

/** Rig-point cost as brass dots ("costs 2" for screen readers). */
export function CostPips({ cost }: { cost: number }): ReactElement {
  return (
    <span className={styles.cost}>
      <span className={styles.costDots} aria-hidden>
        {Array.from({ length: cost }, (_, i) => (
          <span key={i} className={styles.costDot} />
        ))}
      </span>
      <span className="sr-only">, costs {cost}</span>
    </span>
  );
}

/** A manifest tag for one piece kind: glyph, name, optional ×count and cost pips. A button when `onSelect` is given. */
export function PieceChip({ kind, count, state = 'default', showCost, onSelect, lockedReason }: PieceChipProps & PieceChipExtraProps): ReactElement {
  const interactive = onSelect != null;
  const lock = useLock(state, lockedReason ?? pieceLockReason(kind), interactive);
  const name = pieceName(kind);
  const el = pieceElement(kind);
  // Say the element when the name does not ("Swinging axe" is iron).
  const elementSr = el !== 'plain' && !name.includes(ELEMENT_LABEL[el]) ? ` (${ELEMENT_LABEL[el]})` : '';

  const inner = (
    <>
      <TagEnd state={state} />
      <span className={styles.tagBody}>
        <PieceGlyph kind={kind} size={28} className={styles.glyph} />
        <span className={styles.tagText}>
          <span className={styles.tagName}>
            {name}
            {elementSr ? <span className="sr-only">{elementSr}</span> : null}
            {el !== 'plain' ? (
              <span className={styles.badge}>
                <ElementIcon element={el} size={16} />
              </span>
            ) : null}
          </span>
          {showCost ? <CostPips cost={pieceCost(kind)} /> : null}
        </span>
        {count != null ? (
          <span className={styles.count}>
            <span aria-hidden>×{count}</span>
            <span className="sr-only">, {count} placed</span>
          </span>
        ) : null}
      </span>
    </>
  );

  return (
    <span className={styles.wrap}>
      {interactive ? (
        <button
          type="button"
          className={styles.tag}
          data-state={state}
          data-kind={kind}
          {...pressed(state, true)}
          {...lock.a11y}
          onClick={() => {
            if (!lock.locked) onSelect(kind);
          }}
        >
          {inner}
        </button>
      ) : (
        <span className={styles.tag} data-state={state} data-kind={kind} {...lock.a11y}>
          {inner}
        </span>
      )}
      {lock.note}
    </span>
  );
}
