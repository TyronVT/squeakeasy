'use client';

/** Tabbable, rendered elements inside `root`, in DOM (= tab) order. */
export function tabbables(root: HTMLElement): HTMLElement[] {
  const sel =
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  return [...root.querySelectorAll<HTMLElement>(sel)].filter((el) => el.getClientRects().length > 0 && !el.closest('[hidden], [inert]'));
}

/**
 * Keep Tab / Shift+Tab inside `box` (a modal). Call from a keydown listener; returns true when it
 * handled the key.
 */
export function trapTab(e: KeyboardEvent, box: HTMLElement): boolean {
  if (e.key !== 'Tab') return false;
  const items = tabbables(box);
  const first = items[0];
  const last = items[items.length - 1];
  if (!first || !last) {
    e.preventDefault();
    return true;
  }
  const at = document.activeElement;
  if (!box.contains(at)) {
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
  } else if (e.shiftKey && (at === first || at === box)) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && at === last) {
    e.preventDefault();
    first.focus();
  }
  return true;
}
