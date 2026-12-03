import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { isConsoleProblem } from './console';

/**
 * P5 (docs/PIVOT.md §2.5, §2.6, §2.9) on the mock client: the sniff panel on /raid (a scout, the
 * vault question at 2 whiskers, the per-seal limit, answers pinned on the route board) and a revenge
 * raid from the defense report through crew → route → replay, with no energy spent. Fresh world per
 * test (empty localStorage). P7 (the owner's calls on open questions 7, 8, 10, 11): no sniff panel on camps or
 * behind shutters, revenge from the rival's card, and the "Noses at your door" note on /burrow.
 * Run: `PW_DEV=1 npx playwright test e2e/p5-sniff-revenge.spec.ts` (or against a production build).
 */
const shot = (name: string) => fileURLToPath(new URL(`../../../docs/shots/${name}.png`, import.meta.url));
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const STRUCTURE = ['landmark-one-main', 'landmark-unique', 'page-has-heading-one', 'heading-order', 'empty-heading', 'region'];

function watchConsole(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (isConsoleProblem(m)) problems.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  return problems;
}

async function settle(page: Page): Promise<void> {
  await page.waitForTimeout(350);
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

async function axe(page: Page): Promise<string[]> {
  await settle(page);
  const wcag = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  const structure = await new AxeBuilder({ page }).withRules(STRUCTURE).analyze();
  return [...wcag.violations, ...structure.violations].map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

const card = (page: Page, id: string) => page.locator(`[data-testid="target-card"][data-target="${id}"]`);

/** Skip the replay and wait for the result card. */
async function skipToResult(page: Page): Promise<void> {
  const skip = page.getByRole('button', { name: 'Skip', exact: true });
  await expect(skip).toBeEnabled({ timeout: 30_000 });
  await skip.click();
  await expect(page.getByTestId('result-card')).toBeVisible({ timeout: 30_000 });
}

/** /raid → a target's crew step → the route (default crew). */
async function openRoute(page: Page, id: string): Promise<void> {
  await page.goto('/raid');
  await expect(page.getByRole('heading', { name: 'Pick a target' })).toBeVisible({ timeout: 60_000 });
  await card(page, id).getByRole('button', { name: 'Raid · 1 energy' }).click();
  await expect(page.getByRole('heading', { name: 'Pick your crew' })).toBeVisible();
  await page.getByRole('button', { name: 'Pick a route' }).click();
  await expect(page.locator('[data-testid="raid-stage"] button[data-col]')).toHaveCount(28, { timeout: 60_000 });
}

test.describe('P5 sniff + revenge', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('sniff panel: a scout, the vault question locked by the seal limit, answers on the board', async ({ page }) => {
    test.setTimeout(120_000);
    const problems = watchConsole(page);
    await openRoute(page, 'p1');
    const panel = page.getByTestId('sniff-panel');
    await expect(panel).toBeVisible();
    await expect(panel.getByRole('img', { name: 'Whiskers 3 of 3' })).toBeVisible();
    await expect(panel.getByTestId('sniffs-left')).toHaveText('2 sniffs left on this seal');
    await expect(panel.getByTestId('sniff-scout')).toHaveCount(8);
    await expect(panel.getByTestId('sniff-ask')).toBeDisabled();
    expect(await axe(page), 'route view with the sniff panel').toEqual([]);

    // Pick a scout: the tin previews the cost; a second press un-picks it.
    const peg = panel.getByRole('button', { name: /^Scout Lane 2 ?, forks 1 to 3$/ });
    await peg.click();
    await expect(peg).toHaveAttribute('aria-pressed', 'true');
    await expect(panel.getByRole('img', { name: 'Whiskers 3 of 3, this question uses 1' })).toBeVisible();
    await expect(panel.getByTestId('sniff-ask')).toHaveText('Sniff · 1 whisker');
    await panel.getByTestId('sniff-ask').click();

    // The answer: listed privately, read out, and pinned on the three cells the scout walked.
    await expect(panel.getByTestId('sniff-answer')).toHaveCount(1, { timeout: 30_000 });
    await expect(panel.getByTestId('sniff-answer')).toContainText('Scout lane 2 through F1–F3?');
    await expect(panel.getByTestId('sniff-status')).toHaveText(/^(Lane 2 runs clear|Blocked at)/);
    await expect(panel.getByTestId('sniffs-left')).toHaveText('1 sniff left on this seal');
    await expect(panel.getByRole('img', { name: 'Whiskers 2 of 3' })).toBeVisible();
    for (let col = 0; col < 3; col++) {
      await expect(page.locator(`[data-testid="raid-stage"] button[data-col="${col}"][data-lane="1"]`)).toHaveAttribute('aria-label', /sniff: your scout (was blocked|ran clear) here/);
    }
    await expect(page.locator('[data-testid="raid-stage"] button[data-col="3"][data-lane="1"]')).not.toHaveAttribute('aria-label', /sniff/);
    // The same scout can't be asked twice; the vault question needs both of the seal's sniffs.
    await expect(peg).toHaveAttribute('aria-disabled', 'true');
    const vault = panel.getByTestId('sniff-vault');
    await expect(vault).toHaveAttribute('aria-disabled', 'true');
    await vault.focus();
    await expect(panel.getByText('Not enough sniffs left on this seal for that one.')).toBeVisible();
    await page.screenshot({ path: shot('P5-raid-sniff') });

    // A second scout uses up the seal: everything locks.
    await panel.getByRole('button', { name: /^Scout Lane 4 ?, forks 4 to 6$/ }).click();
    await panel.getByTestId('sniff-ask').click();
    await expect(panel.getByTestId('sniff-answer')).toHaveCount(2, { timeout: 30_000 });
    await expect(panel.getByTestId('sniffs-left')).toContainText('No sniffs left on this seal');
    await expect(panel.locator('[data-testid="sniff-scout"] button[aria-disabled="true"]')).toHaveCount(8);
    expect(await axe(page), 'route view after two sniffs').toEqual([]);

    // Leaving and coming back keeps the answers (they belong to this seal).
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await card(page, 'p1').getByRole('button', { name: 'Raid · 1 energy' }).click();
    await page.getByRole('button', { name: 'Pick a route' }).click();
    await expect(page.getByTestId('sniff-answer')).toHaveCount(2);
    expect(problems).toEqual([]);
  });

  test('revenge: from the defense report, crew → route → replay, free and through shutters', async ({ page }) => {
    test.setTimeout(180_000);
    const problems = watchConsole(page);
    await page.goto('/burrow');
    await expect(page.getByRole('button', { name: 'Simulate an incoming raid' })).toBeVisible({ timeout: 60_000 });
    await page.getByRole('button', { name: 'Simulate an incoming raid' }).click();
    const report = page.getByTestId('report-card');
    await expect(report).toBeVisible();
    const slip = report.getByTestId('revenge-slip');
    await expect(slip).toBeVisible();
    await expect(slip.getByRole('heading', { level: 3 })).toHaveText(/^Revenge on /);
    const rival = ((await slip.getByRole('heading', { level: 3 }).textContent()) ?? '').replace('Revenge on ', '');
    await expect(slip.getByTestId('revenge-countdown')).toContainText('24h left');
    await expect(slip.getByTestId('revenge-stamp-canvas')).toBeAttached();
    expect(await axe(page), 'burrow report with the revenge slip').toEqual([]);
    await page.screenshot({ path: shot('P5-burrow-revenge') });

    await slip.getByRole('link', { name: 'Take revenge' }).click();
    await expect(page).toHaveURL(/\/raid$/);
    await expect(page.getByRole('heading', { name: `Raiding ${rival}` })).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('revenge-note')).toContainText(`${rival} raided you`);
    await expect(page.getByTestId('raid-flow')).toHaveAttribute('data-revenge', '');
    expect(await axe(page), 'revenge crew step').toEqual([]);
    await page.getByRole('button', { name: 'Pick a route' }).click();
    await expect(page.locator('[data-testid="raid-stage"] button[data-col]')).toHaveCount(28, { timeout: 60_000 });
    await page.getByRole('button', { name: 'Random route' }).click();
    await page.getByRole('button', { name: 'Launch raid · free · revenge' }).click();

    const skip = page.getByRole('button', { name: 'Skip', exact: true });
    await expect(skip).toBeEnabled({ timeout: 30_000 });
    await skip.click();
    const result = page.getByTestId('result-card');
    await expect(result).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('revenge-done')).toHaveText('Revenge served. That grudge is settled.');
    await result.getByRole('button', { name: 'Find another target' }).click();
    // No energy spent; the rival's shutters are down now (after the raid), as after any raid.
    await expect(page.getByText(/· 5 energy left ·/)).toBeVisible();

    // The report's slip now says it's done, with no way to go again.
    await page.goto('/burrow');
    const after = page.getByTestId('report-card').getByTestId('revenge-slip');
    await expect(after).toBeVisible({ timeout: 60_000 });
    await expect(after.getByRole('heading', { level: 3 })).toHaveText('Revenge taken');
    await expect(after.getByRole('link', { name: 'Take revenge' })).toHaveCount(0);
    expect(problems).toEqual([]);
  });

  test('P7: rivals sniff you, no sniffing camps or shuttered burrows, revenge from the rival’s card', async ({ page }) => {
    test.setTimeout(180_000);
    const problems = watchConsole(page);
    // A rival raids you, and cased the joint first (mock rivals always sniff before the first raid on you).
    await page.goto('/burrow');
    await expect(page.getByRole('button', { name: 'Simulate an incoming raid' })).toBeVisible({ timeout: 60_000 });
    await page.getByRole('button', { name: 'Simulate an incoming raid' }).click();
    const slip = page.getByTestId('report-card').getByTestId('revenge-slip');
    await expect(slip).toBeVisible();
    const rival = ((await slip.getByRole('heading', { level: 3 }).textContent()) ?? '').replace('Revenge on ', '');
    const noses = page.getByTestId('sniffed-note');
    await expect(noses).toBeVisible();
    await expect(noses.getByRole('heading', { name: 'Noses at your door' })).toBeVisible();
    await expect(noses.getByTestId('sniffed-item').first()).toContainText(rival);
    await expect(noses.getByTestId('sniffed-item').first()).toContainText(/sent a scout down lane \d, F[14]–F[36], on layout \d|asked if layout \d's vault is in the top two lanes/);
    await expect(noses).toContainText('The answer went to them alone.');
    expect(await axe(page), 'burrow with the sniffed note').toEqual([]);
    await page.screenshot({ path: shot('P7-burrow-sniffed') });

    // /raid: the rival's card offers revenge; a camp's route has no sniff panel, only a short note.
    await page.goto('/raid');
    await expect(page.getByRole('heading', { name: 'Pick a target' })).toBeVisible({ timeout: 60_000 });
    const rivalCard = page.getByTestId('target-card').filter({ has: page.getByRole('heading', { name: rival, exact: true }) });
    await expect(rivalCard.getByTestId('target-revenge')).toContainText(/left to hit back, on the house/);
    await expect(page.getByTestId('target-revenge')).toHaveCount(1);
    expect(await axe(page), 'target list with a grudge').toEqual([]);
    await card(page, 'c1A').getByRole('button', { name: 'Raid · 1 energy' }).click();
    await page.getByRole('button', { name: 'Pick a route' }).click();
    await expect(page.locator('[data-testid="raid-stage"] button[data-col]')).toHaveCount(28, { timeout: 60_000 });
    await expect(page.getByTestId('sniff-closed')).toHaveText('Camps keep no seal to sniff. Save your whiskers for a rival.');
    await expect(page.getByTestId('sniff-panel')).toHaveCount(0);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await page.getByRole('button', { name: 'Back', exact: true }).click();

    // Raid the rival the normal way: their shutters drop.
    await rivalCard.getByRole('button', { name: 'Raid · 1 energy' }).click();
    await page.getByRole('button', { name: 'Pick a route' }).click();
    await expect(page.locator('[data-testid="raid-stage"] button[data-col]')).toHaveCount(28, { timeout: 60_000 });
    await expect(page.getByTestId('sniff-panel')).toBeVisible();
    await page.getByRole('button', { name: 'Random route' }).click();
    await page.getByRole('button', { name: 'Launch raid · 1 energy' }).click();
    await skipToResult(page);
    await page.getByRole('button', { name: 'Find another target' }).click();

    // Shutters down: no normal raid, but the grudge still opens a free revenge raid, and no nose gets in.
    await expect(rivalCard.getByRole('button', { name: /^Shutters down/ })).toBeDisabled();
    await expect(rivalCard.getByTestId('target-revenge-go')).toBeEnabled();
    await rivalCard.getByTestId('target-revenge-go').click();
    await expect(page.getByRole('heading', { name: `Raiding ${rival}` })).toBeVisible();
    await expect(page.getByTestId('revenge-note')).toContainText(`${rival} raided you`);
    await page.getByRole('button', { name: 'Pick a route' }).click();
    await expect(page.locator('[data-testid="raid-stage"] button[data-col]')).toHaveCount(28, { timeout: 60_000 });
    await expect(page.getByTestId('sniff-closed')).toContainText(/^Their shutters are down, so noses stay out for \d/);
    await expect(page.getByTestId('sniff-panel')).toHaveCount(0);
    expect(await axe(page), 'revenge route behind shutters').toEqual([]);
    await page.screenshot({ path: shot('P7-raid-shutters-no-sniff') });
    await page.getByRole('button', { name: 'Random route' }).click();
    await page.getByRole('button', { name: 'Launch raid · free · revenge' }).click();
    await skipToResult(page);
    await expect(page.getByTestId('revenge-done')).toBeVisible();
    await page.getByRole('button', { name: 'Find another target' }).click();
    // Used up: the card offers it no more.
    await expect(page.getByTestId('target-revenge')).toHaveCount(0);
    expect(problems).toEqual([]);
  });

  test('a revenge link that is no longer good says why and stays on the list', async ({ page }) => {
    const problems = watchConsole(page);
    await page.goto('/raid?revenge=r404');
    await expect(page.getByRole('heading', { name: 'Pick a target' })).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('toast')).toContainText("That revenge isn't yours to take.");
    await expect(page).toHaveURL(/\/raid$/);
    expect(problems).toEqual([]);
  });
});
