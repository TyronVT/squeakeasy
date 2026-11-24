import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { isConsoleProblem } from './console';

/**
 * P6 upgrades (docs/PIVOT.md §2.7) on the mock client: the /upgrades cards say what the next level
 * does in plain words (with cost and timer), and each finished option track visibly changes what the
 * player can do: `kinds` unlocks the axe in the burrow's rig kit, `budget` adds a rig point to the
 * budget strip, `crew` unlocks iron mice in the crew picker, `nose` raises the whisker cap in the
 * sniff panel. Fresh world per test, with gold in the vault so every build can be paid.
 * Run: `PW_DEV=1 npx playwright test e2e/p6-upgrades.spec.ts` (or against a production build).
 */
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

function watchConsole(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (isConsoleProblem(m)) problems.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  return problems;
}

/** Fresh mock world with 20,000 gold in the vault (the mock reads `squeakeasy.mock.v2` on load). */
async function openRich(page: Page): Promise<void> {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('p6-upgrades-e2e')) return;
    sessionStorage.setItem('p6-upgrades-e2e', '1');
    localStorage.clear();
    localStorage.setItem('squeakeasy.onboarded', '2'); // e2e/onboarded.ts
  });
  await page.goto('/upgrades');
  await expect(page.getByTestId('builder')).toBeVisible({ timeout: 60_000 });
  await page.evaluate(() => {
    const w = JSON.parse(localStorage.getItem('squeakeasy.mock.v2')!) as { vault: number };
    w.vault = 20_000;
    localStorage.setItem('squeakeasy.mock.v2', JSON.stringify(w));
  });
  await page.reload();
  await expect(page.getByTestId('builder')).toContainText('Your builder is free', { timeout: 60_000 });
}

const track = (page: Page, key: string) => page.locator(`[data-track="${key}"]`);

/** Buy the next level of `key` and skip time (+1h) until the builder is free again. Returns the toast. */
async function build(page: Page, key: string, finished: RegExp): Promise<string> {
  await track(page, key).getByRole('button', { name: 'Upgrade' }).click();
  await expect(page.getByTestId('builder')).toContainText('Building:');
  for (let i = 0; i < 4; i++) {
    if ((await page.getByTestId('builder').getAttribute('data-state')) === 'idle') break;
    await page.getByRole('button', { name: '+1h' }).click();
  }
  await expect(page.getByTestId('builder')).toContainText('Your builder is free');
  await expect(page.getByTestId('toast')).toContainText(finished);
  return (await page.getByTestId('toast').textContent()) ?? '';
}

/** The first number in a text ("…13 rig points…" → 13). */
const num = (text: string) => Number(/(\d+)/.exec(text)?.[1]);

test.describe('P6 upgrades', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('cards: level, plain-words effect, cost and timer for every track', async ({ page }) => {
    const problems = watchConsole(page);
    await openRich(page);
    const want: Record<string, { effect: string; now: string }> = {
      kinds: { effect: 'Unlocks the swinging axe', now: 'Spike and ember grate' },
      crew: { effect: 'Unlocks iron mice', now: 'Plain and ember mice' },
      budget: { effect: '+1 rig point', now: 'rig points' },
      nose: { effect: '+1 whisker', now: 'whiskers' },
      cap: { effect: 'gold of pantry room', now: 'gold in the pantry' },
      prod: { effect: 'gold an hour', now: 'gold an hour' },
      slot: { effect: '+1 layout in the rotation', now: '3 layouts' },
    };
    for (const [key, w] of Object.entries(want)) {
      const c = track(page, key);
      await expect(c.getByTestId('upgrade-effect')).toContainText(w.effect);
      await expect(c.getByTestId('upgrade-now')).toContainText(w.now);
      await expect(c).toContainText(/Level 1 of \d/);
      await expect(c).toContainText(/\d[\d,]* gold/);
      await expect(c).toContainText(/\d+h|\d+m/);
    }
    for (const key of ['trap', 'hp']) await expect(track(page, key)).toHaveCount(0);
    // The UI-kit previews: piece tag, element medal, budget tacks, whiskers.
    await expect(track(page, 'kinds').locator('[data-preview="pieces"] [data-kind="axe"]')).toBeVisible();
    await expect(track(page, 'crew').locator('[data-preview="elements"] [data-element="iron"]')).toBeVisible();
    await expect(track(page, 'budget').locator('[data-preview="budget"]')).toBeVisible();
    await expect(track(page, 'nose').locator('[data-preview="whiskers"]')).toBeVisible();

    const axe = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(axe.violations.map((v) => v.id)).toEqual([]);
    expect(problems).toEqual([]);
  });

  test('finished upgrades change the burrow palette, budget, crew picker and whiskers', async ({ page }) => {
    test.setTimeout(180_000);
    const problems = watchConsole(page);
    await openRich(page);

    await build(page, 'kinds', /swinging axe is in your rig kit/);
    await expect(track(page, 'kinds').getByTestId('upgrade-effect')).toHaveText('Unlocks the frost vent');
    await expect(track(page, 'kinds')).toContainText('Level 2 of 4');
    // The toasts name the new totals (rules v2 budgetFor / whiskerCap); the screens must agree.
    const points = num(await build(page, 'budget', /Upgrade finished: \d+ rig points for every layout/));
    await build(page, 'crew', /iron mice can join your crew/);
    const whiskers = num(await build(page, 'nose', /Upgrade finished: room for \d+ whiskers/));

    // Burrow: the axe tag is unlocked, the vent still locked; the budget strip has one more hole.
    await page.goto('/burrow');
    await page.waitForFunction(() => window.__squeakeasyBurrow?.ready === true, null, { timeout: 60_000 });
    const palette = page.getByTestId('piece-palette');
    await expect(palette.getByRole('button', { name: /^Swinging axe/ })).not.toHaveAttribute('aria-disabled', 'true');
    await expect(palette.getByRole('button', { name: /^Frost vent/ })).toHaveAttribute('aria-disabled', 'true');
    // The lock names the level the workshop card counts to (the kinds card now reads "Level 2 of 4").
    await expect(palette.getByRole('button', { name: /^Frost vent/ })).toHaveAccessibleDescription('Not yet: comes with Trap kinds level 3.');
    await expect(page.getByTestId('budget-pips').getByRole('img')).toHaveAttribute('aria-label', new RegExp(`^Budget \\d+ of ${points}\\b`));

    // Raid: iron mice are pickable, frost still locked; the sniff tin holds one more whisker.
    await page.goto('/raid');
    await expect(page.getByRole('heading', { name: 'Pick a target' })).toBeVisible({ timeout: 60_000 });
    await page.locator('[data-testid="target-card"][data-target="p1"]').getByRole('button', { name: 'Raid · 1 energy' }).click();
    await expect(page.getByRole('heading', { name: 'Pick your crew' })).toBeVisible();
    const element = (name: string) => page.getByTestId('crew-element').filter({ hasText: new RegExp(`^${name}`) });
    await expect(element('Iron')).not.toHaveAttribute('aria-disabled', 'true');
    await expect(element('Frost')).toHaveAttribute('aria-disabled', 'true');
    await expect(element('Frost')).toHaveAccessibleDescription('Not yet: Frost mice join with Crew elements level 3.');
    await page.getByRole('button', { name: 'Pick a route' }).click();
    await expect(page.getByTestId('sniff-panel').getByRole('img', { name: new RegExp(`^Whiskers \\d+ of ${whiskers}$`) })).toBeVisible({ timeout: 60_000 });

    expect(problems).toEqual([]);
  });
});
