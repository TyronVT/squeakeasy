import { expect, test, type Page } from '@playwright/test';
import { isConsoleProblem } from './console';
import { fileURLToPath } from 'node:url';

/**
 * SPEC §13 M8 + PIVOT P5 on a local FHEVM chain (`SqueakeasyGameV2`): connect, register, place a piece and
 * seal it with its manifest, bank, raid a camp with an ember mouse, replay from decrypted data, upgrade
 * (public "paid" bit), sleep → a dev rival raids the burrow → defense report → sniff that rival (the answer
 * decrypts for the asker only) → a free revenge raid. Every number on screen came from the chain through
 * the ACL. Run with playwright.chain.config.ts.
 */
const shot = (name: string) => fileURLToPath(new URL(`../../../docs/shots/${name}.png`, import.meta.url));
const toast = (page: Page) => page.getByTestId('toast');
const slot = (page: Page, n: number) => page.getByRole('button', { name: new RegExp(`^Mouse ${n}\\b`) });
const element = (page: Page, name: string) => page.getByTestId('crew-element').filter({ hasText: new RegExp(`^${name}`) });

function watchConsole(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (isConsoleProblem(m)) problems.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  return problems;
}

/** Skip the replay and land on the result card. */
async function skipToResult(page: Page): Promise<void> {
  const skip = page.getByRole('button', { name: 'Skip', exact: true });
  await expect(skip).toBeEnabled({ timeout: 120_000 });
  await skip.click();
  await expect(page.getByTestId('result-card')).toBeVisible({ timeout: 30_000 });
}

test('the whole loop on chain: wallet, burrow, raid, replay, upgrade, raided report, sniff, revenge', async ({ page }) => {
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

  // 1. Rig and seal: a spike on fork 1, lane 2, then the layout (euint32) and its public manifest go on chain.
  await page.goto('/burrow');
  await page.waitForFunction(() => window.__squeakeasyBurrow?.ready === true, null, { timeout: 60_000 });
  await page.getByTestId('piece-palette').getByRole('button', { name: /^Spike/ }).click();
  await page.locator('[data-col="0"][data-lane="1"]').click();
  await expect.poll(() => page.evaluate(() => window.__squeakeasyBurrow?.layout?.forks[0])).toEqual({ kind: 'spike', lane: 1 });
  await page.getByTestId('encrypt-seal').click();
  await page.waitForFunction(
    () => {
      const h = window.__squeakeasyBurrow;
      return !!h && h.sealed && h.chipLanded && !h.sealing && !h.dirty;
    },
    null,
    { timeout: 120_000 },
  );
  await expect(page.getByTestId('slot-0')).toContainText('Sealed');

  // 2. Bank (encrypted amount, clamped on chain).
  const vaultBefore = await page.getByTestId('hud-vault').innerText();
  await page.getByRole('button', { name: 'Pantry → vault' }).click();
  await expect(toast(page)).toContainText(/vault/i, { timeout: 60_000 });
  await expect(page.getByTestId('hud-vault')).not.toHaveText(vaultBefore);

  // 3–5. Raid a bandit camp with an ember mouse; the replay is built from the decrypted outcome.
  await page.goto('/raid');
  const camp = page.getByTestId('target-card').filter({ hasText: 'Bandit camp' }).first();
  await camp.getByRole('button', { name: 'Raid · 1 energy' }).click();
  await expect(page.getByRole('heading', { name: 'Pick your crew' })).toBeVisible({ timeout: 60_000 });
  await slot(page, 2).click();
  await element(page, 'Ember').click();
  await expect(page.getByTestId('crew-summary')).toHaveText('Your crew: Plain, Ember and Plain');
  await page.getByRole('button', { name: 'Pick a route' }).click();
  await page.getByRole('button', { name: 'Random route' }).click();
  await page.getByRole('button', { name: 'Launch raid · 1 energy' }).click();
  await expect(page.getByTestId('raid-stepper')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Skip', exact: true })).toBeEnabled({ timeout: 120_000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: shot('M8-chain-replay') });
  await skipToResult(page);
  await page.getByRole('button', { name: 'Find another target' }).click();
  await expect(camp.getByRole('button')).toHaveText('Cleared today', { timeout: 30_000 });

  // 6. Upgrade Trap kinds: startUpgrade + confirmUpgrade (KMS-verified "paid" bit), then time passes.
  // The finished build counts before anybody pokes it (rig applies it first), so the axe unlocks at once.
  await page.goto('/upgrades');
  const kinds = page.locator('[data-track="kinds"]');
  await expect(kinds.getByTestId('upgrade-effect')).toHaveText('Unlocks the swinging axe', { timeout: 60_000 });
  await kinds.getByRole('button', { name: 'Upgrade' }).click();
  await expect(page.getByTestId('builder')).toContainText(/Building/, { timeout: 60_000 });
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: '+1h' }).click();
  await expect(page.getByTestId('builder')).not.toContainText(/Building/, { timeout: 30_000 });
  await expect(kinds).toContainText('Level 2 of 4', { timeout: 30_000 });
  await expect(kinds.getByTestId('upgrade-effect')).toHaveText('Unlocks the frost vent');

  // 7. Sleep 8h: a dev rival raids the burrow on chain; the report decrypts as the defender.
  await page.getByRole('button', { name: 'Sleep 8h' }).click();
  await expect(page.getByTestId('raid-notice')).toBeVisible({ timeout: 120_000 });
  await page.getByTestId('raid-notice').getByRole('link').click();
  await expect(page).toHaveURL(/\/burrow$/);
  const report = page.getByTestId('report-card');
  await expect(report).toBeVisible({ timeout: 60_000 });
  // The kinds upgrade from step 6 shows in the rig kit: the axe is unlocked, the frost vent is not.
  await page.waitForFunction(() => window.__squeakeasyBurrow?.ready === true, null, { timeout: 60_000 });
  await expect(page.getByTestId('piece-palette').getByRole('button', { name: /^Swinging axe/ })).not.toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByTestId('piece-palette').getByRole('button', { name: /^Frost vent/ })).toHaveAttribute('aria-disabled', 'true');

  // 8. The report carries a revenge token against that rival (contract v2).
  const slip = report.getByTestId('revenge-slip');
  await expect(slip).toBeVisible({ timeout: 60_000 });
  await expect(slip.getByRole('heading', { level: 3 })).toHaveText(/^Revenge on /);
  const rival = ((await slip.getByRole('heading', { level: 3 }).textContent()) ?? '').replace('Revenge on ', '');
  await slip.getByRole('link', { name: 'Take revenge' }).click();
  await expect(page.getByRole('heading', { name: `Raiding ${rival}` })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('revenge-note')).toContainText(`${rival} raided you`);
  await page.getByRole('button', { name: 'Pick a route' }).click();
  await expect(page.locator('[data-testid="raid-stage"] button[data-col]')).toHaveCount(28, { timeout: 60_000 });

  // 9. Sniff the rival first: one scout, one whisker; the answer is decrypted for this wallet only.
  const panel = page.getByTestId('sniff-panel');
  await expect(panel).toBeVisible();
  await expect(panel.getByTestId('sniffs-left')).toHaveText('2 sniffs left on this seal', { timeout: 60_000 });
  await panel.getByRole('button', { name: /^Scout Lane 2 ?, forks 1 to 3$/ }).click();
  await panel.getByTestId('sniff-ask').click();
  await expect(panel.getByTestId('sniff-answer')).toHaveCount(1, { timeout: 120_000 });
  await expect(panel.getByTestId('sniff-status')).toHaveText(/^(Lane 2 runs clear|Blocked at)/);
  await expect(panel.getByTestId('sniffs-left')).toHaveText('1 sniff left on this seal');
  await expect(panel.getByRole('img', { name: 'Whiskers 2 of 3' })).toBeVisible();
  await page.screenshot({ path: shot('P5-chain-sniff') });

  // 10. The revenge raid: free, through their shutters, settled for trophies like any raid.
  await page.getByRole('button', { name: 'Random route' }).click();
  await page.getByRole('button', { name: 'Launch raid · free · revenge' }).click();
  await skipToResult(page);
  await expect(page.getByTestId('revenge-done')).toHaveText('Revenge served. That grudge is settled.');
  await page.getByRole('button', { name: 'Find another target' }).click();
  await expect(page.getByText(/· 5 energy left ·/)).toBeVisible({ timeout: 30_000 });
  await page.goto('/burrow');
  const after = page.getByTestId('report-card').getByTestId('revenge-slip');
  await expect(after).toBeVisible({ timeout: 60_000 });
  await expect(after.getByRole('heading', { level: 3 })).toHaveText('Revenge taken');
  await expect(after.getByRole('link', { name: 'Take revenge' })).toHaveCount(0);

  // Checklist done; the chain log lists the real calls with real handles.
  await page.goto('/');
  await expect(checklist.locator('li[data-done]')).toHaveCount(5, { timeout: 60_000 });
  await page.goto('/log');
  const log = page.getByTestId('chain-log');
  for (const call of ['register(', 'rig(0', 'bank(toVault', 'raidCamp(Bandit camp', 'startUpgrade(kinds)', 'confirmUpgrade(', 'settle(', `sniff(${rival}`, 'revenge(raid #']) {
    await expect(log).toContainText(call, { timeout: 60_000 });
  }
  await page.screenshot({ path: shot('M8-chain-log') });

  // A reload reconnects the dev wallet without the gate.
  await page.reload();
  await expect(page.getByTestId('hud-wallet')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('chain-gate')).toBeHidden();

  expect(problems, 'console errors/warnings').toEqual([]);
});
