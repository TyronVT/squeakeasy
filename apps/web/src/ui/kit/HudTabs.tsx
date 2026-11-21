'use client';
import { useRef, type KeyboardEvent, type ReactElement, type ReactNode } from 'react';
import { pressFeedback } from './feedback';
import styles from './tabs.module.css';

export interface HudTab {
  id: string;
  label: string;
  icon?: ReactNode;
  /** Corner badge (use `<Badge>`). */
  badge?: ReactNode;
}

export interface HudTabsProps {
  tabs: HudTab[];
  active: string;
  onChange(id: string): void;
  /** Prefix for tab / panel ids (pair with `tabPanelProps`). */
  idPrefix: string;
  /** Accessible name of the tab list. */
  label: string;
  /** `paper` (on dark backdrops, default) or `ink`. */
  tone?: 'paper' | 'ink';
  className?: string;
}

/** Props for the panel a tab controls: `<div {...tabPanelProps(prefix, id)}>`. */
export function tabPanelProps(idPrefix: string, id: string) {
  return {
    role: 'tabpanel' as const,
    id: `${idPrefix}-panel-${id}`,
    'aria-labelledby': `${idPrefix}-tab-${id}`,
    tabIndex: 0,
  };
}

/**
 * Chunky Clash-style tabs (WAI-ARIA tabs, automatic activation): arrows, Home and End move and
 * select; only the active tab is in the tab order.
 */
export function HudTabs({ tabs, active, onChange, idPrefix, label, tone = 'paper', className }: HudTabsProps): ReactElement {
  const list = useRef<HTMLDivElement>(null);
  const select = (id: string, focus: boolean) => {
    if (id !== active) pressFeedback('tap');
    onChange(id);
    if (focus) list.current?.querySelector<HTMLElement>(`#${CSS.escape(`${idPrefix}-tab-${id}`)}`)?.focus();
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = tabs.findIndex((t) => t.id === active);
    let j = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j = (i + 1) % tabs.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') j = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') j = 0;
    else if (e.key === 'End') j = tabs.length - 1;
    if (j < 0) return;
    e.preventDefault();
    const t = tabs[j];
    if (t) select(t.id, true);
  };
  return (
    <div ref={list} role="tablist" aria-label={label} className={className ? `${styles.tabs} ${className}` : styles.tabs} data-tone={tone} onKeyDown={onKey}>
      {tabs.map((t) => {
        const on = t.id === active;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`${idPrefix}-tab-${t.id}`}
            aria-controls={`${idPrefix}-panel-${t.id}`}
            aria-selected={on}
            tabIndex={on ? 0 : -1}
            className={styles.tab}
            onClick={() => select(t.id, false)}
          >
            {t.icon ? (
              <span className={styles.icon} aria-hidden>
                {t.icon}
              </span>
            ) : null}
            <span className={styles.label}>{t.label}</span>
            {t.badge ? <span className={styles.badge}>{t.badge}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
