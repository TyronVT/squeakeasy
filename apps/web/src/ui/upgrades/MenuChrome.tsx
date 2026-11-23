'use client';
// Overlay-menu chrome shared by /upgrades and /log: the scroll shade under the top bar and the
// panel's title ribbon. (No tab row: the top bar's quick nav already links every screen.)
import { useEffect, useRef, type ReactElement, type ReactNode } from 'react';
import styles from './menu.module.css';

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
