'use client';
// The tutorial coach, built from the usual mobile-game first-run pieces: the screen dims except a
// spotlight hole over the one thing to do, a bouncing paw points at it, and the crew boss says one
// short line in a speech bubble. On "talk" steps a tap anywhere (or Next) moves on; on "do" steps
// the page only renders the controls the step needs, so nothing has to be blocked. Targets are CSS
// selectors; each hole wraps every match of its selector and follows it (scroll, resize, animation).
import { useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { css } from '@/art/tokens';
import { SceneMouse, type Face } from '@/ui/scenes/SceneMouse';
import { HudButton, motionReduced } from '@/ui/kit';
import { PlayIcon } from '@/ui/icons';
import styles from './coach.module.css';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CoachMarkProps {
  /** What the coach says. Keep it to one short line. */
  text: ReactNode;
  /** `talk`: tap anywhere / Next. `do`: only the hole is live. `watch`: no dim, nothing blocked. */
  mode: 'talk' | 'do' | 'watch';
  /** Spotlight: one hole per entry, each wrapping every match of its selector. Null = no hole. */
  target?: string | readonly string[] | null;
  /** Where the paw points (defaults to the target). Null = no paw. */
  hand?: string | null;
  /** Element to focus when the step starts (do steps), for keyboard players. */
  focus?: string | null;
  mood?: Face;
  /** Talk steps. */
  onNext?(): void;
  nextLabel?: string;
  /** Hide the speech bubble (e.g. while a replay plays). */
  quiet?: boolean;
  /** Extra padding around the hole, px. */
  pad?: number;
  /** Plain-text version of `text` for the live announcement (defaults to `text` when it is a string). */
  say?: string;
}

const EQ = (a: Rect | null, b: Rect | null) =>
  a === b || (!!a && !!b && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.w - b.w) < 0.5 && Math.abs(a.h - b.h) < 0.5);

/** Union of the visible client rects of every element matching `selector`. */
export function unionRect(selector: string | null | undefined): Rect | null {
  if (!selector) return null;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const el of document.querySelectorAll(selector)) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    x0 = Math.min(x0, r.left);
    y0 = Math.min(y0, r.top);
    x1 = Math.max(x1, r.right);
    y1 = Math.max(y1, r.bottom);
  }
  return x1 > x0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

/** Tracks `unionRect` of each selector every frame while mounted (one rect per selector that matches). */
function useTrackedRects(selectors: readonly string[], pad: number): Rect[] {
  const [rects, setRects] = useState<Rect[]>([]);
  const key = selectors.join('\n');
  useEffect(() => {
    const list = key ? key.split('\n') : [];
    if (!list.length) {
      setRects([]);
      return;
    }
    let raf = 0;
    let last: Rect[] = [];
    const tick = () => {
      const now: Rect[] = [];
      for (const sel of list) {
        const r = unionRect(sel);
        if (r) now.push({ x: r.x - pad, y: r.y - pad, w: r.w + pad * 2, h: r.h + pad * 2 });
      }
      if (now.length !== last.length || now.some((r, i) => !EQ(r, last[i] ?? null))) {
        last = now;
        setRects(now);
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [key, pad]);
  return rects;
}

const asList = (t: string | readonly string[] | null | undefined): readonly string[] => (t == null ? [] : typeof t === 'string' ? [t] : t);

/** The crew boss: the leader mouse (miner lamp), head and shoulders. */
export function CoachPortrait({ mood = 'happy', size = 72 }: { mood?: Face; size?: number }): ReactElement {
  return (
    <svg className={styles.portrait} width={size} height={size} viewBox="-30 -74 60 60" aria-hidden focusable={false}>
      <circle cx="0" cy="-44" r="29" fill={css('lantern')} opacity="0.35" />
      <SceneMouse x={-2} y={0} scale={1} headpiece="lamp" face={mood} frontArm={mood === 'shout' ? 150 : 20} />
    </svg>
  );
}

/** A mouse paw pointing down (fur, pink pads, one ink outline). No gloves (SPEC §7.3). */
function Paw(): ReactElement {
  const o = css('outline');
  return (
    <svg viewBox="0 0 48 64" width="48" height="64" aria-hidden focusable={false}>
      <g stroke={o} strokeWidth="3" strokeLinejoin="round">
        <rect x="18" y="26" width="12" height="34" rx="6" fill={css('mouseFur')} />
        <ellipse cx="24" cy="20" rx="17" ry="15" fill={css('mouseFur')} />
        <circle cx="12" cy="31" r="5" fill={css('mouseFur')} />
        <circle cx="36" cy="31" r="5" fill={css('mouseFur')} />
      </g>
      <ellipse cx="24" cy="16" rx="7" ry="5" fill={css('mouseEar')} />
      <ellipse cx="24" cy="54" rx="3.4" ry="2.6" fill={css('mouseEar')} />
    </svg>
  );
}

export function CoachMark({
  text,
  mode,
  target = null,
  hand,
  focus = null,
  mood = 'happy',
  onNext,
  nextLabel = 'Next',
  quiet = false,
  pad = 8,
  say,
}: CoachMarkProps): ReactElement {
  const targets = asList(target);
  const holes = useTrackedRects(mode === 'watch' ? [] : targets, pad);
  const handSel = hand === undefined ? (targets[0] ?? null) : hand;
  const handRect = useTrackedRects(asList(handSel), 0)[0] ?? null;
  const nextRef = useRef<HTMLButtonElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const [vh, setVh] = useState(800);

  useEffect(() => {
    const on = () => setVh(window.innerHeight);
    on();
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);

  // Keyboard players: Next on talk steps, the target on do steps.
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (mode === 'talk') nextRef.current?.focus({ preventScroll: true });
      else if (mode === 'do' && focus) document.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
    }, 60);
    return () => window.clearTimeout(t);
  }, [mode, focus, text]);

  // Bring the target into view (phones scroll through the full-size burrow).
  const lookAt = handSel ?? targets[0] ?? null;
  useEffect(() => {
    if (mode === 'watch' || !lookAt) return;
    const t = window.setTimeout(() => {
      const r = unionRect(lookAt);
      if (!r) return;
      if (r.y < 140 || r.y + r.h > window.innerHeight - 170) {
        document.querySelector(lookAt)?.scrollIntoView({ block: 'center', behavior: motionReduced() ? 'auto' : 'smooth' });
      }
    }, 80);
    return () => window.clearTimeout(t);
  }, [mode, lookAt]);

  const dim = mode !== 'watch';
  // The bubble docks at the bottom (thumb reach) unless it would cover what the paw points at
  // (or a small spotlight); then it moves up under the header.
  const bubbleH = (bubbleRef.current?.offsetHeight ?? 110) + 28;
  const avoid = handRect ?? holes.find((h) => h.h < vh * 0.4) ?? null;
  const dock: 'top' | 'bottom' = avoid && avoid.y + avoid.h > vh - bubbleH ? 'top' : 'bottom';
  const announce = say ?? (typeof text === 'string' ? text : '');
  // Big targets (a burrow column): the paw points straight down from above (up from below near
  // the top edge). Buttons: it taps from the lower-right corner, so it never covers their label
  // or the text around them.
  const pawSide = handRect ? handRect.h < 120 : false;
  const pawUp = handRect && !pawSide ? handRect.y < 110 : false;
  const pawAt = !handRect
    ? null
    : pawSide
      ? { left: handRect.x + handRect.w * 0.8, top: handRect.y + handRect.h * 0.62 }
      : { left: handRect.x + handRect.w / 2, top: pawUp ? handRect.y + handRect.h : handRect.y };

  return (
    <div className={styles.root} data-mode={mode} data-testid="coach">
      {dim && (
        <svg className={styles.dim} width="100%" height="100%" aria-hidden focusable={false}>
          <defs>
            <mask id="coach-hole">
              <rect width="100%" height="100%" fill="white" />
              {holes.map((h, i) => (
                <rect key={i} x={h.x} y={h.y} width={h.w} height={h.h} rx="16" fill="black" />
              ))}
            </mask>
          </defs>
          <rect width="100%" height="100%" fill="currentColor" mask="url(#coach-hole)" />
        </svg>
      )}
      {dim &&
        holes.map((h, i) => <span key={i} className={styles.ring} style={{ left: h.x, top: h.y, width: h.w, height: h.h }} aria-hidden />)}
      {mode === 'talk' && <button type="button" className={styles.tapCatcher} tabIndex={-1} aria-hidden onClick={onNext} />}
      {pawAt && mode !== 'watch' && (
        <span className={styles.paw} data-up={pawUp ? '' : undefined} data-side={pawSide ? '' : undefined} style={pawAt} aria-hidden>
          <Paw />
        </span>
      )}
      <p className="sr-only" role="status" aria-live="polite">
        {quiet ? '' : announce}
      </p>
      {!quiet && (
        <div className={styles.bubbleWrap} data-dock={dock}>
          <div ref={bubbleRef} key={announce || undefined} className={styles.bubble} data-testid="coach-bubble">
            <CoachPortrait mood={mood} />
            <div className={styles.say}>
              <span className={styles.name}>Pip · crew boss</span>
              <p className={styles.line}>{text}</p>
            </div>
            {mode === 'talk' && (
              <HudButton ref={nextRef} variant="play" size="sm" iconEnd={<PlayIcon />} onClick={onNext} testId="coach-next" className={styles.next}>
                {nextLabel}
              </HudButton>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
