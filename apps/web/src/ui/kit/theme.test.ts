import { describe, expect, it } from 'vitest';
import { parseSettings } from '@/store/useGame';
import { parseThemeSetting, resolveTheme, SETTINGS_KEY, THEME_COLOR, THEME_INIT_SCRIPT, type ThemeSetting } from './themeCore';

describe('resolveTheme', () => {
  it('follows the OS under auto', () => {
    expect(resolveTheme('auto', true)).toBe('dark');
    expect(resolveTheme('auto', false)).toBe('light');
  });
  it('an explicit choice wins over the OS', () => {
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('light', false)).toBe('light');
    expect(resolveTheme('dark', true)).toBe('dark');
    expect(resolveTheme('dark', false)).toBe('dark');
  });
});

describe('parseThemeSetting', () => {
  it('keeps known values and maps everything else to auto', () => {
    expect(parseThemeSetting('light')).toBe('light');
    expect(parseThemeSetting('dark')).toBe('dark');
    expect(parseThemeSetting('auto')).toBe('auto');
    for (const junk of [undefined, null, '', 'Light', 'sepia', 1, true, {}, []]) expect(parseThemeSetting(junk)).toBe('auto');
  });
});

describe('parseSettings (theme field)', () => {
  it('defaults to auto with nothing stored, junk JSON, or an old save without the field', () => {
    expect(parseSettings(null).theme).toBe('auto');
    expect(parseSettings('{not json').theme).toBe('auto');
    expect(parseSettings(JSON.stringify({ latency: 'sepolia', wobble: false })).theme).toBe('auto');
  });
  it('reads a saved theme and keeps the other settings', () => {
    const s = parseSettings(JSON.stringify({ latency: 'sepolia', reducedMotion: true, graphics: 'low', wobble: false, theme: 'light' }));
    expect(s).toEqual({ latency: 'sepolia', reducedMotion: true, graphics: 'low', wobble: false, theme: 'light' });
  });
  it('invalid theme values fall back to auto', () => {
    for (const theme of ['Dark', 'system', 0, null, { a: 1 }]) expect(parseSettings(JSON.stringify({ theme })).theme).toBe('auto');
  });
});

/** Runs the <head> script against a fake document, as the browser would before first paint. */
function runInitScript(stored: string | null, prefersDark: boolean) {
  // No theme-color meta in the server HTML: the script creates it in <head>.
  const meta = { attrs: {} as Record<string, string>, setAttribute(k: string, v: string) { this.attrs[k] = v; } };
  const head: unknown[] = [];
  const root = { dataset: {} as Record<string, string>, style: { colorScheme: '' } };
  const document = { documentElement: root, head: { appendChild: (n: unknown) => head.push(n) }, querySelector: () => null, createElement: () => meta };
  const localStorage = { getItem: (k: string) => (k === SETTINGS_KEY ? stored : null) };
  const window = { matchMedia: (q: string) => ({ matches: q === '(prefers-color-scheme: dark)' && prefersDark }) };
  new Function('document', 'localStorage', 'window', THEME_INIT_SCRIPT)(document, localStorage, window);
  expect(head).toEqual([meta]);
  expect(meta.attrs.name).toBe('theme-color');
  return { theme: root.dataset.theme, scheme: root.style.colorScheme, tint: meta.attrs.content };
}

describe('THEME_INIT_SCRIPT', () => {
  const settings: (ThemeSetting | 'junk' | null)[] = ['auto', 'light', 'dark', 'junk', null];
  it.each(settings.flatMap((s) => [true, false].map((os) => [s, os] as const)))('setting %s, OS dark %s matches resolveTheme', (setting, os) => {
    const stored = setting === null ? null : JSON.stringify({ theme: setting });
    const want = resolveTheme(parseThemeSetting(setting), os);
    expect(runInitScript(stored, os)).toEqual({ theme: want, scheme: want, tint: THEME_COLOR[want] });
  });
  it('survives unreadable storage', () => {
    expect(runInitScript('{oops', false).theme).toBe('light');
  });
});
