'use client';
// Layout-level HUD plumbing (docs/ui-revision.md "Global HUD"). The visible HUD now belongs to each
// screen: ScreenFrame draws the TopBar, Home places PlayerPlate / ResourceBar / SystemButtons itself.
// This component keeps what every page shares: the skip link, the motion / power flags on <html>,
// the raid notice banner, and a fallback top bar for pages that have not registered any chrome
// (screens not yet on the kit, /dev pages) so the HUD readouts exist exactly once everywhere.
import { usePathname } from 'next/navigation';
import { useEffect, useState, type MouseEvent, type ReactElement } from 'react';
import { selectLowPower, selectReducedMotion, useGame } from '@/store/useGame';
import { CrossIcon, EmoteExclaimIcon } from '@/ui/icons';
import { FallbackChrome, useChromeOwners } from '@/ui/kit/chrome';
import { HudButton } from '@/ui/kit/HudButton';
import { IconButton } from '@/ui/kit/IconButton';
import { useThemeSync } from '@/ui/kit/theme';
import { TopBar } from './TopBar';
import { useHudState } from './useHudState';
import styles from './hud.module.css';

/** "Skip to content" (WCAG 2.4.1): the first tab stop; hidden until focused. */
function skipToMain(e: MouseEvent<HTMLAnchorElement>): void {
  const main = document.getElementById('main') ?? document.querySelector('main');
  if (!main) return;
  // Focus the landmark itself (no "#main" in the URL), so the next Tab starts inside the page.
  e.preventDefault();
  if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
  main.focus({ preventScroll: true });
  main.scrollIntoView({ block: 'start' });
}

/** "X raided your burrow while you were away": slides in from the left until seen or dismissed. */
function RaidNotice(): ReactElement | null {
  const pathname = usePathname() ?? '/';
  const s = useHudState();
  const [dismissed, setDismissed] = useState<string | null>(null);
  const report = s?.reportUnseen ? s.report : null;
  const onBurrow = pathname === '/burrow' || pathname.startsWith('/burrow/');
  // The raid screen is a full-screen game view: its bottom deck (Back, Random route, the target
  // cards' Raid buttons) sits exactly where the banner pins. The "!" on My burrow in the quick nav
  // and the toast already told the player; the banner comes back on the next screen.
  const onRaid = pathname === '/raid' || pathname.startsWith('/raid/');
  if (!report || onBurrow || onRaid || pathname.startsWith('/tutorial')) return null;
  const key = `${report.attacker}@${s?.now ?? 0}`;
  if (dismissed === key) return null;
  return (
    <section className={styles.notice} data-testid="raid-notice" aria-label="Raid notice">
      <span className={styles.noticeStripe} aria-hidden />
      <span className={styles.noticeIcon} aria-hidden>
        <EmoteExclaimIcon size={34} />
      </span>
      <div className={styles.noticeText}>
        <span className={styles.noticeKicker}>Incoming raid</span>
        <p>
          <b>{report.attacker}</b> raided your burrow while you were away.
        </p>
      </div>
      <HudButton href="/burrow" size="sm" variant="paper">
        See the report
      </HudButton>
      <IconButton
        className={styles.noticeClose}
        label="Dismiss raid notice"
        icon={<CrossIcon />}
        variant="ink"
        size="sm"
        tooltip={false}
        sound="back"
        onClick={() => setDismissed(key)}
      />
    </section>
  );
}

// Screens that always draw their own chrome (ScreenFrame or Home's ResourceBar). The fallback bar
// never shows on them, even for the frame between hydration and their registration effect, so the
// HUD test ids never exist twice.
const CHROME_ROUTES = new Set(['/', '/burrow', '/raid', '/upgrades', '/log', '/tutorial', '/dev/kit']);

export function Hud(): ReactElement {
  const pathname = usePathname() ?? '/';
  const reducedMotion = useGame(selectReducedMotion);
  const lowPower = useGame(selectLowPower);
  const owners = useChromeOwners();
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);
  // <html data-theme>: the saved setting, following the OS live under 'auto'.
  useThemeSync();

  // In-app reduced motion also calms CSS animations; low power drops blur (globals.css).
  useEffect(() => {
    const root = document.documentElement;
    if (reducedMotion) root.dataset.motion = 'reduce';
    else delete root.dataset.motion;
  }, [reducedMotion]);
  useEffect(() => {
    const root = document.documentElement;
    if (lowPower) root.dataset.power = 'low';
    else delete root.dataset.power;
  }, [lowPower]);

  return (
    <>
      <a href="#main" className="skip-link" onClick={skipToMain}>
        Skip to content
      </a>
      {mounted && owners === 0 && !CHROME_ROUTES.has(pathname) ? (
        <FallbackChrome.Provider value>
          <TopBar position="static" back={pathname !== '/'} />
        </FallbackChrome.Provider>
      ) : null}
      <RaidNotice />
    </>
  );
}
