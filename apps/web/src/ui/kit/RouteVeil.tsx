'use client';
// Route transitions (docs/ui-revision.md "RouteVeil"): a same-origin link click (or `navigate()`)
// shows a top progress bar at once; if the route takes longer than 150 ms, two diagonal shutters
// slam shut with the digging mouse in the middle; when the new pathname renders they open again.
// A fast route (no shutters) still gets a diagonal sweep across the new screen on arrival.
// Purely visual: nothing here takes focus or catches the pointer. Announces "Loading <page>".
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { LoadingMice } from './LoadingMice';
import { motionReduced, pressFeedback } from './feedback';
import styles from './veil.module.css';

type Phase = 'idle' | 'bar' | 'shut' | 'open' | 'done';

const NAMES: Record<string, string> = {
  '/': 'Home',
  '/burrow': 'My burrow',
  '/raid': 'Raid',
  '/upgrades': 'Upgrades',
  '/log': 'Chain log',
};

/** Player-facing name of a route, for the veil caption and the announcement. */
export function routeName(path: string): string {
  const clean = path.split(/[?#]/)[0] || '/';
  return NAMES[clean] ?? NAMES[`/${clean.split('/')[1] ?? ''}`] ?? 'the next screen';
}

// Module-level hooks so `navigate()` / `goBack()` work from anywhere (event handlers, scene code).
let pushRef: ((href: string) => void) | null = null;
let backRef: (() => void) | null = null;
let startRef: ((href: string) => void) | null = null;
/** In-app navigations since load: Back only uses history when there is in-app history. */
let inAppNavs = 0;

/** Navigate with the veil (use instead of `router.push` so the transition plays). */
export function navigate(href: string): void {
  startRef?.(href);
  if (pushRef) pushRef(href);
  else if (typeof window !== 'undefined') window.location.assign(href);
}

/** Back: the previous in-app screen if there is one, else home. */
export function goBack(): void {
  if (inAppNavs > 0 && backRef) {
    startRef?.('back');
    backRef();
  } else {
    navigate('/');
  }
}

const SHUTTER_AFTER_MS = 150;
const GIVE_UP_MS = 10_000;

export function RouteVeil(): ReactElement {
  const router = useRouter();
  const pathname = usePathname() ?? '/';
  const [phase, setPhase] = useState<Phase>('idle');
  const [name, setName] = useState('');
  const [seq, setSeq] = useState(0);
  const [announce, setAnnounce] = useState('');
  const phaseRef = useRef<Phase>('idle');
  const timers = useRef<number[]>([]);
  const pathRef = useRef(pathname);

  const set = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  }, []);
  const clear = () => {
    for (const t of timers.current) window.clearTimeout(t);
    timers.current = [];
  };

  const finish = useCallback(() => {
    clear();
    const p = phaseRef.current;
    if (p === 'shut') {
      set('open');
      timers.current.push(window.setTimeout(() => set('idle'), 620));
    } else if (p === 'bar') {
      set('done');
      timers.current.push(window.setTimeout(() => set('idle'), 620));
    }
    setAnnounce('');
  }, [set]);

  const start = useCallback(
    (href: string) => {
      const label = href === 'back' ? 'the last screen' : routeName(href);
      clear();
      setName(label);
      setSeq((s) => s + 1);
      setAnnounce(`Loading ${label}`);
      set('bar');
      if (!motionReduced()) {
        timers.current.push(
          window.setTimeout(() => {
            if (phaseRef.current === 'bar') set('shut');
          }, SHUTTER_AFTER_MS),
        );
      }
      timers.current.push(window.setTimeout(finish, GIVE_UP_MS));
    },
    [finish, set],
  );

  useEffect(() => {
    pushRef = (href) => router.push(href);
    backRef = () => router.back();
    startRef = start;
    return () => {
      pushRef = null;
      backRef = null;
      startRef = null;
    };
  }, [router, start]);

  // Arrival: the new pathname rendered.
  useEffect(() => {
    if (pathRef.current === pathname) return;
    pathRef.current = pathname;
    inAppNavs++;
    finish();
  }, [pathname, finish]);

  // Same-origin link clicks (capture phase: before next/link's own handler).
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.hasAttribute('download') || a.dataset.noVeil != null) return;
      if (a.target && a.target !== '_self') return;
      if (a.getAttribute('aria-disabled') === 'true') return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      pressFeedback('confirm');
      start(url.pathname + url.search);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [start]);

  useEffect(() => () => clear(), []);

  return (
    <div className={styles.veil} data-phase={phase}>
      <div className={styles.bar} aria-hidden>
        <i key={seq} />
      </div>
      {/* Fast routes never reach the shutters: a diagonal ink band with a lantern edge wipes the new screen in. */}
      <div className={styles.sweep} aria-hidden>
        <i key={seq} />
      </div>
      <div className={styles.shutter} aria-hidden>
        <div className={styles.left}>
          <span className={styles.hatch} />
        </div>
        <div className={styles.right}>
          <span className={styles.hatch} />
        </div>
        <div className={styles.seam} />
        <div className={styles.center}>
          {phase === 'shut' || phase === 'open' ? <LoadingMice label={`Digging to ${name}`} size={150} /> : null}
        </div>
      </div>
      <div className="sr-only" role="status" aria-live="polite">
        {announce}
      </div>
    </div>
  );
}
