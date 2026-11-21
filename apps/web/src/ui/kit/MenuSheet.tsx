'use client';
import { useEffect, useId, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CrossIcon } from '@/ui/icons';
import { trapTab } from './focusTrap';
import { HudTabs, tabPanelProps, type HudTab } from './HudTabs';
import { IconButton } from './IconButton';
import styles from './sheet.module.css';

export interface MenuSheetProps {
  open: boolean;
  onClose(): void;
  /** Dialog title (the ribbon on top; names the dialog). */
  title: ReactNode;
  kicker?: ReactNode;
  tabs?: HudTab[];
  activeTab?: string;
  onTab?(id: string): void;
  /** Footer row (actions). */
  footer?: ReactNode;
  /** `md` ≈ 640 px, `lg` ≈ 980 px wide. */
  size?: 'md' | 'lg';
  /** Accessible name of the close button (default "Close"). */
  closeLabel?: string;
  testId?: string;
  children?: ReactNode;
}

const EXIT_MS = 200;

/**
 * Modal overlay menu (Clash "Treasure" panel): scrim + framed panel with a title ribbon, optional
 * tabs on its top edge and a red close button. Focus moves in and is trapped; Escape, the close
 * button or a scrim tap closes it, and focus returns to whatever opened it.
 */
export function MenuSheet({
  open,
  onClose,
  title,
  kicker,
  tabs,
  activeTab,
  onTab,
  footer,
  size = 'lg',
  closeLabel = 'Close',
  testId,
  children,
}: MenuSheetProps): ReactElement | null {
  const [render, setRender] = useState(open);
  const [closing, setClosing] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const id = useId();
  const titleId = `${id}-title`;

  // Mount on open; keep mounted through the exit animation.
  useEffect(() => {
    if (open) {
      setRender(true);
      setClosing(false);
      return;
    }
    if (!render) return;
    setClosing(true);
    const t = window.setTimeout(() => {
      setRender(false);
      setClosing(false);
    }, EXIT_MS);
    return () => window.clearTimeout(t);
  }, [open, render]);

  useEffect(() => {
    if (!open) return;
    opener.current = document.activeElement as HTMLElement | null;
    const raf = requestAnimationFrame(() => box.current?.focus({ preventScroll: true }));
    const root = document.documentElement;
    const prevOverflow = root.style.overflow;
    root.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (box.current && trapTab(e, box.current)) return;
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault();
        closeRef.current();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('keydown', onKey);
      root.style.overflow = prevOverflow;
      const back = opener.current;
      if (back?.isConnected) requestAnimationFrame(() => back.focus({ preventScroll: true }));
    };
  }, [open]);

  if (!render || typeof document === 'undefined') return null;

  const active = tabs?.find((t) => t.id === activeTab)?.id ?? tabs?.[0]?.id;

  return createPortal(
    <div className={styles.root} data-state={closing ? 'closing' : 'open'}>
      <div className={styles.scrim} aria-hidden onPointerDown={() => closeRef.current()} />
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={styles.sheet}
        data-size={size}
        data-testid={testId}
      >
        {tabs && tabs.length > 0 && active ? (
          <HudTabs className={styles.tabs} tabs={tabs} active={active} onChange={(t) => onTab?.(t)} idPrefix={id} label="Sections" />
        ) : null}
        <div className={styles.frame}>
          <div className={styles.ribbon}>
            {kicker ? <span className={styles.kicker}>{kicker}</span> : null}
            <h2 id={titleId} className={styles.title}>
              {title}
            </h2>
          </div>
          <IconButton className={styles.close} label={closeLabel} icon={<CrossIcon />} variant="danger" size="md" tooltip={false} sound="back" onClick={() => closeRef.current()} />
          <div className={styles.body}>
            {tabs && tabs.length > 0 && active ? <div {...tabPanelProps(id, active)} className={styles.panel}>{children}</div> : children}
          </div>
          {footer ? <div className={styles.footer}>{footer}</div> : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}
