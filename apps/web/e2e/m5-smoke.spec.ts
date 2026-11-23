import { expect, test, type Page } from '@playwright/test';
import { isConsoleProblem } from './console';
import { fileURLToPath } from 'node:url';

/**
 * SPEC §13 M5: walk the whole loop on MockGameClient, as a judge would:
 * rig → bank → raid → replay → loot → upgrade; sleep → raided report. Runs on the production build.
 */
const shot = (name: string) => fileURLToPath(new URL(`../../../docs/shots/${name}.png`, import.meta.url));

function watchConsole(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (isConsoleProblem(m)) problems.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  return problems;
}

const toast = (page: Page) => page.getByTestId('toast');

test('the whole loop: rig, bank, raid, replay, loot, upgrade, sleep, raided report', async ({ page }) => {
  test.setTimeout(180_000);
  const problems = watchConsole(page);

  // Home: nothing done yet.
  await page.goto('/');
  const checklist = page.getByTestId('checklist');
  await expect(checklist.locator('li')).toHaveCount(5);
  await expect(checklist.locator('li[data-done]')).toHaveCount(0);
  await page.getByRole('link', { name: /Start: rig your burrow/ }).or(page.getByRole('button', { name: /Start: rig your burrow/ })).click();

  // 1. Rig: set fork 1 to lane 2, then Encrypt & seal.
  await expect(page).toHaveURL(/\/burrow$/);
  const cell = page.locator('button[data-col="0"][data-lane="1"]');
  await cell.waitFor({ timeout: 60_000 });
  await cell.click();
  await page.getByTestId('encrypt-seal').click();
  await expect(toast(page)).toContainText(/encrypted and sealed/i, { timeout: 30_000 });
  await expect(page.getByTestId('slot-0')).toContainText('Sealed');

  // 2. Bank: pantry → vault.
  const vaultBefore = await page.getByTestId('hud-vault').innerText();
  await page.getByRole('button', { name: 'Pantry → vault' }).click();
  await expect(toast(page)).toContainText(/vault/i);
  await expect(page.getByTestId('hud-vault')).not.toHaveText(vaultBefore);

  // 3. Raid a bandit camp with a random route; 4. watch (and skip) the replay; 5. loot.
  await page.getByRole('link', { name: /^Raid/ }).click();
  await expect(page).toHaveURL(/\/raid$/);
  const camp = page.getByTestId('target-card').filter({ hasText: 'Bandit camp' }).first();
  await camp.getByRole('button', { name: 'Raid · 1 energy' }).click();
  await page.getByRole('button', { name: 'Random route' }).click();
  await page.getByRole('button', { name: 'Launch raid · 1 energy' }).click();
  await expect(page.getByTestId('raid-stepper')).toBeVisible();
  const skip = page.getByRole('button', { name: 'Skip', exact: true });
  await expect(skip).toBeEnabled({ timeout: 30_000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: shot('M5-smoke-replay') });
  await skip.click();
  await expect(page.getByTestId('result-card')).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: shot('M5-smoke-result'), fullPage: true });
  await page.getByRole('button', { name: 'Find another target' }).click();
  await expect(camp.getByRole('button')).toHaveText('Cleared today');

  // 6. Upgrade: start one, skip time until the builder finishes.
  await page.getByRole('link', { name: 'Upgrades' }).click();
  await expect(page).toHaveURL(/\/upgrades$/);
  await page.getByRole('button', { name: 'Upgrade' }).first().click();
  await expect(page.getByTestId('builder')).toContainText(/Building/);
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: '+1h' }).click();
  await expect(page.getByTestId('builder')).not.toContainText(/Building/);

  // 7. Sleep 8h: a rival raids the sealed burrow while you're offline; read the report.
  await page.getByRole('button', { name: 'Sleep 8h' }).click();
  await expect(page.getByTestId('raid-notice')).toBeVisible();
  await page.getByTestId('raid-notice').getByRole('link').click();
  await expect(page).toHaveURL(/\/burrow$/);
  await expect(page.getByTestId('report-card')).toBeVisible();

  // Every demo step ticked on the home page, and the log has the calls.
  await page.getByRole('link', { name: 'Squeakeasy home' }).click();
  await expect(checklist.locator('li[data-done]')).toHaveCount(5);
  await page.screenshot({ path: shot('M5-smoke-home-done'), fullPage: true });
  await page.getByRole('link', { name: 'Chain log' }).click();
  const log = page.getByTestId('chain-log');
  for (const call of ['rig(', 'toVault(', 'raid(Bandit camp', 'startUpgrade(', 'finishUpgrade(', 'raid(you, encRoute) by']) {
    await expect(log).toContainText(call);
  }

  expect(problems, 'console errors/warnings').toEqual([]);
});
