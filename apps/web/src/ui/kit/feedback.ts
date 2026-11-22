'use client';
// Feedback helpers shared by every kit control (docs/ui-revision.md "Feedback everywhere"):
// press/hover sounds, haptics, ripples, pointer tilt and screen shake. All of them respect reduced
// motion (SPEC §9.6) and low power (SPEC §11) by reading the store at call time.
import { useMemo } from 'react';
import { sfx } from '@/audio/sfx';
import { selectLowPower, selectReducedMotion, useGame } from '@/store/useGame';

export type FeedbackKind = 'tap' | 'confirm' | 'back' | 'deny';

/** Reduced motion right now: the in-app toggle, or the OS setting. */
export function motionReduced(): boolean {
  if (typeof window === 'undefined') return true;
  if (selectReducedMotion(useGame.getState())) return true;
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

/** Low power graphics right now (no particles, no blur). */
export function lowPower(): boolean {
  return selectLowPower(useGame.getState());
}

/** Pitch per kind, so taps, confirms, backs and denials sound different with one `uiClick`. */
const RATE: Record<FeedbackKind, number> = { tap: 1.05, confirm: 1.3, back: 0.82, deny: 0.62 };
const BUZZ: Record<FeedbackKind, number | number[]> = { tap: 8, confirm: [10, 30, 14], back: 6, deny: [18, 40, 18] };

let lastPress = 0;
let lastHover = 0;

function coarsePointer(): boolean {
  return typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches ?? false);
}

/** Play the press sound + haptic for `kind` (rate-limited, so double events don't double-click). */
export function pressFeedback(kind: FeedbackKind = 'tap'): void {
  const t = performance.now();
  if (t - lastPress < 45) return;
  lastPress = t;
  sfx.init();
  sfx.play('uiClick', { rate: RATE[kind] * (0.96 + Math.random() * 0.08), volume: kind === 'deny' ? 0.9 : 0.75 });
  if (coarsePointer() && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate(BUZZ[kind]);
    } catch {
      // Vibration blocked (iframe, permissions): sound alone is fine.
    }
  }
}

/** A very quiet, high tick on hover (fine pointers only, rate-limited). */
export function hoverFeedback(): void {
  if (coarsePointer()) return;
  const t = performance.now();
  if (t - lastHover < 90) return;
  lastHover = t;
  sfx.play('uiClick', { rate: 2.4, volume: 0.12 });
}

/** `{ press(kind), hover() }` for any custom control that wants the kit's feedback. */
export function useFeedback(): { press: (kind?: FeedbackKind) => void; hover: () => void } {
  return useMemo(() => ({ press: pressFeedback, hover: hoverFeedback }), []);
}

/**
 * Shake an element (default: the current screen, `[data-shake-root]`, else <main>).
 * `strength` ≈ peak offset in px. No-op under reduced motion.
 */
export function shake(el?: HTMLElement | null, strength = 8): void {
  if (typeof document === 'undefined' || motionReduced()) return;
  const target = el ?? document.querySelector<HTMLElement>('[data-shake-root]') ?? document.querySelector<HTMLElement>('main');
  if (!target?.animate) return;
  const s = strength;
  const frames: Keyframe[] = [
    { transform: 'translate(0, 0)' },
    { transform: `translate(${-s}px, ${s * 0.4}px) rotate(-0.4deg)` },
    { transform: `translate(${s * 0.8}px, ${-s * 0.5}px) rotate(0.35deg)` },
    { transform: `translate(${-s * 0.55}px, ${s * 0.3}px)` },
    { transform: `translate(${s * 0.35}px, ${-s * 0.2}px)` },
    { transform: `translate(${-s * 0.15}px, 0)` },
    { transform: 'translate(0, 0)' },
  ];
  target.animate(frames, { duration: 420, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
}

/** Pointer position inside `el` as -1..1 on both axes, written to `--mx` / `--my` (tilt + spotlight). */
export function trackPointer(el: HTMLElement, clientX: number, clientY: number): void {
  const r = el.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) return;
  const mx = Math.max(-1, Math.min(1, ((clientX - r.left) / r.width) * 2 - 1));
  const my = Math.max(-1, Math.min(1, ((clientY - r.top) / r.height) * 2 - 1));
  el.style.setProperty('--mx', mx.toFixed(3));
  el.style.setProperty('--my', my.toFixed(3));
}

export function resetPointer(el: HTMLElement): void {
  el.style.setProperty('--mx', '0');
  el.style.setProperty('--my', '0');
}

/**
 * A ripple from the pointer: a disc appended to the control's `[data-ripple-host]` (which clips it),
 * grown and faded with WAAPI (transform/opacity only), then removed.
 */
export function ripple(el: HTMLElement, clientX: number, clientY: number, color = 'rgba(255, 236, 190, 0.55)'): void {
  if (motionReduced()) return;
  const host = el.querySelector<HTMLElement>('[data-ripple-host]') ?? el;
  const r = host.getBoundingClientRect();
  const size = Math.max(r.width, r.height) * 2.4;
  const dot = document.createElement('span');
  dot.setAttribute('aria-hidden', 'true');
  Object.assign(dot.style, {
    position: 'absolute',
    left: `${clientX - r.left - size / 2}px`,
    top: `${clientY - r.top - size / 2}px`,
    width: `${size}px`,
    height: `${size}px`,
    borderRadius: '50%',
    background: `radial-gradient(circle, ${color} 0 35%, transparent 70%)`,
    pointerEvents: 'none',
    zIndex: '3',
  } satisfies Partial<CSSStyleDeclaration>);
  host.appendChild(dot);
  const a = dot.animate(
    [
      { transform: 'scale(0)', opacity: 0.95 },
      { transform: 'scale(1)', opacity: 0 },
    ],
    { duration: 560, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
  );
  a.onfinish = () => dot.remove();
  a.oncancel = () => dot.remove();
}
