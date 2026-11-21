'use client';
import { useEffect, type RefObject } from 'react';

/** Focus was dropped: on <body>, on a node that left the DOM, or on a control that just got disabled. */
export function focusLost(): boolean {
  const a = document.activeElement as (HTMLElement & { disabled?: boolean }) | null;
  return !a || a === document.body || !a.isConnected || a.disabled === true;
}

/**
 * WCAG 2.4.3: when the control a player just used disappears or disables itself (Launch, Skip,
 * Upgrade, Encrypt & seal…), Chromium drops focus to <body> and keyboard and screen-reader users
 * lose their place. While `when` is true, move focus to `ref` on the next frame, but only if focus
 * was actually lost: a player who has already moved on keeps their focus.
 */
export function useRescueFocus(ref: RefObject<HTMLElement | null>, when: boolean): void {
  useEffect(() => {
    if (!when) return;
    const raf = requestAnimationFrame(() => {
      if (focusLost()) ref.current?.focus();
    });
    return () => cancelAnimationFrame(raf);
  }, [ref, when]);
}

/**
 * For a button that disables itself while its call runs (`busy`): once `work` settles, give focus
 * back to the button if nothing else took it, so +1h can be pressed again without a Tab.
 */
export function refocusAfter(el: HTMLElement | null, work: Promise<unknown>): void {
  if (!el) return;
  const back = () =>
    requestAnimationFrame(() => {
      if (el.isConnected && !(el as HTMLButtonElement).disabled && focusLost()) el.focus();
    });
  work.then(back, back);
}
