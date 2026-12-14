import { expect, test, type ConsoleMessage, type Page } from '@playwright/test';
import { isConsoleProblem } from './console';
import { fileURLToPath } from 'node:url';
import { ONBOARDED } from './onboarded';

// Heist school (first-run tutorial): a first-time player is sent there from any game screen, can
// play the whole loop in the practice sandbox, or skip it; either way they land where they were
// headed and are never sent back.

// A first-time player: no onboarded flag.
test.use({ storageState: { cookies: [], origins: [] } });

const shot = (name: string) => fileURLToPath(new URL(`../test-results/shots/${name}.png`, import.meta.url));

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

  // Nyx's manifest: what is inside, never where.
  await atStep(page, 'manifest');
  await expect(page.getByTestId('tut-manifest')).toContainText('Frost vent');
  await page.getByTestId('coach-next').click();

  // Crew: ember melts frost. Each tap hands the tray to the next mouse; iron and frost are still locked.
  await atStep(page, 'crew');
  const crew = page.getByTestId('tut-crew');
  await expect(crew.locator('[data-testid="crew-element"][data-element="frost"]')).toHaveAttribute('aria-disabled', 'true');
  for (let i = 0; i < 3; i++) await crew.locator('[data-testid="crew-element"][data-element="ember"]').click();
  await expect(crew.locator('[data-testid="crew-slot"][data-element="ember"]')).toHaveCount(3);

  // One scout sniff: its answer is read back and pinned on the board.
  await atStep(page, 'sniff');
  await expect(page.getByTestId('tut-scout-go')).toBeDisabled();
  await page.locator('[data-tut="scout-chip"] button').click();
  await page.getByTestId('tut-scout-go').click();
  await atStep(page, 'pick');
  await expect(page.getByTestId('tut-scout-answer')).toContainText('Blocked at F1 and F3');
  await expect(cell(page, 0, 1)).toHaveAttribute('aria-label', /scout was blocked/);

  // Route: down the scout's lane (ember walks through the frost), then the right back door.
  await expect(page.getByTestId('tut-go')).toBeDisabled();
  for (let c = 0; c < 6; c++) await cell(page, c, 1).click();
  await cell(page, 6, 2).click();
  await atStep(page, 'launch');
  await page.screenshot({ path: shot('onboarding-raid') });
  await page.getByTestId('tut-go').click();
  await atStep(page, 'replay');
  await skipReplay(page);
  await atStep(page, 'loot');
  await expect(page.getByTestId('coach-bubble')).toContainText('Jackpot');
  await page.getByTestId('tut-collect').click();
  await atStep(page, 'fog');
  await expect(page.locator('[data-tut="fog-cell"]')).toHaveCount(1);
  await page.getByTestId('coach-next').click();

  // Rig: two ember grates by hand, spikes for the rest, the vault hidden, sealed, raider's eye.
  await atStep(page, 'angry');
  await page.getByTestId('coach-next').click();
  await atStep(page, 'rig');
  await expect(page.getByTestId('rig-kit')).toBeVisible();
  await expect(page.getByTestId('budget-pips')).toBeVisible();
  await cell(page, 0, 1).click();
  await cell(page, 1, 2).click();
  await expect(page.getByTestId('manifest-text')).toContainText('4 of 12 points');
  await page.getByTestId('tut-fill').click();
  await expect(page.getByTestId('tut-seal')).toBeDisabled();
  await cell(page, 6, 3).click();
  await atStep(page, 'seal');
  await expect(page.getByTestId('manifest-text')).toContainText('8 of 12 points');
  await page.getByTestId('tut-seal').click();
  await atStep(page, 'eye');
  await page.getByTestId('tut-eye').click();
  await expect(page.getByTestId('tut-eye')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('manifest-preview')).toContainText('Public');
  await page.screenshot({ path: shot('onboarding-eye') });
  await page.getByTestId('coach-next').click();

  // Bank: everything into the vault.
  await atStep(page, 'bank');
  const pantry = Number((await page.getByTestId('tut-pantry').innerText()).replace(/,/g, ''));
  expect(pantry).toBeGreaterThanOrEqual(600);
  await page.getByTestId('tut-bank-move').click();
  await expect(page.getByTestId('tut-pantry')).toHaveText('0');

  // Sleep: get raided, watch the defense, read the report (their crew, a revenge token), wake up behind shutters.
  await atStep(page, 'sleep');
  await page.getByTestId('tut-sleep').click();
  await atStep(page, 'defense', 15_000);
  await skipReplay(page);
  await atStep(page, 'report');
  await expect(page.getByTestId('report-card')).toContainText('Defended');
  await expect(page.getByTestId('report-crew').locator('li')).toHaveCount(3);
  await expect(page.getByTestId('revenge-slip')).toContainText('Revenge on Nyx');
  await expect(page.getByTestId('revenge-practice')).toBeVisible();
  await expect(page.getByTestId('revenge-go')).toHaveCount(0);
  await page.getByTestId('tut-wake').click();
  await expect(page.getByTestId('tut-shutters')).toBeVisible();

  // Grow: Trap kinds brings the axe, then the recap and out.
  await atStep(page, 'upgrade');
  await expect(page.getByTestId('tut-upgrade-card')).toContainText('Unlocks the swinging axe');
  await page.getByTestId('tut-upgrade').click();
  await atStep(page, 'done', 10_000);
  await expect(page.getByTestId('tut-recap-upgrade')).toContainText('Trap kinds Lv 2');
  await page.screenshot({ path: shot('onboarding-done') });
  expect(await flag(page)).toBeNull();
  await page.getByTestId('tut-finish').click();
  await expect(page).toHaveURL(/\/$/);
  expect(await flag(page)).toBe(ONBOARDED.value);
  expect(problems, 'console errors/warnings').toEqual([]);
});
