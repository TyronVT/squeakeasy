'use client';
import { useId, type ReactElement } from 'react';
import type { UiState } from '@/art/v2/contracts';
import styles from './uiKitV2.module.css';

export interface LockA11y {
  'aria-disabled'?: true;
  'aria-describedby'?: string;
  title?: string;
}

export interface Lock {
  locked: boolean;
  /** Spread on the interactive element (a non-interactive one drops `aria-disabled`). */
  a11y: LockA11y;
  /** The reason slip: screen-reader text always, shown on hover / keyboard focus. Render after the control. */
  note: ReactElement | null;
}

/**
 * The "not yet" state shared by every v2 control: aria-disabled (still focusable, so keyboard and
 * screen-reader users can find out why), the reason in `title` and in a slip linked by aria-describedby.
 */
export function useLock(state: UiState | undefined, reason: string, interactive: boolean): Lock {
  const id = useId();
  if (state !== 'locked') return { locked: false, a11y: {}, note: null };
  const a11y: LockA11y = { 'aria-describedby': id, title: reason };
  if (interactive) a11y['aria-disabled'] = true;
  return {
    locked: true,
    a11y,
    note: (
      <span id={id} className={styles.note}>
        {reason}
      </span>
    ),
  };
}

/** `aria-pressed` for a toggle-style choice; nothing on a plain readout. */
export function pressed(state: UiState | undefined, interactive: boolean): { 'aria-pressed'?: boolean } {
  return interactive ? { 'aria-pressed': state === 'selected' } : {};
}
