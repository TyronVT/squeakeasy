'use client';
// System cluster (SPEC §6 HUD): clock + shutters plate, +1h / Sleep 8h (when the client can skip
// time: the mock and the local chain, not Sepolia), the wallet chip (chain mode), the chain
// observer switch and Settings. One DOM tree for every width: on desktop/tablet the "More" sheet is
// `display: contents` and its pieces sit in a row; on phones (< 760 px) only the More button shows
// and the pieces live in the "Your burrow" dialog it opens.
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { clockLabel, durationLabel } from '@/client';
import { useGame } from '@/store/useGame';
import { useClientCap } from '@/ui/chain/useClientCap';
import { FastForwardIcon, MoonIcon, PadlockIcon, CrossIcon } from '@/ui/icons';
import { ClockIcon, ShuttersIcon, goldNum, refocusAfter } from '@/ui/common';
import { Badge } from '@/ui/kit/Badge';
import { trapTab } from '@/ui/kit/focusTrap';
import { HudButton } from '@/ui/kit/HudButton';
import { IconButton } from '@/ui/kit/IconButton';
import { pressFeedback } from '@/ui/kit/feedback';
import { Settings } from './Settings';
import { MoreIcon } from './tabIcons';
import { useHudState, usePhone } from './useHudState';
import { WalletChip } from './WalletChip';
import styles from './hud.module.css';

export interface SystemButtonsProps {
  /** Extra controls placed first in the cluster / sheet (TopBar passes the quick nav). */
  nav?: ReactNode;
  /** Desktop arrangement: a row (default) or a column (e.g. a left rail on Home). */
  layout?: 'row' | 'column';
  className?: string;
}

/** Day clock + shutters + production: the "when is it" plate. */
function ClockPlate(): ReactElement {
  const s = useHudState();
  const dash = '…';
  const down = !!s && s.shieldUntil > s.now;
  return (
    <div className={styles.clock} role="group" aria-label="Clock and shutters">
      <span className={styles.clockIcon} aria-hidden>
        <ClockIcon size={30} />
      </span>
      <span className={styles.clockMain}>
        <span className="sr-only">Clock: </span>
        <b className={styles.clockTime} data-testid="hud-clock">
          {s ? clockLabel(s.now) : dash}
        </b>
        <span className={styles.clockSub}>
          <span className={styles.shutters} data-down={down ? '' : undefined}>
            <ShuttersIcon size={16} down={down} />
            <span className="sr-only">Shutters: </span>
            <span data-testid="hud-shutters">{s ? (down ? `Down ${durationLabel(s.shieldUntil - s.now)}` : 'Up') : dash}</span>
          </span>
          <span className={styles.prod}>{s ? `+${goldNum(s.productionPerHour)} gold/h` : ''}</span>
        </span>
      </span>
    </div>
  );
}

function TimeSkip(): ReactElement | null {
  const s = useHudState();
  const busy = useGame((g) => g.busy);
  const [pending, setPending] = useState<'hour' | 'sleep' | null>(null);
  const canAdvance = useClientCap('advanceTime');
  const canSleep = useClientCap('sleep');
  if (!canAdvance && !canSleep) return null;
  const run = (kind: 'hour' | 'sleep', el: HTMLElement, work: () => Promise<unknown>) => {
    setPending(kind);
    const p = work();
    p.finally(() => setPending(null)).catch(() => undefined);
    refocusAfter(el, p);
  };
  return (
    <div className={styles.time} role="group" aria-label="Skip time">
      {canAdvance ? (
        <HudButton
          size="sm"
          variant="ink"
          icon={<FastForwardIcon />}
          loading={pending === 'hour'}
          disabled={!s || (busy && pending !== 'hour')}
          onClick={(e) => run('hour', e.currentTarget, () => useGame.getState().advance(60))}
        >
          +1h
        </HudButton>
      ) : null}
      {canSleep ? (
        <HudButton
          size="sm"
          variant="ink"
          icon={<MoonIcon />}
          loading={pending === 'sleep'}
          disabled={!s || (busy && pending !== 'sleep')}
          onClick={(e) => run('sleep', e.currentTarget, () => useGame.getState().sleep())}
        >
          Sleep 8h
        </HudButton>
      ) : null}
    </div>
  );
}

function ObserverSwitch(): ReactElement {
  const observer = useGame((g) => g.observer);
  return (
    <label className={styles.observer}>
      <input
        type="checkbox"
        role="switch"
        checked={observer}
        onChange={(e) => {
          pressFeedback(e.target.checked ? 'confirm' : 'back');
          useGame.getState().setObserver(e.target.checked);
        }}
      />
      <span className={styles.switch} aria-hidden>
        <PadlockIcon size={16} />
      </span>
      <span className={styles.observerText}>Chain observer view</span>
    </label>
  );
}

export function SystemButtons({ nav, layout = 'row', className }: SystemButtonsProps): ReactElement {
  const pathname = usePathname() ?? '/';
  const phone = usePhone();
  // Remembering the path it opened on closes the sheet on navigation, no effect needed.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = phone && openOn === pathname;
  const sheetId = useId();
  const titleId = useId();
  const moreBtn = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const devPage = pathname.startsWith('/dev/');
  // Phones keep the quick nav (and its "!" report pill) inside the sheet: flag More instead.
  const reportUnseen = !!useHudState()?.reportUnseen;

  useEffect(() => {
    if (!open) return;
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
      // Modal on phones (a scrim dims the page): Tab and Shift+Tab cycle inside it.
      if (sheet.current && trapTab(e, sheet.current)) return;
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
  }, [open]);

  const closeMore = () => {
    setOpenOn(null);
    moreBtn.current?.focus({ preventScroll: true });
  };

  return (
    <div className={className ? `${styles.system} ${className}` : styles.system} data-layout={layout}>
      <HudButton
        ref={moreBtn}
        className={styles.moreBtn}
        size="sm"
        variant="ink"
        icon={<MoreIcon size={22} />}
        aria-expanded={open}
        aria-controls={sheetId}
        onClick={() => setOpenOn((o) => (o === pathname ? null : pathname))}
      >
        <span className={styles.moreText}>More</span>
      </HudButton>
      {reportUnseen ? (
        <span className={styles.moreBadge} aria-hidden>
          <Badge testId="more-report-pill" />
        </span>
      ) : null}
      <div
        id={sheetId}
        ref={sheet}
        className={styles.sheet}
        data-open={open ? '' : undefined}
        role={phone ? 'dialog' : undefined}
        aria-modal={phone ? true : undefined}
        aria-labelledby={phone ? titleId : undefined}
        tabIndex={phone ? -1 : undefined}
      >
        <div className={styles.sheetHead}>
          <h2 id={titleId} className={styles.sheetTitle}>
            Your burrow
          </h2>
          <IconButton label="Close" icon={<CrossIcon />} variant="danger" size="sm" tooltip={false} sound="back" onClick={closeMore} />
        </div>
        {nav ? <div className={styles.navSlot}>{nav}</div> : null}
        <div className={styles.sysRow}>
          <ClockPlate />
          <WalletChip />
          <TimeSkip />
          {/* /dev pages have their own observer toggles (e2e/seal.spec.ts). */}
          {devPage ? null : <ObserverSwitch />}
          <Settings />
        </div>
      </div>
      {open ? <div className={styles.scrim} aria-hidden /> : null}
    </div>
  );
}
