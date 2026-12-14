import { expect, test, type ConsoleMessage, type Page } from '@playwright/test';
import { isConsoleProblem } from './console';
import { fileURLToPath } from 'node:url';

// M5 shell: HUD, home, upgrades and chain log on the mock client (each test = fresh localStorage).

const shot = (name: string) => fileURLToPath(new URL(`../test-results/shots/${name}.png`, import.meta.url));

function collectConsole(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (m: ConsoleMessage) => {
    if (isConsoleProblem(m)) problems.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  return problems;
}

/** Open a page and wait for the first game snapshot in the HUD. */
async function open(page: Page, path = '/') {
  await page.goto(path);
  await expect(page.getByTestId('hud-pantry')).not.toHaveText('…');
}

const pantry = (page: Page) => page.getByTestId('hud-pantry');
const clock = (page: Page) => page.getByTestId('hud-clock');
const toastGone = (page: Page) => expect(page.getByTestId('toast')).toHaveCount(0, { timeout: 5000 });

test('HUD shows the stats; +1h moves the clock and fills the pantry', async ({ page }) => {
  const problems = collectConsole(page);
  await open(page);
  await expect(pantry(page)).toHaveText('600');
  await expect(page.getByTestId('hud-vault')).toHaveText('400');
  await expect(page.getByTestId('hud-energy')).toHaveText('5/5');
  await expect(page.getByTestId('hud-trophies')).toHaveText('120');
  await expect(page.getByTestId('hud')).toContainText('Bronze league');
  await expect(page.getByTestId('hud-shutters')).toHaveText('Up');
  await expect(clock(page)).toHaveText('Day 1 · 08:00');
  await expect(page.getByRole('link', { name: /Raid\s*5 energy/ })).toBeVisible();

  await page.getByRole('button', { name: '+1h' }).click();
  await expect(clock(page)).toHaveText('Day 1 · 09:00');
  await expect(pantry(page)).toHaveText('720');
  expect(problems).toEqual([]);
});

test('Sleep 8h gets you raided: notice bar, nav pill, toast', async ({ page }) => {
  const problems = collectConsole(page);
  await open(page, '/upgrades');
  await page.getByRole('button', { name: 'Sleep 8h' }).click();
  await expect(clock(page)).toHaveText('Day 1 · 16:00');
  const notice = page.getByTestId('raid-notice');
  await expect(notice).toContainText('raided your burrow while you were away');
  await expect(notice.getByRole('link', { name: 'See the report' })).toHaveAttribute('href', '/burrow');
  await expect(page.getByTestId('nav-report-pill')).toBeVisible();
  await expect(page.getByTestId('toast')).toContainText('raided your burrow while you slept');
  expect(problems).toEqual([]);
});

test('chain observer view swaps pantry and vault for handles', async ({ page }) => {
  const problems = collectConsole(page);
  await open(page);
  const observer = page.getByRole('switch', { name: 'Chain observer view' });
  await observer.check({ force: true });
  await expect(pantry(page)).toContainText(/0x[0-9a-f]{4}…[0-9a-f]{2}/);
  await expect(pantry(page)).not.toContainText('600');
  await expect(page.getByTestId('hud-vault')).toContainText(/0x[0-9a-f]{4}…[0-9a-f]{2}/);
  await expect(page.getByTestId('hud-vault')).not.toContainText('400');
  // Stays on across client navigation.
  await page.getByRole('link', { name: 'Upgrades' }).click();
  await expect(page).toHaveURL(/\/upgrades$/);
  await expect(pantry(page)).toContainText('0x');
  await observer.uncheck({ force: true });
  await expect(pantry(page)).toHaveText('600');
  expect(problems).toEqual([]);
});

test('upgrade: builder bar runs, +1h finishes it, the home checklist ticks', async ({ page }) => {
  const problems = collectConsole(page);
  await open(page, '/upgrades');
  await expect(page).toHaveTitle('Squeakeasy · Upgrades');
  await expect(page.getByTestId('builder')).toContainText('Your builder is free');

  const cap = page.locator('[data-track="cap"]');
  await expect(cap.getByTestId('upgrade-effect')).toHaveText('+1,000 gold of pantry room');
  await expect(cap).toContainText('2,000 → 3,000 gold in the pantry');
  await expect(cap).toContainText('200 gold');
  await expect(cap).toContainText('1h 30m');
  await cap.getByRole('button', { name: 'Upgrade' }).click();
  await expect(page.getByTestId('builder')).toContainText('Building: Pantry size → level 2');
  await expect(pantry(page)).toHaveText('400');
  await expect(page.locator('[data-track="kinds"]').getByRole('button')).toHaveText('Builder busy');

  await page.getByRole('button', { name: '+1h' }).click();
  await expect(clock(page)).toHaveText('Day 1 · 09:00');
  const bar = page.getByRole('progressbar', { name: 'Pantry size upgrade' });
  await expect(bar).toHaveAttribute('aria-valuenow', '67');
  await expect(page.getByTestId('builder')).toContainText('30m left');
  await toastGone(page);
  await page.screenshot({ path: shot('M5-upgrades'), fullPage: true });

  await page.getByRole('button', { name: '+1h' }).click();
  await expect(page.getByTestId('builder')).toContainText('Your builder is free');
  await expect(page.getByTestId('toast')).toContainText('Upgrade finished: your pantry holds 3,000 gold.');
  await expect(cap).toContainText('Level 2 of 5');
  await expect(page.getByTestId('hud')).toContainText('holds 3,000');

  await page.getByRole('link', { name: 'Squeakeasy home' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId('checklist').locator('[data-key="upgrade"]')).toHaveAttribute('data-done', 'true');
  await expect(page.getByTestId('checklist').locator('[data-key="rig"]')).not.toHaveAttribute('data-done');
  expect(problems).toEqual([]);
});

test('home: hero, loop ring with the phase highlighted, keyboard links', async ({ page }) => {
  const problems = collectConsole(page);
  await open(page);
  await expect(page).toHaveTitle('Squeakeasy');
  await expect(page.getByTestId('disclaimer')).toHaveText('This project is not audited, endorsed or operated by Zama. Use at your own risk.');
  // The explainer lives in the "How it works" menu sheet.
  await page.getByTestId('home-how').click();
  const how = page.getByRole('dialog', { name: 'How it works' });
  await how.getByRole('tab', { name: 'Why you’re safe' }).click();
  await expect(how.getByRole('heading', { name: /^Why your burrow is safe/ })).toBeVisible();
  // The FHE detail sits behind [i] buttons: hover shows it, Escape closes it before the sheet.
  const raidInfo = how.getByRole('button', { name: 'Info: What happens in a raid' });
  await raidInfo.hover();
  await expect(how.getByRole('note').filter({ hasText: 'euint32' })).toBeVisible();
  await raidInfo.click();
  await page.keyboard.press('Escape');
  await expect(how.getByRole('note').filter({ hasText: 'euint32' })).toBeHidden();
  await expect(how).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(how).toBeHidden();
  const rig = page.getByRole('link', { name: /^Rig burrow.*step 1 of 6, you are here/ });
  await expect(rig).toHaveAttribute('aria-current', 'step');
  await expect(page.getByRole('link', { name: 'Start: rig your burrow' })).toHaveAttribute('href', '/burrow');
  await toastGone(page);
  await page.screenshot({ path: shot('M5-home'), fullPage: true });

  const up = page.getByRole('link', { name: /^Upgrade timers.*step 6 of 6/ });
  await up.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/upgrades$/);
  // Visiting upgrades moves the loop phase.
  await page.getByRole('link', { name: 'Squeakeasy home' }).click();
  await expect(page.getByRole('link', { name: /^Upgrade timers.*step 6 of 6, you are here/ })).toBeVisible();
  expect(problems).toEqual([]);
});

test('upgrades (P4): the seven v2 tracks, and Trap kinds unlocks the axe in the rig kit', async ({ page }) => {
  const problems = collectConsole(page);
  await open(page, '/upgrades');
  // `trap` and `hp` are gone; kinds, crew, budget and nose are new.
  await expect(page.locator('[data-track]')).toHaveCount(7);
  await expect(page.locator('[data-track="trap"], [data-track="hp"]')).toHaveCount(0);
  const effects: Record<string, string> = {
    cap: '2,000 → 3,000 gold in the pantry',
    prod: '120 → 160 gold an hour',
    slot: '3 → 4 layouts take turns defending',
    kinds: 'Unlocks the swinging axe',
    crew: 'Unlocks iron mice',
    budget: '12 → 13 rig points',
    nose: '3 → 4 whiskers',
  };
  for (const [track, effect] of Object.entries(effects)) await expect(page.locator(`[data-track="${track}"]`)).toContainText(effect);

  // Before the upgrade the rig kit keeps the axe locked.
  await page.goto('/burrow');
  await page.waitForFunction(() => window.__squeakeasyBurrow?.ready === true, null, { timeout: 60_000 });
  const axe = page.getByTestId('piece-palette').getByRole('button', { name: /^Swinging axe/ });
  await expect(axe).toHaveAttribute('aria-disabled', 'true');

  await open(page, '/upgrades');
  const kinds = page.locator('[data-track="kinds"]');
  await expect(kinds).toContainText('300 gold');
  await expect(kinds).toContainText('1h 30m');
  await kinds.getByRole('button', { name: 'Upgrade' }).click();
  await expect(page.getByTestId('builder')).toContainText('Building: Trap kinds → level 2');
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: '+1h' }).click();
  await expect(page.getByTestId('builder')).toContainText('Your builder is free');
  await expect(kinds).toContainText('Level 2 of 4');
  await expect(kinds).toContainText('Unlocks the frost vent');

  // The burrow editor reads the new unlocks: the axe can be picked, the frost vent is still locked.
  await page.goto('/burrow');
  await page.waitForFunction(() => window.__squeakeasyBurrow?.ready === true, null, { timeout: 60_000 });
  await expect(axe).not.toHaveAttribute('aria-disabled');
  await axe.click();
  await expect(axe).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('piece-palette').getByRole('button', { name: /^Frost vent/ })).toHaveAttribute('aria-disabled', 'true');
  expect(problems).toEqual([]);
});

test('chain log lists calls with teal handle chips', async ({ page }) => {
  const problems = collectConsole(page);
  await open(page, '/upgrades');
  await page.locator('[data-track="kinds"]').getByRole('button', { name: 'Upgrade' }).click();
  await expect(page.getByTestId('builder')).toContainText('Building');
  await page.getByRole('button', { name: 'Sleep 8h' }).click();
  await expect(page.getByTestId('raid-notice')).toBeVisible();
  // The top bar's quick nav ("Main") is the only way between menus (no tab row on the panel).
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Chain log' }).click();
  await expect(page).toHaveURL(/\/log$/);
  await expect(page).toHaveTitle('Squeakeasy · Chain log');
  const table = page.getByTestId('chain-log');
  // P7: the rival sniffs your seal before raiding, so the night adds two rows.
  await expect(table.locator('tbody tr')).toHaveCount(5);
  await expect(table).toContainText('createBurrow()');
  await expect(table).toContainText('startUpgrade(kinds)');
  await expect(table).toContainText('finishUpgrade(kinds)');
  await expect(table).toContainText(/sniff\(you, 0x[0-9a-f]+\) by /);
  await expect(table).toContainText(/raid\(you, encRoute\) by /);
  await expect(table.locator('[data-handle]').first()).toContainText(/0x[0-9a-f]{4}…[0-9a-f]{2}/);
  await toastGone(page);
  await page.screenshot({ path: shot('M5-log'), fullPage: true });
  expect(problems).toEqual([]);
});

test('settings: latency, reduced motion, reset with confirm', async ({ page }) => {
  const problems = collectConsole(page);
  await open(page);
  await page.getByRole('button', { name: '+1h' }).click();
  await expect(clock(page)).toHaveText('Day 1 · 09:00');

  const settings = page.getByRole('button', { name: 'Settings' });
  await settings.click();
  await expect(settings).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('radio', { name: /Like Sepolia/ }).check();
  await page.getByRole('checkbox', { name: /Reduce motion/ }).check();
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
  await page.keyboard.press('Escape');
  await expect(settings).toHaveAttribute('aria-expanded', 'false');
  await expect(settings).toBeFocused();

  await settings.click();
  await page.getByRole('button', { name: 'Reset game…' }).click();
  await page.getByRole('button', { name: 'Keep playing' }).click();
  await expect(clock(page)).toHaveText('Day 1 · 09:00');
  await page.getByRole('button', { name: 'Reset game…' }).click();
  await page.getByRole('button', { name: 'Yes, reset' }).click();
  await expect(clock(page)).toHaveText('Day 1 · 08:00');
  await expect(pantry(page)).toHaveText('600');
  await expect(page.getByTestId('toast')).toContainText('Fresh burrow');

  // Settings persist across a reload; the game state was reset.
  await page.reload();
  await expect(pantry(page)).toHaveText('600');
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('radio', { name: /Like Sepolia/ })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /Reduce motion/ })).toBeChecked();
  expect(problems).toEqual([]);
});

test('phone 375: HUD fits with no horizontal scroll', async ({ page }) => {
  const problems = collectConsole(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page);
  // M6: on phones the time skip and settings live in the HUD's "More" sheet (e2e/m6-hud.spec.ts).
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('button', { name: 'Sleep 8h' }).click();
  await expect(page.getByTestId('raid-notice')).toBeVisible();
  for (const path of ['/', '/upgrades', '/log']) {
    await page.goto(path);
    await expect(pantry(page)).not.toHaveText('…');
    const [scroll, inner] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    expect(scroll, `${path} overflows`).toBeLessThanOrEqual(inner);
  }
  await page.goto('/');
  await expect(pantry(page)).not.toHaveText('…');
  await expect(page.getByRole('link', { name: 'Chain log' })).toBeInViewport();
  await toastGone(page);
  await page.screenshot({ path: shot('M5-hud-phone') });
  await page.getByRole('button', { name: 'More' }).click();
  await expect(page.getByRole('button', { name: 'Settings' })).toBeInViewport();
  expect(problems).toEqual([]);
});
