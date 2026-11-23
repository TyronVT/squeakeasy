import { expect, test, type ConsoleMessage, type Page } from '@playwright/test';
import { isConsoleProblem } from './console';
import { fileURLToPath } from 'node:url';
import { ONBOARDED } from './onboarded';

// Heist school (first-run tutorial): a first-time player is sent there from any game screen, can
// play the whole loop in the practice sandbox, or skip it; either way they land where they were
// headed and are never sent back.

// A first-time player: no onboarded flag.
test.use({ storageState: { cookies: [], origins: [] } });

const shot = (name: string) => fileURLToPath(new URL(`../../../docs/shots/${name}.png`, import.meta.url));

function watchConsole(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (m: ConsoleMessage) => {
    if (!isConsoleProblem(m)) return;
    // The gate replaces the first document before it uses its preloads (dev server only).
    if (/was preloaded using link preload but not used/.test(m.text())) return;
    problems.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  return problems;
}

const tutorial = (page: Page) => page.getByTestId('tutorial');
const atStep = (page: Page, step: string, timeout = 30_000) => expect(tutorial(page)).toHaveAttribute('data-step', step, { timeout });
const cell = (page: Page, col: number, lane: number) => page.locator(`[data-testid="tutorial-stage"] [data-col="${col}"][data-lane="${lane}"]`);
const flag = (page: Page) => page.evaluate((k) => localStorage.getItem(k), ONBOARDED.name);

/** The replay transport's Skip (not the tutorial's). */
async function skipReplay(page: Page): Promise<void> {
  await page.locator('[data-testid="tutorial"] button:not([data-testid])', { hasText: /^\s*Skip\s*$/ }).click();
}

test('a first visit goes to Heist school; Skip lands where you were headed, for good', async ({ page }) => {
  const problems = watchConsole(page);
  await page.goto('/upgrades');
  await expect(page).toHaveURL(/\/tutorial\?next=%2Fupgrades$/);
  await atStep(page, 'hello');
  await expect(page.getByTestId('coach-bubble')).toContainText('Nyx is fast asleep');

  // Skip asks first; "Keep playing" stays.
  await page.getByTestId('tut-skip').click();
  await page.getByTestId('tut-skip-cancel').click();
  await atStep(page, 'hello');
  await page.getByTestId('tut-skip').click();
  await page.getByTestId('tut-skip-confirm').click();

  await expect(page).toHaveURL(/\/upgrades$/);
  expect(await flag(page)).toBe(ONBOARDED.value);
  await page.goto('/');
  await expect(page).toHaveURL(/\/$/);
  // Settings links back to it.
  await page.goto('/tutorial');
  await atStep(page, 'hello');
  expect(problems, 'console errors/warnings').toEqual([]);
});

test('Heist school: play the whole loop with your own hands', async ({ page }) => {
  test.setTimeout(180_000);
  const problems = watchConsole(page);
  await page.goto('/');
  await expect(page).toHaveURL(/\/tutorial$/);
  await expect(cell(page, 0, 0)).toBeVisible({ timeout: 60_000 });

  // Raid: the coach's Next works from the keyboard (it takes focus).
  await atStep(page, 'hello');
  await expect(page.getByTestId('coach-next')).toBeFocused();
  await page.keyboard.press('Enter');
  await atStep(page, 'pick');
  await expect(page.getByTestId('tut-go')).toBeDisabled();
  for (let c = 0; c < 7; c++) await cell(page, c, c % 4).click();
  await atStep(page, 'launch');
  await page.screenshot({ path: shot('onboarding-raid') });
  await page.getByTestId('tut-go').click();
  await atStep(page, 'replay');
  await skipReplay(page);
  await atStep(page, 'loot');
  await page.getByTestId('tut-collect').click();
  await atStep(page, 'fog');
  await expect(page.locator('[data-tut="fog-cell"]')).toHaveCount(1);
  await page.getByTestId('coach-next').click();

  // Rig: two traps by hand, the rest filled, the vault hidden, sealed, raider's eye.
  await atStep(page, 'angry');
  await page.getByTestId('coach-next').click();
  await atStep(page, 'rig');
  await cell(page, 0, 1).click();
  await cell(page, 1, 2).click();
  await page.getByTestId('tut-fill').click();
  await expect(page.getByTestId('tut-seal')).toBeDisabled();
  await cell(page, 6, 3).click();
  await atStep(page, 'seal');
  await page.getByTestId('tut-seal').click();
  await atStep(page, 'eye');
  await page.getByTestId('tut-eye').click();
  await expect(page.getByTestId('tut-eye')).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({ path: shot('onboarding-eye') });
  await page.getByTestId('coach-next').click();

  // Bank: everything into the vault.
  await atStep(page, 'bank');
  const pantry = Number((await page.getByTestId('tut-pantry').innerText()).replace(/,/g, ''));
  expect(pantry).toBeGreaterThanOrEqual(600);
  await page.getByTestId('tut-bank-move').click();
  await expect(page.getByTestId('tut-pantry')).toHaveText('0');

  // Sleep: get raided, watch the defense, wake up behind shutters.
  await atStep(page, 'sleep');
  await page.getByTestId('tut-sleep').click();
  await atStep(page, 'defense', 15_000);
  await skipReplay(page);
  await atStep(page, 'report');
  await expect(page.getByTestId('report-card')).toContainText('Defended');
  await page.getByTestId('tut-wake').click();
  await expect(page.getByTestId('tut-shutters')).toBeVisible();

  // Grow: one upgrade, then the recap and out.
  await atStep(page, 'upgrade');
  await page.getByTestId('tut-upgrade').click();
  await atStep(page, 'done', 10_000);
  await page.screenshot({ path: shot('onboarding-done') });
  expect(await flag(page)).toBeNull();
  await page.getByTestId('tut-finish').click();
  await expect(page).toHaveURL(/\/$/);
  expect(await flag(page)).toBe(ONBOARDED.value);
  expect(problems, 'console errors/warnings').toEqual([]);
});
