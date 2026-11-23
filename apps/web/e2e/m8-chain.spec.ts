import { expect, test, type Page } from '@playwright/test';
import { isConsoleProblem } from './console';
import { fileURLToPath } from 'node:url';

/**
 * SPEC §13 M8 on a local FHEVM chain: connect, register, seal, bank, raid a camp, replay from decrypted
 * data, upgrade (public "paid" bit), sleep → a dev rival raids the burrow → defense report. Every number
 * on screen came from the chain through the ACL. Run with playwright.chain.config.ts.
 */
const shot = (name: string) => fileURLToPath(new URL(`../../../docs/shots/${name}.png`, import.meta.url));
const toast = (page: Page) => page.getByTestId('toast');

function watchConsole(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (isConsoleProblem(m)) problems.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  return problems;
}

test('the whole loop on chain: wallet, burrow, raid, replay, upgrade, raided report', async ({ page }) => {
  const problems = watchConsole(page);

  // 0. The gate: connect the local dev wallet and dig a burrow.
  await page.goto('/');
  const gate = page.getByTestId('chain-gate');
  await expect(gate).toHaveAttribute('data-status', 'disconnected', { timeout: 60_000 });
  await expect(page.getByTestId('chain-gate-chain')).toHaveText('Local Hardhat');
  await page.screenshot({ path: shot('M8-chain-connect') });
  await page.getByRole('button', { name: 'Use local dev wallet' }).click();
  await expect(gate).toHaveAttribute('data-status', 'unregistered', { timeout: 60_000 });
  await page.getByLabel('Burrow name').fill('Cheddar Vault');
  await page.getByRole('button', { name: 'Dig my burrow' }).click();
  await expect(gate).toBeHidden({ timeout: 60_000 });
  await expect(page.getByTestId('hud-wallet')).toBeVisible();
  const checklist = page.getByTestId('checklist');
  await expect(checklist.locator('li[data-done]')).toHaveCount(0);

  // 1. Rig and seal (encrypted euint16 on chain).
  await page.goto('/burrow');
  const cell = page.locator('button[data-col="0"][data-lane="1"]');
  await cell.waitFor({ timeout: 60_000 });
  await cell.click();
  await page.getByTestId('encrypt-seal').click();
  await expect(toast(page)).toContainText(/encrypted and sealed/i, { timeout: 60_000 });
  await expect(page.getByTestId('slot-0')).toContainText('Sealed');

  // 2. Bank (encrypted amount, clamped on chain).
  const vaultBefore = await page.getByTestId('hud-vault').innerText();
  await page.getByRole('button', { name: 'Pantry → vault' }).click();
  await expect(toast(page)).toContainText(/vault/i, { timeout: 60_000 });
  await expect(page.getByTestId('hud-vault')).not.toHaveText(vaultBefore);

  // 3–5. Raid a bandit camp; the replay is built from the decrypted outcome.
  await page.goto('/raid');
  const camp = page.getByTestId('target-card').filter({ hasText: 'Bandit camp' }).first();
  await camp.getByRole('button', { name: 'Raid · 1 energy' }).click();
  // The crew step (P4): chain mode still talks to contract v1, so the crew stays plain (the default).
  await expect(page.getByTestId('crew-summary')).toHaveText('Your crew: Plain, Plain and Plain');
  await page.getByRole('button', { name: 'Pick a route' }).click();
  await page.getByRole('button', { name: 'Random route' }).click();
  await page.getByRole('button', { name: 'Launch raid · 1 energy' }).click();
  await expect(page.getByTestId('raid-stepper')).toBeVisible();
  const skip = page.getByRole('button', { name: 'Skip', exact: true });
  await expect(skip).toBeEnabled({ timeout: 120_000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: shot('M8-chain-replay') });
  await skip.click();
  await expect(page.getByTestId('result-card')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Find another target' }).click();
  await expect(camp.getByRole('button')).toHaveText('Cleared today', { timeout: 30_000 });

  // 6. Upgrade: startUpgrade + confirmUpgrade (KMS-verified "paid" bit), then time passes.
  await page.goto('/upgrades');
  await page.getByRole('button', { name: 'Upgrade' }).first().click();
  await expect(page.getByTestId('builder')).toContainText(/Building/, { timeout: 60_000 });
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: '+1h' }).click();
  await expect(page.getByTestId('builder')).not.toContainText(/Building/, { timeout: 30_000 });

  // 7. Sleep 8h: a dev rival raids the burrow on chain; the report decrypts as the defender.
  await page.getByRole('button', { name: 'Sleep 8h' }).click();
  await expect(page.getByTestId('raid-notice')).toBeVisible({ timeout: 120_000 });
  await page.getByTestId('raid-notice').getByRole('link').click();
  await expect(page).toHaveURL(/\/burrow$/);
  await expect(page.getByTestId('report-card')).toBeVisible({ timeout: 60_000 });

  // Checklist done; the chain log lists the real calls with real handles.
  await page.goto('/');
  await expect(checklist.locator('li[data-done]')).toHaveCount(5, { timeout: 60_000 });
  await page.goto('/log');
  const log = page.getByTestId('chain-log');
  for (const call of ['register(', 'rig(0', 'bank(toVault', 'raidCamp(Bandit camp', 'startUpgrade(', 'confirmUpgrade(', 'settle(']) {
    await expect(log).toContainText(call, { timeout: 60_000 });
  }
  await page.screenshot({ path: shot('M8-chain-log') });

  // A reload reconnects the dev wallet without the gate.
  await page.reload();
  await expect(page.getByTestId('hud-wallet')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('chain-gate')).toBeHidden();

  expect(problems, 'console errors/warnings').toEqual([]);
});
