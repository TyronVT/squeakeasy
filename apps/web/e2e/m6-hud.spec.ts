import { expect, test, type ConsoleMessage, type Locator, type Page } from '@playwright/test';
import { isConsoleProblem } from './console';
import { fileURLToPath } from 'node:url';

// M6 HUD on phones (SPEC §13 "HUD collapses; no horizontal scroll at 360 px"), after the "Burrow Ops"
// revision (docs/ui-revision.md "Global HUD"): a compact top bar (Back, Home, title, More) with the
// resource strip under it, no bottom tab bar; the quick nav, clock, time skip, observer switch and
// Settings live in the "More" sheet. Desktop keeps all of it in the top bar.

const shot = (name: string) => fileURLToPath(new URL(`../../../docs/shots/${name}.png`, import.meta.url));

function collectConsole(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (m: ConsoleMessage) => {
    if (isConsoleProblem(m)) problems.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  return problems;
}

async function open(page: Page, path = '/') {
  await page.goto(path);
  await expect(page.getByTestId('hud-pantry')).not.toHaveText('…');
}

const PAGES = [
  { path: '/', name: 'home', current: null },
  { path: '/burrow', name: 'burrow', current: 'My burrow' },
  { path: '/raid', name: 'raid', current: 'Raid' },
  { path: '/upgrades', name: 'upgrades', current: 'Upgrades' },
  { path: '/log', name: 'log', current: 'Chain log' },
] as const;

const RESOURCES = ['hud-pantry', 'hud-vault', 'hud-energy', 'hud-trophies'] as const;

const moreButton = (page: Page) => page.getByRole('button', { name: 'More' });
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Your burrow' });
const quickNav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const resources = (page: Page) => page.getByTestId('hud');
const toastGone = (page: Page) => expect(page.getByTestId('toast')).toHaveCount(0, { timeout: 5000 });

/** Open "More" and wait for its drop-in to settle (clicks on a moving target make Playwright scroll). */
async function openMore(page: Page): Promise<Locator> {
  await moreButton(page).click();
  await expect(moreButton(page)).toHaveAttribute('aria-expanded', 'true');
  const s = sheet(page);
  await expect(s).toBeVisible();
  await s.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  return s;
}

test.describe('phone 360 x 740', () => {
  test.use({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });

  test('every page: no sideways scroll, compact HUD, quick nav in More', async ({ page }) => {
    const problems = collectConsole(page);
    for (const p of PAGES) {
      await open(page, p.path);
      const [scroll, inner] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
      expect(scroll, `${p.path} overflows sideways`).toBeLessThanOrEqual(inner);

      // The resource strip: one compact row with all four readouts on screen.
      const hud = (await resources(page).boundingBox())!;
      expect(hud.height, `${p.path} resource strip height`).toBeLessThanOrEqual(130);
      for (const id of RESOURCES) await expect(page.getByTestId(id), `${p.path} ${id}`).toBeInViewport();
      if (p.current) {
        // Game and menu screens: the top bar has Home and fits above the content.
        await expect(page.getByRole('link', { name: 'Squeakeasy home' })).toBeVisible();
        const bar = (await page.locator('header').first().boundingBox())!;
        expect(bar.height, `${p.path} top bar height`).toBeLessThanOrEqual(140);
      }
      await expect(moreButton(page)).toBeVisible();
      // The desktop row of controls is tucked away in "More".
      await expect(page.getByRole('button', { name: '+1h' })).toBeHidden();
      // No bottom tab bar any more (SPEC §13 keeps the variable).
      expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bottom-nav-h').trim())).toBe('0px');

      const s = await openMore(page);
      if (p.current) {
        // The quick nav lives in the sheet: big targets, the current screen marked.
        const nav = s.getByRole('navigation', { name: 'Main' });
        const links = nav.getByRole('link');
        expect(await links.count()).toBe(4);
        for (const link of await links.all()) {
          const b = (await link.boundingBox())!;
          const name = await link.getAttribute('aria-label');
          expect(b.height, `${name} height`).toBeGreaterThanOrEqual(44);
          expect(b.width, `${name} width`).toBeGreaterThanOrEqual(44);
        }
        await expect(nav.getByRole('link', { name: new RegExp(`^${p.current}`) })).toHaveAttribute('aria-current', 'page');
        await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
      } else {
        // Home: its tiles are the navigation.
        await expect(quickNav(page)).toHaveCount(0);
      }
      await page.keyboard.press('Escape');
      await expect(s).toBeHidden();

      await toastGone(page);
      await page.screenshot({ path: shot(`M6-hud-${p.name}`) });
    }
    expect(problems).toEqual([]);
  });

  test('More opens and closes (Escape, outside tap, close button); +1h inside moves the clock', async ({ page }) => {
    const problems = collectConsole(page);
    await open(page, '/upgrades');
    await expect(sheet(page)).toBeHidden();

    let s = await openMore(page);
    await expect(s).toBeFocused();
    for (const id of ['pantry', 'vault', 'energy', 'trophies', 'shutters', 'clock']) await expect(page.getByTestId(`hud-${id}`)).toBeVisible();
    await expect(resources(page)).toContainText('Bronze league');
    await expect(s).toContainText('+120 gold/h');
    await expect(page.getByTestId('hud-clock')).toHaveText('Day 1 · 08:00');
    await s.getByRole('button', { name: '+1h' }).click();
    await expect(page.getByTestId('hud-clock')).toHaveText('Day 1 · 09:00');
    await expect(page.getByTestId('hud-pantry')).toHaveText('720');
    await toastGone(page);
    await page.screenshot({ path: shot('M6-hud-more') });

    await page.keyboard.press('Escape');
    await expect(s).toBeHidden();
    await expect(moreButton(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(moreButton(page)).toBeFocused();
    // The resource strip followed the clock.
    await expect(page.getByTestId('hud-pantry')).toHaveText('720');

    s = await openMore(page);
    await page.touchscreen.tap(180, 640); // the dimmed page below the sheet
    await expect(s).toBeHidden();

    s = await openMore(page);
    await s.getByRole('button', { name: 'Close' }).click();
    await expect(s).toBeHidden();
    await expect(moreButton(page)).toBeFocused();

    // Settings is a disclosure inside the sheet; Escape closes it first, then the sheet.
    s = await openMore(page);
    const settings = s.getByRole('button', { name: 'Settings' });
    await settings.click();
    await expect(settings).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('checkbox', { name: /Reduce motion/ })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(settings).toHaveAttribute('aria-expanded', 'false');
    await expect(s).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(s).toBeHidden();

    // Travelling from the sheet's quick nav closes the sheet.
    s = await openMore(page);
    await s.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Chain log' }).click();
    await expect(page).toHaveURL(/\/log$/);
    await expect(s).toBeHidden();
    expect(problems).toEqual([]);
  });

  test('chain observer switch swaps the resource strip for handles', async ({ page }) => {
    const problems = collectConsole(page);
    await open(page);
    const strip = resources(page);
    await expect(strip).toContainText('600');
    const s = await openMore(page);
    const observer = s.getByRole('switch', { name: 'Chain observer view' });
    await s.getByText('Chain observer view').click();
    await expect(observer).toBeChecked();
    await expect(page.getByTestId('hud-pantry')).toContainText(/0x[0-9a-f]{4}…[0-9a-f]{2}/);
    await page.keyboard.press('Escape');
    await expect(strip.locator('[data-handle]')).toHaveCount(2);
    await expect(page.getByTestId('hud-pantry')).not.toContainText('600');
    await expect(page.getByTestId('hud-vault')).not.toContainText('400');
    const [scroll, inner] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    expect(scroll).toBeLessThanOrEqual(inner);
    // Handle chips stay readable: inside the strip and on screen, not clipped.
    for (const h of await strip.locator('[data-handle]').all()) {
      await expect(h).toBeInViewport({ ratio: 1 });
      const clipped = await h.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const c = el.closest('[data-testid="hud"]')!.getBoundingClientRect();
        return r.left < c.left - 0.5 || r.right > c.right + 0.5;
      });
      expect(clipped).toBe(false);
    }
    await toastGone(page);
    await page.screenshot({ path: shot('M6-hud-observer') });

    // Stays on across navigation.
    await page.getByRole('link', { name: 'Upgrades' }).click();
    await expect(page).toHaveURL(/\/upgrades$/);
    await expect(resources(page).locator('[data-handle]')).toHaveCount(2);
    await (await openMore(page)).getByText('Chain observer view').click();
    await expect(page.getByTestId('hud-pantry')).toHaveText('600');
    expect(problems).toEqual([]);
  });

  test('Sleep 8h: report pill in More, notice bar, toast under the top bar', async ({ page }) => {
    const problems = collectConsole(page);
    await open(page, '/log');
    let s = await openMore(page);
    await s.getByRole('button', { name: 'Sleep 8h' }).click();
    await expect(page.getByTestId('hud-clock')).toHaveText('Day 1 · 16:00');
    await page.keyboard.press('Escape');

    const toast = page.getByTestId('toast');
    await expect(toast).toContainText('raided your burrow while you slept');
    await expect(toast).toBeInViewport();
    const t = (await toast.boundingBox())!;
    const strip = (await resources(page).boundingBox())!;
    expect(t.y, 'toast clears the resource strip').toBeGreaterThanOrEqual(strip.y + strip.height - 1);

    const notice = page.getByTestId('raid-notice');
    await expect(notice).toBeInViewport();
    await expect(notice.getByRole('link', { name: 'See the report' })).toHaveAttribute('href', '/burrow');
    await page.screenshot({ path: shot('M6-hud-raided') });

    // More carries a "!" while the report is unseen; inside, the pill sits on My burrow.
    await expect(page.getByTestId('more-report-pill')).toBeVisible();
    s = await openMore(page);
    const nav = s.getByRole('navigation', { name: 'Main' });
    await expect(nav.getByTestId('nav-report-pill')).toBeVisible();
    await expect(nav.getByRole('link', { name: /My burrow.*new raid report/ })).toBeVisible();
    expect(problems).toEqual([]);
  });
});

test.describe('desktop 1280: everything in the top bar', () => {
  test('no bottom tab bar, no More, controls in the top bar', async ({ page }) => {
    const problems = collectConsole(page);
    await open(page, '/upgrades');
    await expect(moreButton(page)).toBeHidden();
    const nav = quickNav(page);
    await expect(nav).toBeVisible();
    expect(await nav.evaluate((el) => !!el.closest('header'))).toBe(true);
    const navBox = (await nav.boundingBox())!;
    const bar = (await page.locator('header').first().boundingBox())!;
    expect(navBox.y + navBox.height).toBeLessThanOrEqual(bar.y + bar.height + 1);
    for (const name of ['+1h', 'Sleep 8h', 'Settings']) await expect(page.getByRole('button', { name })).toBeVisible();
    await expect(page.getByRole('switch', { name: 'Chain observer view' })).toBeAttached();
    for (const id of RESOURCES) await expect(page.getByTestId(id)).toBeVisible();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bottom-nav-h').trim())).toBe('0px');
    expect(problems).toEqual([]);
  });
});
