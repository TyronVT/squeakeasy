import { expect, test, type Browser, type Page } from '@playwright/test';
import { isConsoleProblem } from './console';

/**
 * Light / dark / auto theme (docs/ui-revision.md "Theming"):
 *  - Settings has a "Theme" group with Auto / Light / Dark radios; the choice paints <html> and survives a reload;
 *  - Auto follows the device's colour scheme, live;
 *  - no flash: the inline <head> script paints the right theme before the body is parsed and before
 *    hydration, and nothing repaints it afterwards;
 *  - every page loads with a clean console in both themes, including a live switch.
 * axe in both themes lives in m7-a11y.spec.ts (every page and state, desktop + phone).
 * Runs on the production build.
 */

type Theme = 'light' | 'dark';
const KEY = 'squeakeasy.settings';
const BG: Record<Theme, string> = { dark: 'rgb(29, 18, 13)', light: 'rgb(246, 231, 200)' };
const THEME_COLOR: Record<Theme, string> = { dark: '#1d120d', light: '#f6e7c8' };

function watchConsole(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (isConsoleProblem(m)) problems.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  return problems;
}

/** Fresh mock world on the first load only (reloads keep the world and the settings). */
async function fresh(page: Page): Promise<void> {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('theme-e2e')) return;
    sessionStorage.setItem('theme-e2e', '1');
    localStorage.clear();
    localStorage.setItem('squeakeasy.onboarded', '1'); // e2e/onboarded.ts
  });
}

const hudReady = (page: Page) => expect(page.getByTestId('hud-pantry')).not.toHaveText('…');

/** The painted theme: attribute, color-scheme, page colour and browser tint all agree. */
async function expectPainted(page: Page, theme: Theme): Promise<void> {
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-theme', theme);
  await expect(html).toHaveCSS('color-scheme', theme);
  await expect(html).toHaveCSS('background-color', BG[theme]);
  // One tint only: a React-owned meta retinted before hydration used to be duplicated by React.
  await expect(page.locator('meta[name="theme-color"]')).toHaveCount(1);
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', THEME_COLOR[theme]);
}

const storedTheme = (page: Page) =>
  page.evaluate((k) => (JSON.parse(localStorage.getItem(k) ?? '{}') as { theme?: string }).theme, KEY);

/** Opens Settings (desktop: the top bar; phones: inside the "More" sheet) and returns the Theme group. */
async function openTheme(page: Page, phone = false) {
  if (phone) {
    await page.getByRole('button', { name: 'More' }).click();
    const sheet = page.getByRole('dialog', { name: 'Your burrow' });
    await expect(sheet).toBeVisible();
    await sheet.getByRole('button', { name: 'Settings' }).click();
  } else {
    await page.getByRole('button', { name: 'Settings' }).click();
  }
  const group = page.getByRole('group', { name: 'Theme' });
  await expect(group).toBeVisible();
  return group;
}

const radio = (group: ReturnType<Page['getByRole']>, name: string) => group.getByRole('radio', { name, exact: true });

test.describe('theme setting', () => {
  test('Settings: Auto / Light / Dark radios switch the paint and persist across reloads', async ({ page }) => {
    const problems = watchConsole(page);
    await fresh(page);
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/');
    await hudReady(page);

    let group = await openTheme(page);
    await expect(group.getByRole('radio')).toHaveCount(3);
    await expect(radio(group, 'Auto (match device)')).toBeChecked();
    await expect(radio(group, 'Light')).not.toBeChecked();
    await expect(radio(group, 'Dark')).not.toBeChecked();
    await expectPainted(page, 'dark');

    // Light wins over a dark device, and is saved.
    await radio(group, 'Light').click();
    await expect(radio(group, 'Light')).toBeChecked();
    await expectPainted(page, 'light');
    expect(await storedTheme(page)).toBe('light');
    await page.reload();
    await hudReady(page);
    await expectPainted(page, 'light');
    group = await openTheme(page);
    await expect(radio(group, 'Light')).toBeChecked();

    // Dark wins over a light device.
    await page.emulateMedia({ colorScheme: 'light' });
    await radio(group, 'Dark').click();
    await expect(radio(group, 'Dark')).toBeChecked();
    await expectPainted(page, 'dark');
    expect(await storedTheme(page)).toBe('dark');
    await page.reload();
    await hudReady(page);
    await expectPainted(page, 'dark');
    group = await openTheme(page);
    await expect(radio(group, 'Dark')).toBeChecked();

    // Back to Auto: follows the (light) device again, and says so.
    await radio(group, 'Auto (match device)').click();
    await expect(radio(group, 'Auto (match device)')).toBeChecked();
    await expectPainted(page, 'light');
    expect(await storedTheme(page)).toBe('auto');
    await expect(radio(group, 'Auto (match device)')).toHaveAccessibleDescription(/light right now/);
    await page.reload();
    await hudReady(page);
    await expectPainted(page, 'light');

    expect(problems, 'console errors/warnings').toEqual([]);
  });

  test('phone: the Theme radios live in the More sheet and switch the paint', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, colorScheme: 'dark' });
    const page = await ctx.newPage();
    const problems = watchConsole(page);
    await fresh(page);
    await page.goto('/');
    await hudReady(page);
    const group = await openTheme(page, true);
    await radio(group, 'Light').click();
    await expect(radio(group, 'Light')).toBeChecked();
    await expectPainted(page, 'light');
    await radio(group, 'Dark').click();
    await expect(radio(group, 'Dark')).toBeChecked();
    await expectPainted(page, 'dark');
    expect(problems, 'console errors/warnings').toEqual([]);
    await ctx.close();
  });

  test('Auto follows the device colour scheme, live', async ({ page }) => {
    const problems = watchConsole(page);
    await fresh(page);
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/burrow');
    await page.waitForFunction(() => window.__squeakeasyBurrow?.ready === true, null, { timeout: 60_000 });
    await expectPainted(page, 'light');
    await page.emulateMedia({ colorScheme: 'dark' });
    await expectPainted(page, 'dark');
    await page.emulateMedia({ colorScheme: 'light' });
    await expectPainted(page, 'light');
    // An explicit choice stops following the device.
    await page.evaluate((k) => {
      const o = JSON.parse(localStorage.getItem(k) ?? '{}') as Record<string, unknown>;
      localStorage.setItem(k, JSON.stringify({ ...o, theme: 'light' }));
    }, KEY);
    await page.reload();
    await page.waitForFunction(() => window.__squeakeasyBurrow?.ready === true, null, { timeout: 60_000 });
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.waitForTimeout(300);
    await expectPainted(page, 'light');
    expect(problems, 'console errors/warnings').toEqual([]);
  });
});

test.describe('no flash: the theme is painted before the body and before hydration', () => {
  const cases: { stored: string | null; device: Theme; want: Theme }[] = [
    { stored: null, device: 'light', want: 'light' },
    { stored: null, device: 'dark', want: 'dark' },
    { stored: 'auto', device: 'light', want: 'light' },
    { stored: 'light', device: 'dark', want: 'light' },
    { stored: 'dark', device: 'light', want: 'dark' },
    { stored: 'bogus', device: 'dark', want: 'dark' },
  ];

  /** A context with the saved setting in place and a log of every data-theme write on <html>. */
  async function open(browser: Browser, stored: string | null, device: Theme, scripts: boolean) {
    const ctx = await browser.newContext({ colorScheme: device });
    await ctx.addInitScript(
      ([k, theme]) => {
        if (theme === null) localStorage.removeItem(k);
        else localStorage.setItem(k, JSON.stringify({ theme }));
        const log: { theme: string | null; body: boolean }[] = [];
        (window as unknown as { __themeLog: typeof log }).__themeLog = log;
        new MutationObserver((records) => {
          for (const r of records) {
            if (r.target === document.documentElement) log.push({ theme: document.documentElement.getAttribute('data-theme'), body: !!document.body });
          }
        }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-theme'] });
      },
      [KEY, stored] as const,
    );
    // Without the app's JS there is no hydration at all: only the inline <head> script can paint.
    if (!scripts) await ctx.route('**/_next/static/chunks/**', (r) => r.abort());
    return ctx;
  }

  for (const { stored, device, want } of cases) {
    test(`saved ${stored ?? 'nothing'}, device ${device} -> ${want}`, async ({ browser }) => {
      // 1. Before hydration (app JS blocked), right at DOMContentLoaded.
      let ctx = await open(browser, stored, device, false);
      let page = await ctx.newPage();
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      const early = await page.evaluate(() => ({
        theme: document.documentElement.dataset.theme,
        scheme: document.documentElement.style.colorScheme,
        bg: getComputedStyle(document.documentElement).backgroundColor,
        log: (window as unknown as { __themeLog: unknown[] }).__themeLog,
      }));
      expect(early.theme).toBe(want);
      expect(early.scheme).toBe(want);
      expect(early.bg).toBe(BG[want]);
      // Set exactly once, while <head> was parsing (before any body content could paint).
      expect(early.log).toEqual([{ theme: want, body: false }]);
      await ctx.close();

      // 2. With the app: hydration and the theme sync never repaint a different theme.
      ctx = await open(browser, stored, device, true);
      page = await ctx.newPage();
      const problems = watchConsole(page);
      await page.goto('/');
      await hudReady(page);
      await page.waitForTimeout(300);
      await expectPainted(page, want);
      const log = await page.evaluate(() => (window as unknown as { __themeLog: { theme: string | null }[] }).__themeLog);
      expect(log.map((e) => e.theme)).toEqual([want]);
      expect(problems, 'console errors/warnings (hydration mismatches included)').toEqual([]);
      await ctx.close();
    });
  }
});

test.describe('clean console on every page in both themes', () => {
  for (const theme of ['dark', 'light'] as const) {
    test(`${theme}: /, /burrow, /raid, /upgrades, /log, then a live switch`, async ({ browser }) => {
      test.setTimeout(180_000);
      const ctx = await browser.newContext({ colorScheme: theme, viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();
      const problems = watchConsole(page);
      await fresh(page);

      await page.goto('/');
      await hudReady(page);
      await expectPainted(page, theme);
      await page.waitForTimeout(800);

      await page.goto('/burrow');
      await page.waitForFunction(() => window.__squeakeasyBurrow?.ready === true, null, { timeout: 60_000 });
      await expectPainted(page, theme);

      await page.goto('/raid');
      await expect(page.getByRole('heading', { name: 'Pick a target' })).toBeVisible({ timeout: 60_000 });
      await page.getByTestId('target-card').filter({ hasText: 'Bandit camp' }).first().getByRole('button', { name: 'Raid · 1 energy' }).click();
      await expect(page.getByRole('heading', { name: 'Pick your crew' })).toBeVisible();
      await expectPainted(page, theme);
      await page.getByRole('button', { name: 'Pick a route' }).click();
      await expect(page.locator('[data-testid="raid-stage"] button[data-col]')).toHaveCount(28, { timeout: 60_000 });
      await expectPainted(page, theme);

      await page.goto('/upgrades');
      await hudReady(page);
      await expectPainted(page, theme);

      await page.goto('/log');
      await hudReady(page);
      await expectPainted(page, theme);

      // Live switch on the splash (Pixi re-tints in place) and on the burrow stage.
      const other: Theme = theme === 'dark' ? 'light' : 'dark';
      await page.goto('/');
      await hudReady(page);
      await page.waitForTimeout(800);
      let group = await openTheme(page);
      await radio(group, other === 'light' ? 'Light' : 'Dark').click();
      await expect(radio(group, other === 'light' ? 'Light' : 'Dark')).toBeChecked();
      await expectPainted(page, other);
      await page.waitForTimeout(1000);
      await page.goto('/burrow');
      await page.waitForFunction(() => window.__squeakeasyBurrow?.ready === true, null, { timeout: 60_000 });
      group = await openTheme(page);
      await radio(group, 'Auto (match device)').click();
      await expect(radio(group, 'Auto (match device)')).toBeChecked();
      await expectPainted(page, theme);
      await page.waitForTimeout(1000);

      expect(problems, 'console errors/warnings').toEqual([]);
      await ctx.close();
    });
  }
});
