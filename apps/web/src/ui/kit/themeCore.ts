// Theme plumbing with no React or store imports (docs/ui-revision.md "Theming"), so the store,
// the no-flash <head> script and the unit tests can all share it.

/** The settings object every persisted UI preference lives in (src/store/useGame.ts). */
export const SETTINGS_KEY = 'squeakeasy.settings';

/** What the player picked in Settings. 'auto' follows the device. */
export type ThemeSetting = 'auto' | 'light' | 'dark';
/** What is painted: `<html data-theme>`. */
export type ResolvedTheme = 'light' | 'dark';

export const THEME_SETTINGS: readonly ThemeSetting[] = ['auto', 'light', 'dark'];

/** Browser chrome tint per theme (the address bar on phones): the page background. */
export const THEME_COLOR: Record<ResolvedTheme, string> = { dark: '#1d120d', light: '#f6e7c8' };

/** Anything that is not a known setting (old saves, junk) means 'auto'. */
export function parseThemeSetting(v: unknown): ThemeSetting {
  return v === 'light' || v === 'dark' ? v : 'auto';
}

/** Setting + the OS `prefers-color-scheme: dark` answer -> the theme to paint. */
export function resolveTheme(setting: ThemeSetting, prefersDark: boolean): ResolvedTheme {
  if (setting === 'auto') return prefersDark ? 'dark' : 'light';
  return setting;
}

/**
 * Paints a theme on <html>: the attribute the CSS keys on, `color-scheme`, and the browser tint.
 * The `<meta name="theme-color">` is ours alone (created by the <head> script, not by Next's
 * `viewport.themeColor`): React 19 matches hoisted metas by `content`, so retinting a React-owned
 * meta before hydration made React add a second, stale one.
 */
export function applyTheme(theme: ResolvedTheme, doc: Document = document): void {
  const root = doc.documentElement;
  if (root.dataset.theme !== theme) root.dataset.theme = theme;
  root.style.colorScheme = theme;
  let meta = doc.querySelector('meta[name="theme-color"]');
  if (!meta) {
    meta = doc.createElement('meta');
    meta.setAttribute('name', 'theme-color');
    doc.head.appendChild(meta);
  }
  if (meta.getAttribute('content') !== THEME_COLOR[theme]) meta.setAttribute('content', THEME_COLOR[theme]);
}

/**
 * Blocking inline script for <head> (app/layout.tsx): paints the stored theme before first paint,
 * so a light player never sees a dark flash (or the reverse). Mirrors parseThemeSetting +
 * resolveTheme + applyTheme; keep them in step (theme.test.ts runs it against them).
 */
export const THEME_INIT_SCRIPT = `(function(){try{var d=document.documentElement,s='auto';try{var o=JSON.parse(localStorage.getItem('${SETTINGS_KEY}')||'null');if(o&&(o.theme==='light'||o.theme==='dark'))s=o.theme}catch(e){}var t=s==='auto'?(window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):s;d.dataset.theme=t;d.style.colorScheme=t;var m=document.querySelector('meta[name="theme-color"]');if(!m){m=document.createElement('meta');m.setAttribute('name','theme-color');document.head.appendChild(m)}m.setAttribute('content',t==='dark'?'${THEME_COLOR.dark}':'${THEME_COLOR.light}')}catch(e){}})();`;
