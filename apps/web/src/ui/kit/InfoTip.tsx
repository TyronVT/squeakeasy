'use client';
// Small [i] button that holds the technical detail (encryption, chain, contract) behind game copy.
// Mouse: opens on hover. Keyboard: opens on focus, Escape closes. Touch: tap toggles, tap outside closes.
// The bubble is a native `popover` so it renders in the top layer: sheets that transform or clip
// their content (MenuSheet, panels) can't cut it off, and it stays a DOM child of the button's
// wrapper, so "click outside" checks in those sheets still see it as inside.
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import styles from './infoTip.module.css';

export interface InfoTipProps {
  /** What the tip is about; the button's accessible name is "Info: {label}". */
  label: string;
  /** Phrasing content only (text, <code>, <b>): the tip can sit inside a <p>. */
  children?: ReactNode;
  /** Optional numbered list shown after the text. */
  steps?: readonly ReactNode[];
  className?: string;
  testId?: string;
}

const GUTTER = 12;
const GAP = 8;
const CLOSE_DELAY = 140;

type OpenBy = 'hover' | 'focus' | 'pin' | null;

export function InfoTip({ label, children, steps, className, testId }: InfoTipProps): ReactElement {
  const id = useId();
  const wrap = useRef<HTMLSpanElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [openBy, setOpenBy] = useState<OpenBy>(null);
  const open = openBy !== null;

  const cancelClose = () => window.clearTimeout(timer.current);
  const closeSoon = () => {
    cancelClose();
    timer.current = window.setTimeout(() => setOpenBy((o) => (o === 'hover' ? null : o)), CLOSE_DELAY);
  };

  const place = useCallback(() => {
    const b = btn.current;
    const t = tip.current;
    if (!b || !t) return;
    const r = b.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const w = t.offsetWidth;
    const h = t.offsetHeight;
    const cx = r.left + r.width / 2;
    const left = Math.min(Math.max(GUTTER, cx - w / 2), Math.max(GUTTER, vw - GUTTER - w));
    const below = r.bottom + GAP + h <= vh - GUTTER || r.top - GAP - h < GUTTER;
    const top = below ? r.bottom + GAP : r.top - GAP - h;
    t.style.left = `${Math.round(left)}px`;
    t.style.top = `${Math.round(top)}px`;
    t.style.setProperty('--arrow-x', `${Math.round(Math.min(Math.max(14, cx - left), w - 14))}px`);
    t.dataset.side = below ? 'bottom' : 'top';
  }, []);

  // Show/hide the popover and keep it pinned to the button while the page scrolls or resizes.
  useLayoutEffect(() => {
    const t = tip.current;
    if (!t) return;
    const native = typeof t.showPopover === 'function';
    if (!open) {
      if (native && t.matches(':popover-open')) t.hidePopover();
      return;
    }
    if (native && !t.matches(':popover-open')) t.showPopover();
    place();
    const onMove = () => place();
    window.addEventListener('scroll', onMove, true);
    window.addEventListener('resize', onMove);
    return () => {
      window.removeEventListener('scroll', onMove, true);
      window.removeEventListener('resize', onMove);
    };
  }, [open, place]);

  // A pinned tip (opened by tap or click) closes on Escape or a press anywhere else.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      setOpenBy(null);
    };
    const onDown = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpenBy(null);
    };
    // Capture so a sheet's own Escape handler doesn't close the whole sheet first.
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onDown, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onDown, true);
    };
  }, [open]);

  useEffect(() => cancelClose, []);

  const hoverIn = (e: ReactPointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    cancelClose();
    setOpenBy((o) => o ?? 'hover');
  };
  const hoverOut = (e: ReactPointerEvent) => {
    if (e.pointerType === 'mouse') closeSoon();
  };

  return (
    <span ref={wrap} className={className ? `${styles.wrap} ${className}` : styles.wrap}>
      <button
        ref={btn}
        type="button"
        className={styles.btn}
        aria-label={`Info: ${label}`}
        aria-expanded={open}
        aria-controls={id}
        data-testid={testId}
        data-open={open || undefined}
        onPointerEnter={hoverIn}
        onPointerLeave={hoverOut}
        onFocus={(e) => {
          if (e.currentTarget.matches(':focus-visible')) setOpenBy((o) => o ?? 'focus');
        }}
        onBlur={() => setOpenBy((o) => (o === 'focus' ? null : o))}
        onClick={() => setOpenBy((o) => (o === 'pin' ? null : 'pin'))}
      >
        <span className={styles.dot} aria-hidden>
          i
        </span>
      </button>
      {/* Spans only, so an InfoTip is valid inside a <p>. */}
      <span
        ref={tip}
        id={id}
        role="note"
        popover="manual"
        className={styles.tip}
        data-open={open || undefined}
        onPointerEnter={hoverIn}
        onPointerLeave={hoverOut}
      >
        <span className={styles.kicker}>{label}</span>
        {children ? <span className={styles.body}>{children}</span> : null}
        {steps?.length ? (
          <span className={styles.steps}>
            {steps.map((st, i) => (
              <span key={i} className={styles.step}>
                <span className={styles.stepNum} aria-hidden>
                  {i + 1}
                </span>
                <span>{st}</span>
              </span>
            ))}
          </span>
        ) : null}
      </span>
    </span>
  );
}
