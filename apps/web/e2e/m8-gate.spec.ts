import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/**
 * M8 chain gate (connect / switch network / name your burrow). The real gate needs the FHEVM client
 * and a chain, so the gate itself is checked on the /dev/chain-gate bench (a fake session in the
 * store, `next dev` only: run with PW_DEV=1). The mock app must never be gated.
 */

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const STRUCTURE = ['landmark-one-main', 'landmark-no-duplicate-main', 'page-has-heading-one', 'heading-order', 'empty-heading', 'region'];

interface Case {
  query: string;
  status: string;
  title: string;
  /** Accessible name of the control that gets the initial focus (null: the dialog itself). */
  focus: { role: 'button' | 'textbox'; name: string } | null;
}

const CASES: Case[] = [
  { query: 'status=disconnected', status: 'disconnected', title: 'Connect a wallet to dig in', focus: { role: 'button', name: 'Connect wallet' } },
  { query: 'status=disconnected&injected=0', status: 'disconnected', title: 'Connect a wallet to dig in', focus: { role: 'button', name: 'Use local dev wallet' } },
  { query: 'status=connecting', status: 'connecting', title: 'Check your wallet…', focus: null },
  { query: 'status=wrongNetwork', status: 'wrongNetwork', title: 'Wrong network', focus: { role: 'button', name: 'Switch to Local Hardhat' } },
  { query: 'status=unregistered', status: 'unregistered', title: 'Name your burrow', focus: { role: 'textbox', name: 'Burrow name' } },
  { query: 'status=error', status: 'error', title: 'Couldn’t reach your burrow', focus: { role: 'button', name: 'Try again' } },
];

async function settle(page: Page): Promise<void> {
  await page.waitForTimeout(300);
  await page.evaluate(() =>
    Promise.race([
      Promise.all(
        document
          .getAnimations()
          .filter((a) => a.playState === 'running' && Number.isFinite(Number(a.effect?.getComputedTiming().endTime)))
          .map((a) => a.finished.catch(() => undefined)),
      ),
      new Promise((r) => setTimeout(r, 3000)),
    ]),
  );
}

async function axeViolations(page: Page): Promise<string[]> {
  const wcag = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  const structure = await new AxeBuilder({ page }).withRules(STRUCTURE).analyze();
  return [...wcag.violations, ...structure.violations].map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

/** The gate's own alert (Next renders an empty route announcer with role=alert too). */
const gateAlert = (page: Page) => page.getByTestId('chain-gate').getByRole('alert');

const insideGate = (page: Page) => page.evaluate(() => !!document.activeElement?.closest('[data-testid="chain-gate"] [role="dialog"]'));

test('the mock app is not gated', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('hud-pantry')).not.toHaveText('…');
  await expect(page.getByTestId('chain-gate')).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // No wallet chip either: the mock has no session.
  await expect(page.getByTestId('hud-wallet')).toHaveCount(0);
  // The mock can still skip time.
  await expect(page.getByRole('button', { name: '+1h' })).toBeVisible();
});

test.describe('chain gate bench', () => {
  // /dev/chain-gate only exists on `next dev`: this spec runs from playwright.gallery.config.ts.

  for (const viewport of [
    { name: 'desktop', width: 1280, height: 800 },
    { name: 'phone', width: 375, height: 812 },
  ]) {
    for (const c of CASES) {
      test(`${viewport.name}: ${c.query}`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.goto(`/dev/chain-gate?${c.query}`);
        const gate = page.getByTestId('chain-gate');
        await expect(gate).toHaveAttribute('data-status', c.status);
        const dialog = page.getByRole('dialog', { name: c.title });
        await expect(dialog).toBeVisible();
        await expect(dialog).toHaveAttribute('aria-modal', 'true');
        await expect(dialog.getByTestId('chain-gate-chain')).toHaveText('Local Hardhat');

        // Initial focus.
        if (c.focus) await expect(dialog.getByRole(c.focus.role, { name: c.focus.name })).toBeFocused();
        else await expect(dialog).toBeFocused();

        // Focus is trapped: Tab and Shift+Tab never leave the dialog, Escape doesn't dismiss it.
        for (let i = 0; i < 8; i++) {
          await page.keyboard.press('Tab');
          expect(await insideGate(page)).toBe(true);
        }
        for (let i = 0; i < 8; i++) {
          await page.keyboard.press('Shift+Tab');
          expect(await insideGate(page)).toBe(true);
        }
        // Focus pulled from behind (a page calling .focus()) comes straight back.
        await page.evaluate(() => (document.querySelector('main a') as HTMLElement | null)?.focus());
        expect(await insideGate(page)).toBe(true);
        await page.keyboard.press('Escape');
        await expect(dialog).toBeVisible();

        await settle(page);
        expect(await axeViolations(page)).toEqual([]);
      });
    }
  }

  test('no browser wallet: Connect wallet is disabled and says why', async ({ page }) => {
    await page.goto('/dev/chain-gate?status=disconnected&injected=0');
    const connect = page.getByRole('button', { name: 'Connect wallet' });
    await expect(connect).toBeDisabled();
    await expect(connect).toHaveAccessibleDescription(/No browser wallet found/);
    await expect(page.getByRole('button', { name: 'Use local dev wallet' })).toBeEnabled();
  });

  test('no dev wallet off the local chain', async ({ page }) => {
    await page.goto('/dev/chain-gate?status=disconnected&devwallet=0');
    await expect(page.getByRole('button', { name: 'Connect wallet' })).toBeFocused();
    await expect(page.getByRole('button', { name: 'Use local dev wallet' })).toHaveCount(0);
  });

  test('connect, name the burrow, and the gate opens', async ({ page }) => {
    await page.goto('/dev/chain-gate?status=disconnected');
    await page.getByRole('button', { name: 'Connect wallet' }).click();
    await expect(page.getByRole('dialog', { name: 'Check your wallet…' })).toBeVisible();
    const name = page.getByRole('textbox', { name: 'Burrow name' });
    await expect(name).toBeFocused();
    await expect(page.getByTestId('chain-gate').getByText('0x7099…79C8')).toBeVisible();

    // Empty and too-long names are refused with a message, not sent.
    await page.getByRole('button', { name: 'Dig my burrow' }).click();
    await expect(gateAlert(page)).toHaveText('Give your burrow a name first.');
    await expect(name).toHaveAttribute('aria-invalid', 'true');
    await name.fill('x'.repeat(25));
    await page.keyboard.press('Enter');
    await expect(gateAlert(page)).toContainText('24 characters');

    await name.fill('  Cheddar Vault  ');
    await page.keyboard.press('Enter');
    await expect(gateAlert(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Dig my burrow' })).toHaveAttribute('aria-busy', 'true');
    await expect(page.getByTestId('chain-gate')).toHaveCount(0, { timeout: 5000 });
    await expect(page.getByTestId('toast')).toContainText('Your burrow is dug');

    // Ready: the HUD shows the wallet chip, and Settings can disconnect (which brings the gate back).
    const chip = page.getByTestId('hud-wallet');
    await expect(chip).toContainText('0x7099…79C8');
    await expect(chip).toContainText('Local Hardhat');
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'Disconnect' }).click();
    await expect(page.getByRole('dialog', { name: 'Connect a wallet to dig in' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Connect wallet' })).toBeFocused();
  });

  test('a wallet sitting on a request: the note says where to look, and the gate offers a way out', async ({ page }) => {
    await page.clock.install();
    await page.goto('/dev/chain-gate?status=connecting&waiting=1');
    await expect(page.getByRole('dialog', { name: 'Check your wallet…' })).toBeVisible();
    await expect(page.getByTestId('wallet-waiting')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Start over' })).toHaveCount(0);

    await page.clock.fastForward(3000);
    await expect(page.getByTestId('wallet-waiting')).toContainText('Click its icon in the browser toolbar');
    await page.clock.fastForward(10_000);
    await expect(page.getByRole('button', { name: 'Start over' })).toBeVisible();
    // Real time for the receipt's print-in (settle() waits on page timers, which the fake clock holds).
    await page.waitForTimeout(700);
    expect(await axeViolations(page)).toEqual([]);
    await page.getByRole('button', { name: 'Start over' }).click();
    await expect(page.getByRole('dialog', { name: 'Connect a wallet to dig in' })).toBeVisible();
    await expect(page.getByTestId('wallet-waiting')).toHaveCount(0);
  });

  test('ready with a signature pending: the note shows over the game', async ({ page }) => {
    await page.clock.install();
    await page.goto('/dev/chain-gate?status=ready&waiting=1');
    await expect(page.getByTestId('chain-gate')).toHaveCount(0);
    await page.clock.fastForward(3000);
    await expect(page.getByRole('status').getByTestId('wallet-waiting')).toBeVisible();
    await page.waitForTimeout(700);
    expect(await axeViolations(page)).toEqual([]);
  });

  test('wrong network and error show the reason', async ({ page }) => {
    await page.goto('/dev/chain-gate?status=wrongNetwork');
    await expect(page.getByText('Your wallet is on Ethereum Mainnet (chain 1).')).toBeVisible();
    await page.goto('/dev/chain-gate?status=error&error=RPC%20down');
    await expect(page.getByText('RPC down')).toBeVisible();
    await page.getByRole('button', { name: 'Start over' }).click();
    await expect(page.getByRole('dialog', { name: 'Connect a wallet to dig in' })).toBeVisible();
  });

  test('reduced motion: the gate still works with animations off', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/dev/chain-gate?status=unregistered');
    await expect(page.getByRole('dialog', { name: 'Name your burrow' })).toBeVisible();
    const running = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length);
    expect(running).toBe(0);
  });
});
