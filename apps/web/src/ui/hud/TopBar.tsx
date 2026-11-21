'use client';
// The HUD top bar for every screen but Home (docs/ui-revision.md "Global HUD"):
// Back + Home sockets, the slanted title plate (holds the page <h1>), resources on the right and
// the system cluster (quick nav, clock, time skip, observer, settings) under them. Phones: Back,
// Home, title and More in one row, the resource strip under it; the rest lives in "More".
import { useEffect, useRef, type ReactElement, type ReactNode } from 'react';
import { ArrowBackIcon } from '@/ui/icons';
import { MascotMark } from '@/ui/Wordmark';
import { IconButton } from '@/ui/kit/IconButton';
import { goBack } from '@/ui/kit/RouteVeil';
import { QuickNav } from './QuickNav';
import { ResourceBar } from './ResourceBar';
import { SystemButtons } from './SystemButtons';
import styles from './hud.module.css';

export interface TopBarProps {
  /** Page title: rendered as the page's <h1> inside the title plate. Omit for no plate (fallback bar). */
  title?: ReactNode;
  /** Small caption above the title. */
  kicker?: ReactNode;
  /** Show the Back socket (default true). */
  back?: boolean;
  /** Extra controls at the end of the left cluster. */
  actions?: ReactNode;
  /** Positioning: `fixed` over a full-bleed screen (default) or `static` in the flow. */
  position?: 'fixed' | 'static';
}

/** Long titles ("Raiding tala.base") step the type down on phones instead of truncating. */
function titleLen(title: ReactNode): 'long' | 'xl' | undefined {
  const n = typeof title === 'string' ? title.length : 0;
  return n > 15 ? 'xl' : n > 11 ? 'long' : undefined;
}

export function TopBar({ title, kicker, back = true, actions, position = 'fixed' }: TopBarProps): ReactElement {
  const bar = useRef<HTMLElement>(null);

  // Publish the bar's real height so screens can pad under it (--hud-top-h on <html>).
  useEffect(() => {
    const el = bar.current;
    if (!el || position !== 'fixed') return;
    const root = document.documentElement;
    const apply = () => root.style.setProperty('--hud-top-h', `${Math.ceil(el.getBoundingClientRect().height)}px`);
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.removeProperty('--hud-top-h');
    };
  }, [position]);

  return (
    <header ref={bar} className={styles.topbar} data-position={position}>
      <div className={styles.left}>
        {back ? <IconButton className={styles.backBtn} label="Back" icon={<ArrowBackIcon />} variant="ink" size="md" sound="back" onClick={() => goBack()} /> : null}
        <IconButton className={styles.homeBtn} label="Squeakeasy home" href="/" icon={<MascotMark size={34} />} variant="paper" size="md" />
        {title ? (
          <div className={styles.titlePlate} data-len={titleLen(title)}>
            {kicker ? <span className={styles.kicker}>{kicker}</span> : null}
            <h1 className={styles.title}>{title}</h1>
          </div>
        ) : null}
        {actions ? <div className={styles.actions}>{actions}</div> : null}
      </div>
      <div className={styles.right}>
        <ResourceBar className={styles.barResources} />
        <SystemButtons className={styles.barSystem} nav={<QuickNav />} />
      </div>
    </header>
  );
}
