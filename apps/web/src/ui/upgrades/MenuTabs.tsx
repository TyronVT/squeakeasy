'use client';
// The tab row on the menu panel's top edge (Clash "Treasure" tabs), shared by /upgrades and /log.
// These are page links, not WAI-ARIA tabs: each one is a route. The current page is a plain
// `aria-current` plate (not a second "Upgrades" link next to the top bar's quick nav).
import Link from 'next/link';
import { useEffect, useRef, type ReactElement, type ReactNode } from 'react';
import { useFeedback } from '@/ui/kit';
import { LogTabIcon, UpgradeTabIcon } from '@/ui/hud/tabIcons';
import styles from './menu.module.css';

export type MenuId = 'upgrades' | 'log';

const TABS: { id: MenuId; href: string; label: string; icon: ReactElement }[] = [
  { id: 'upgrades', href: '/upgrades', label: 'Upgrades', icon: <UpgradeTabIcon size={30} /> },
  { id: 'log', href: '/log', label: 'Chain log', icon: <LogTabIcon size={30} /> },
];

/**
 * A dark shade under the fixed top bar that fades in once the page scrolls, so menu content
 * sliding up under the HUD doesn't show through its gaps. (Local to the menus: ScreenFrame's
 * top bar only fades to transparent.) Toggles an attribute, no re-renders.
 */
export function MenuShade(): ReactElement {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      ref.current?.toggleAttribute('data-on', window.scrollY > 12);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
  return <span ref={ref} className={styles.shade} aria-hidden />;
}

/** The panel's title ribbon (Clash's "Treasure" banner): an h2 with folded ends + a lede under it. */
export function MenuRibbon({ title, id, children }: { title: string; id?: string; children?: ReactNode }): ReactElement {
  return (
    <header className={styles.ribbonHead}>
      <h2 className={styles.ribbon} id={id}>
        <span className={styles.ribbonText}>{title}</span>
      </h2>
      {children ? <div className={styles.ribbonLede}>{children}</div> : null}
    </header>
  );
}

export function MenuTabs({ current }: { current: MenuId }): ReactElement {
  const fb = useFeedback();
  return (
    <nav className={styles.tabs} aria-label="Menus">
      {TABS.map((t) =>
        t.id === current ? (
          <span key={t.id} className={styles.tab} aria-current="page" data-on="">
            <span className={styles.tabIcon} aria-hidden>
              {t.icon}
            </span>
            <span className={styles.tabLabel}>{t.label}</span>
          </span>
        ) : (
          <Link
            key={t.id}
            href={t.href}
            prefetch={false}
            className={styles.tab}
            onPointerEnter={(e) => {
              if (e.pointerType === 'mouse') fb.hover();
            }}
            onClick={() => fb.press('tap')}
          >
            <span className={styles.tabIcon} aria-hidden>
              {t.icon}
            </span>
            <span className={styles.tabLabel}>{t.label}</span>
          </Link>
        ),
      )}
    </nav>
  );
}
