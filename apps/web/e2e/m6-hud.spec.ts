import { expect, test, type ConsoleMessage, type Locator, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

// M6 HUD on phones (SPEC §13 "HUD collapses; no horizontal scroll at 360 px"): slim top bar + glance
// strip, bottom tab bar, everything else in the "More" sheet. Desktop must stay as it was in M5.

const shot = (name: string) => fileURLToPath(new URL(`../../../docs/shots/${name}.png`, import.meta.url));

function collectConsole(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (m: ConsoleMessage) => {
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text()}`);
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

const moreButton = (page: Page) => page.getByRole('button', { name: 'More' });
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Your burrow' });
const tabBar = (page: Page) => page.getByRole('navigation', { name: 'Main' });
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

  test('every page: no sideways scroll, compact HUD, bottom tab bar', async ({ page }) => {
    const problems = collectConsole(page);
    for (const p of PAGES) {
      await open(page, p.path);
      const [scroll, inner] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
      expect(scroll, `${p.path} overflows sideways`).toBeLessThanOrEqual(inner);

      const hud = await page.getByTestId('hud').boundingBox();
      expect(hud!.height, `${p.path} HUD height`).toBeLessThanOrEqual(130);
      await expect(page.getByRole('list', { name: 'Burrow at a glance' }).getByRole('listitem')).toHaveCount(4);
      await expect(page.getByRole('link', { name: 'Squeakeasy home' })).toBeVisible();
      await expect(moreButton(page)).toBeVisible();
      // The desktop row of controls is tucked away in "More".
      await expect(page.getByRole('button', { name: '+1h' })).toBeHidden();

      const nav = tabBar(page);
      await expect(nav).toBeInViewport();
      const navBox = (await nav.boundingBox())!;
      expect(navBox.y + navBox.height).toBeCloseTo(740, 0);
      const links = nav.getByRole('link');
      expect(await links.count()).toBeGreaterThanOrEqual(4);
      for (const link of await links.all()) {
        const b = (await link.boundingBox())!;
        expect(b.height, `${await link.textContent()} tab height`).toBeGreaterThanOrEqual(44);
        expect(b.width, `${await link.textContent()} tab width`).toBeGreaterThanOrEqual(44);
      }
      if (p.current) await expect(nav.getByRole('link', { name: new RegExp(`^${p.current}`) })).toHaveAttribute('aria-current', 'page');
      else await expect(nav.locator('[aria-current="page"]')).toHaveCount(0);
      // Content can scroll clear of the tab bar.
      const pad = await page.evaluate(() => parseFloat(getComputedStyle(document.body).paddingBottom));
      expect(pad).toBeGreaterThanOrEqual(navBox.height - 1);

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
    await expect(s).toContainText('Bronze league');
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
    // The glance strip followed the clock.
    await expect(page.getByRole('list', { name: 'Burrow at a glance' })).toContainText('720');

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

    // Moving to another tab closes the sheet.
    s = await openMore(page);
    await tabBar(page).getByRole('link', { name: 'Chain log' }).click();
    await expect(page).toHaveURL(/\/log$/);
    await expect(s).toBeHidden();
    expect(problems).toEqual([]);
  });

  test('chain observer switch swaps the glance chips for handles', async ({ page }) => {
    const problems = collectConsole(page);
    await open(page);
    const glance = page.getByRole('list', { name: 'Burrow at a glance' });
    await expect(glance).toContainText('600');
    const s = await openMore(page);
    const observer = s.getByRole('switch', { name: 'Chain observer view' });
    await s.getByText('Chain observer view').click();
    await expect(observer).toBeChecked();
    await expect(page.getByTestId('hud-pantry')).toContainText(/0x[0-9a-f]{4}…[0-9a-f]{2}/);
    await page.keyboard.press('Escape');
    await expect(glance.locator('[data-handle]')).toHaveCount(2);
    await expect(glance).not.toContainText('600');
    await expect(glance).not.toContainText('400');
    const [scroll, inner] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    expect(scroll).toBeLessThanOrEqual(inner);
    // Handle chips stay readable: not clipped by their sticker.
    for (const h of await glance.locator('[data-handle]').all()) {
      const clipped = await h.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const c = el.closest('li')!.getBoundingClientRect();
        return r.left < c.left || r.right > c.right;
      });
      expect(clipped).toBe(false);
    }
    await toastGone(page);
    await page.screenshot({ path: shot('M6-hud-observer') });

    // Stays on across tab navigation.
    await tabBar(page).getByRole('link', { name: 'Upgrades' }).click();
    await expect(page).toHaveURL(/\/upgrades$/);
    await expect(glance.locator('[data-handle]')).toHaveCount(2);
    await (await openMore(page)).getByText('Chain observer view').click();
    await expect(page.getByTestId('hud-pantry')).toHaveText('600');
    expect(problems).toEqual([]);
  });

  test('Sleep 8h: report pill on the tab bar, notice bar, toast above the tab bar', async ({ page }) => {
    const problems = collectConsole(page);
    await open(page, '/log');
    const s = await openMore(page);
    await s.getByRole('button', { name: 'Sleep 8h' }).click();
    await expect(page.getByTestId('hud-clock')).toHaveText('Day 1 · 16:00');
    await page.keyboard.press('Escape');

    const toast = page.getByTestId('toast');
    await expect(toast).toContainText('raided your burrow while you slept');
    const t = (await toast.boundingBox())!;
    const n = (await tabBar(page).boundingBox())!;
    expect(t.y + t.height, 'toast clears the tab bar').toBeLessThanOrEqual(n.y);

    const pill = tabBar(page).getByTestId('nav-report-pill');
    await expect(pill).toBeVisible();
    await expect(tabBar(page).getByRole('link', { name: /My burrow.*new raid report/ })).toBeVisible();
    const notice = page.getByTestId('raid-notice');
    await expect(notice).toBeInViewport();
    await expect(notice.getByRole('link', { name: 'See the report' })).toHaveAttribute('href', '/burrow');
    await page.screenshot({ path: shot('M6-hud-raided') });
    expect(problems).toEqual([]);
  });
});

test.describe('desktop 1280 stays as in M5', () => {
  test('no bottom tab bar, no More, controls in the top row', async ({ page }) => {
    const problems = collectConsole(page);
    await open(page, '/upgrades');
    await expect(moreButton(page)).toBeHidden();
    await expect(page.getByRole('list', { name: 'Burrow at a glance' })).toBeHidden();
    const nav = tabBar(page);
    expect(await nav.evaluate((el) => getComputedStyle(el).position)).not.toBe('fixed');
    const navBox = (await nav.boundingBox())!;
    const hud = (await page.getByTestId('hud').boundingBox())!;
    expect(navBox.y + navBox.height).toBeLessThanOrEqual(hud.y + hud.height);
    for (const name of ['+1h', 'Sleep 8h', 'Settings']) await expect(page.getByRole('button', { name })).toBeVisible();
    await expect(page.getByRole('switch', { name: 'Chain observer view' })).toBeAttached();
    await expect(page.getByTestId('hud-trophies')).toBeVisible();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bottom-nav-h').trim())).toBe('0px');
    expect(problems).toEqual([]);
  });
});
