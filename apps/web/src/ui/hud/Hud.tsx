'use client';
// SPEC §6 HUD (every page): wordmark, nav, pantry, vault, energy, trophies + league, shutters,
// clock, +1h / Sleep 8h (mock only), chain observer view, settings, and the raid notice bar.
//
// One DOM tree for every width (no layout flash after hydration). Desktop/tablet (>= 760 px) lays it
// out exactly as before: the "More" sheet is `display: contents`, the phone-only bits are hidden.
// Phones (< 760 px, SPEC §13 M6): a slim top bar (mascot + More), a strip of four glance chips,
// the nav as a bottom tab bar, and everything else (full stats, time skip, observer switch,
// settings) inside the "More" sheet.
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactElement, type ReactNode } from 'react';
import { chainMode, clockLabel, durationLabel, type PlayerState } from '@/client';
import { shortHandle } from '@/client/handles';
import { selectReducedMotion, useGame, useGameReady } from '@/store/useGame';
import { MascotMark, Wordmark } from '@/ui/Wordmark';
import { BoltIcon, CoinIcon, EmoteExclaimIcon, PadlockIcon, TrophyIcon } from '@/ui/icons';
import { ClockIcon, Handle, ShuttersIcon, VaultIcon, goldNum, refocusAfter } from '@/ui/common';
import { Settings } from './Settings';
import { BurrowTabIcon, CloseIcon, LogTabIcon, MoreIcon, RaidTabIcon, UpgradeTabIcon } from './tabIcons';
import styles from './hud.module.css';

const NAV: { href: string; label: string; icon: (p: { size?: number }) => ReactElement }[] = [
  { href: '/burrow', label: 'My burrow', icon: BurrowTabIcon },
  { href: '/raid', label: 'Raid', icon: RaidTabIcon },
  { href: '/upgrades', label: 'Upgrades', icon: UpgradeTabIcon },
  { href: '/log', label: 'Chain log', icon: LogTabIcon },
];

/** Keep in step with the `max-width: 759.98px` blocks in hud.module.css and globals.css. */
const PHONE_QUERY = '(max-width: 759.98px)';

function subscribePhone(cb: () => void): () => void {
  const mq = window.matchMedia(PHONE_QUERY);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}

/** Phone layout? `false` on the server and during hydration (only ARIA/focus depend on it; CSS does the layout). */
function usePhone(): boolean {
  return useSyncExternalStore(
    subscribePhone,
    () => window.matchMedia(PHONE_QUERY).matches,
    () => false,
  );
}

/** Tabbable, rendered elements inside `root`, in DOM (= tab) order. */
function tabbables(root: HTMLElement): HTMLElement[] {
  const sel = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  return [...root.querySelectorAll<HTMLElement>(sel)].filter((el) => el.getClientRects().length > 0 && !el.closest('[hidden]'));
}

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

function Stat({ id, icon, label, value, sub }: { id: string; icon: ReactNode; label: string; value: ReactNode; sub: ReactNode }) {
  return (
    <div className={styles.stat} data-stat={id}>
      {/* The icon sits inside the <dt>: a <dl> group may hold only <dt>/<dd> (axe definition-list). */}
      <dt>
        <span className={styles.statIcon} aria-hidden>
          {icon}
        </span>
        {label}
      </dt>
      <dd>
        <b data-testid={`hud-${id}`}>{value}</b>
        <small>{sub}</small>
      </dd>
    </div>
  );
}

function Stats({ s, observer }: { s: PlayerState | null; observer: boolean }): ReactElement {
  const dash = '…';
  const shuttersDown = !!s && s.shieldUntil > s.now;
  return (
    <dl className={styles.stats} aria-label="Your burrow">
      <Stat
        id="pantry"
        icon={<CoinIcon size={26} />}
        label="Pantry"
        value={s ? observer ? <Handle value={s.handles.store} label="Pantry" /> : goldNum(s.store) : dash}
        sub={s ? `holds ${goldNum(s.storeCap)}` : ''}
      />
      <Stat
        id="vault"
        icon={<VaultIcon size={26} />}
        label="Vault"
        value={s ? observer ? <Handle value={s.handles.vault} label="Vault" /> : goldNum(s.vault) : dash}
        sub="behind the back door"
      />
      <Stat
        id="energy"
        icon={<BoltIcon size={26} />}
        label="Energy"
        value={s ? `${s.energy}/${s.energyMax}` : dash}
        sub={s ? (s.energyNextIn != null ? `+1 in ${durationLabel(s.energyNextIn)}` : 'full') : ''}
      />
      <Stat
        id="trophies"
        icon={<TrophyIcon size={26} />}
        label="Trophies"
        value={s ? s.trophies.toLocaleString('en-US') : dash}
        sub={s ? s.league : ''}
      />
      <Stat
        id="shutters"
        icon={<ShuttersIcon size={26} down={shuttersDown} />}
        label="Shutters"
        value={s ? (shuttersDown ? `Down ${durationLabel(s.shieldUntil - s.now)}` : 'Up') : dash}
        sub={s ? (shuttersDown ? 'nobody can raid you' : 'raiders can get in') : ''}
      />
      <Stat
        id="clock"
        icon={<ClockIcon size={26} />}
        label="Clock"
        value={s ? clockLabel(s.now) : dash}
        sub={s ? `+${s.productionPerHour} gold/h` : ''}
      />
    </dl>
  );
}

function Chip({ icon, label, children, sealed }: { icon: ReactNode; label: string; children: ReactNode; sealed?: boolean }) {
  return (
    <li className={styles.chip} data-sealed={sealed ? '' : undefined}>
      <span className={styles.chipIcon}>{icon}</span>
      <span className="sr-only">{label}: </span>
      <span className={styles.chipValue}>{children}</span>
    </li>
  );
}

/** Phone-only glance strip: the four numbers players check most (no test ids: those live on the full stats). */
function Glance({ s, observer }: { s: PlayerState | null; observer: boolean }): ReactElement {
  const dash = '…';
  const shuttersDown = !!s && s.shieldUntil > s.now;
  // Strip-sized handle: `0x7239…` (the sheet and every other screen show `0x7239…b8`).
  const sealed = (h: string, label: string) => (
    <Handle value={shortHandle(h).replace(/…[0-9a-fA-F]*$/, '…')} label={label} className={styles.chipHandle} />
  );
  const left = s && shuttersDown ? s.shieldUntil - s.now : 0;
  return (
    <ul className={styles.strip} aria-label="Burrow at a glance">
      <Chip icon={<CoinIcon size={19} />} label="Pantry" sealed={observer}>
        {s ? (observer ? sealed(s.handles.store, 'Pantry') : goldNum(s.store)) : dash}
      </Chip>
      <Chip icon={<VaultIcon size={19} />} label="Vault" sealed={observer}>
        {s ? (observer ? sealed(s.handles.vault, 'Vault') : goldNum(s.vault)) : dash}
      </Chip>
      <Chip icon={<BoltIcon size={19} />} label="Energy">
        {s ? `${s.energy}/${s.energyMax}` : dash}
      </Chip>
      <Chip icon={<ShuttersIcon size={19} down={shuttersDown} />} label="Shutters">
        {s ? (
          shuttersDown ? (
            <>
              <span aria-hidden>{left >= 60 ? `${Math.floor(left / 60)}h` : durationLabel(left)}</span>
              <span className="sr-only">down for {durationLabel(left)}</span>
            </>
          ) : (
            'Up'
          )
        ) : (
          dash
        )}
      </Chip>
    </ul>
  );
}

export function Hud(): ReactElement {
  const ready = useGameReady();
  const pathname = usePathname() ?? '/';
  const settled = useGame((g) => g.state);
  const hold = useGame((g) => g.hudHold);
  // During a raid replay the HUD keeps the pre-raid gold and trophies (no spoilers).
  const s = useMemo(() => (settled && hold ? { ...settled, ...hold } : settled), [settled, hold]);
  const observer = useGame((g) => g.observer);
  const busy = useGame((g) => g.busy);
  const reducedMotion = useGame(selectReducedMotion);
  const mock = chainMode() === 'mock';
  const phone = usePhone();

  // "More" sheet (phones). Remembering the path it opened on closes it on navigation, no effect needed.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const moreOpen = phone && openOn === pathname;
  const sheetId = useId();
  const sheetTitleId = useId();
  const moreBtn = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);

  // In-app reduced motion also calms CSS animations (globals.css).
  useEffect(() => {
    const root = document.documentElement;
    if (reducedMotion) root.dataset.motion = 'reduce';
    else delete root.dataset.motion;
  }, [reducedMotion]);

  useEffect(() => {
    if (!moreOpen) return;
    sheet.current?.focus({ preventScroll: true });
    const close = () => {
      setOpenOn(null);
      if (sheet.current?.contains(document.activeElement) || document.activeElement === document.body) {
        moreBtn.current?.focus({ preventScroll: true });
      }
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (sheet.current?.contains(t) || moreBtn.current?.contains(t)) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => {
      const box = sheet.current;
      // The sheet is modal on phones (a scrim dims the page): Tab and Shift+Tab cycle inside it.
      if (e.key === 'Tab' && box) {
        const items = tabbables(box);
        const first = items[0];
        const last = items[items.length - 1];
        if (!first || !last) return;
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
        return;
      }
      // Settings closes its own panel first (it listens in the capture phase and marks the event).
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      close();
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [moreOpen]);

  const closeMore = () => {
    setOpenOn(null);
    moreBtn.current?.focus({ preventScroll: true });
  };

  const state = ready ? s : null;
  const reportUnseen = !!state?.reportUnseen;
  const onBurrow = pathname === '/burrow' || pathname.startsWith('/burrow/');
  const devPage = pathname.startsWith('/dev/');
  const showNotice = reportUnseen && !!state?.report && !onBurrow;

  return (
    <>
      <a href="#main" className="skip-link" onClick={skipToMain}>
        Skip to content
      </a>
      <header className={styles.hud} data-testid="hud">
        <div className={styles.inner}>
          <Link prefetch={false} href="/" className={styles.brand} aria-label="Squeakeasy home">
            <span className={styles.brandWide}>
              <Wordmark size={34} />
            </span>
            <span className={styles.brandPhone}>
              <MascotMark size={36} />
              <span className="wordmark">Squeakeasy</span>
            </span>
          </Link>
          <nav className={styles.nav} aria-label="Main">
            {NAV.map((n) => {
              const on = pathname === n.href || pathname.startsWith(`${n.href}/`);
              const Icon = n.icon;
              return (
                <Link prefetch={false} key={n.href} href={n.href} className={styles.navLink} aria-current={on ? 'page' : undefined}>
                  <span className={styles.tabIcon} aria-hidden>
                    <Icon size={26} />
                  </span>
                  <span className={styles.navLabel}>{n.label}</span>
                  {n.href === '/burrow' && reportUnseen ? (
                    <span className={`${styles.pill} ${styles.alert}`} data-testid="nav-report-pill">
                      <span aria-hidden>!</span>
                      <span className="sr-only">(new raid report)</span>
                    </span>
                  ) : null}
                  {n.href === '/raid' && state ? (
                    <span className={styles.pill}>
                      {state.energy}
                      <span className="sr-only"> energy</span>
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>
          <button
            ref={moreBtn}
            type="button"
            className={`btn quiet small ${styles.moreBtn}`}
            aria-expanded={moreOpen}
            aria-controls={sheetId}
            onClick={() => setOpenOn((o) => (o === pathname ? null : pathname))}
          >
            <MoreIcon size={22} />
            <span>More</span>
          </button>
          <Glance s={state} observer={observer} />
          <div
            id={sheetId}
            ref={sheet}
            className={styles.sheet}
            data-open={moreOpen ? '' : undefined}
            role={phone ? 'dialog' : undefined}
            aria-modal={phone ? true : undefined}
            aria-labelledby={phone ? sheetTitleId : undefined}
            tabIndex={phone ? -1 : undefined}
          >
            <div className={styles.sheetHead}>
              <h2 id={sheetTitleId} className={styles.sheetTitle}>
                Your burrow
              </h2>
              <button type="button" className={`btn quiet small ${styles.sheetClose}`} onClick={closeMore}>
                <CloseIcon size={18} />
                <span className="sr-only">Close</span>
              </button>
            </div>
            {mock ? (
              <div className={styles.time} role="group" aria-label="Skip time (mock)">
                <button type="button" className="btn quiet small" disabled={!state || busy} onClick={(e) => refocusAfter(e.currentTarget, useGame.getState().advance(60))}>
                  +1h
                </button>
                <button type="button" className="btn quiet small" disabled={!state || busy} onClick={(e) => refocusAfter(e.currentTarget, useGame.getState().sleep())}>
                  Sleep 8h
                </button>
              </div>
            ) : null}
            <Settings />
            <span className={styles.break} aria-hidden />
            <Stats s={state} observer={observer} />
            {/* /dev pages have their own observer toggles (e2e/seal.spec.ts). */}
            {devPage ? null : (
              <label className={styles.observer}>
                <input
                  type="checkbox"
                  role="switch"
                  checked={observer}
                  onChange={(e) => useGame.getState().setObserver(e.target.checked)}
                />
                <span className={styles.switch} aria-hidden>
                  <PadlockIcon size={16} />
                </span>
                <span>Chain observer view</span>
              </label>
            )}
          </div>
        </div>
      </header>
      {moreOpen ? <div className={styles.scrim} aria-hidden /> : null}
      {showNotice && state?.report ? (
        <section className={styles.notice} data-testid="raid-notice" aria-label="Raid notice">
          <span className={styles.noticeIcon}>
            <EmoteExclaimIcon size={30} />
          </span>
          <p>
            <b>{state.report.attacker}</b> raided your burrow while you were away.
          </p>
          <Link prefetch={false} href="/burrow" className="btn small">
            See the report
          </Link>
        </section>
      ) : null}
    </>
  );
}
