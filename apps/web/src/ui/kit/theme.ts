'use client';
// Runtime theme (docs/ui-revision.md "Theming"). The truth for what is painted is
// `<html data-theme="light|dark">`: the inline <head> script sets it before first paint, then
// useThemeSync (mounted once by the layout's Hud) keeps it in step with the store setting and,
// while the setting is 'auto', with the OS. JS / Pixi read it through useResolvedTheme().
import { useEffect, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { selectReducedMotion, useGame } from '@/store/useGame';
import { applyTheme, resolveTheme, type ResolvedTheme, type ThemeSetting } from './themeCore';

export type { ResolvedTheme, ThemeSetting } from './themeCore';

const DARK_QUERY = '(prefers-color-scheme: dark)';

function osPrefersDark(): boolean {
  return typeof window !== 'undefined' && (window.matchMedia?.(DARK_QUERY).matches ?? false);
}

/** The theme painted right now (reads <html>; 'dark' on the server). */
export function currentTheme(): ResolvedTheme {
  if (typeof document === 'undefined') return 'dark';
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

function subscribe(onChange: () => void): () => void {
  const mo = new MutationObserver(onChange);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => mo.disconnect();
}

/**
 * The painted theme, live. For canvas / Pixi / inline SVG colours that CSS can't reach:
 * `const theme = useResolvedTheme(); useEffect(() => scene.setTheme(theme), [theme]);`
 * Server render and hydration see 'dark', then it settles on the real value.
 */
export function useResolvedTheme(): ResolvedTheme {
  return useSyncExternalStore(subscribe, currentTheme, () => 'dark');
}

/**
 * Keeps <html data-theme> in step with the store setting and, under 'auto', with the OS (live).
 * Mount once (the layout's Hud does).
 */
export function useThemeSync(): void {
  useEffect(() => {
    // init() reads the saved settings synchronously before its first await, so the store holds the
    // saved theme by the time we paint (no flash back to 'auto' before the game loads).
    void useGame.getState().init();
    const mq = window.matchMedia?.(DARK_QUERY);
    const paint = () => applyTheme(resolveTheme(useGame.getState().theme, mq?.matches ?? false));
    paint();
    const unsub = useGame.subscribe((s, prev) => {
      if (s.theme !== prev.theme) paint();
    });
    mq?.addEventListener('change', paint);
    return () => {
      unsub();
      mq?.removeEventListener('change', paint);
    };
  }, []);
}

type ViewTransitionDoc = Document & {
  startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> };
};

let fading = false;

/**
 * Switch the theme setting with a moment: a circular reveal of the new theme growing out of
 * `origin` (the clicked control) via the View Transitions API; a quick crossfade where that's
 * missing; instant under reduced motion. Persists the setting either way.
 */
export function switchTheme(next: ThemeSetting, origin?: Element | { x: number; y: number } | null): void {
  const store = useGame.getState();
  if (store.theme === next) return;
  const from = currentTheme();
  const to = resolveTheme(next, osPrefersDark());
  const commit = () => {
    flushSync(() => useGame.getState().setTheme(next));
    applyTheme(to);
  };
  const reduced = selectReducedMotion(store) || (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  if (from === to || reduced) {
    commit();
    return;
  }

  const doc = document as ViewTransitionDoc;
  if (typeof doc.startViewTransition === 'function') {
    const { x, y } = originPoint(origin);
    const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    const root = document.documentElement;
    root.dataset.themeSwitch = '';
    const vt = doc.startViewTransition(commit);
    vt.ready
      .then(() => {
        root.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
          { duration: 620, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', pseudoElement: '::view-transition-new(root)' },
        );
      })
      .catch(() => {});
    vt.finished.finally(() => delete root.dataset.themeSwitch).catch(() => {});
    return;
  }

  // Fallback: lay the old background over the page and fade it out after the swap.
  commit();
  if (fading) return;
  fading = true;
  const veil = document.createElement('div');
  veil.setAttribute('aria-hidden', 'true');
  veil.style.cssText = `position:fixed;inset:0;z-index:2500;pointer-events:none;background:${from === 'dark' ? '#1d120d' : '#f6e7c8'};opacity:0.85;transition:opacity 260ms ease-out`;
  document.body.appendChild(veil);
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      veil.style.opacity = '0';
      window.setTimeout(() => {
        veil.remove();
        fading = false;
      }, 300);
    }),
  );
}

function originPoint(origin?: Element | { x: number; y: number } | null): { x: number; y: number } {
  if (origin && 'getBoundingClientRect' in origin) {
    const b = origin.getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  }
  if (origin) return origin;
  return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
}
