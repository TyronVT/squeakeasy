import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

// Temporary: 2x screenshots of the P4 screens for docs/shots. Deleted after the run.
const shot = (name: string) => fileURLToPath(new URL(`../../../docs/shots/${name}.png`, import.meta.url));
const KEY = 'squeakeasy.mock.v2';

async function patch(page: Page, fn: string): Promise<void> {
  await page.evaluate(
    ([k, f]) => {
      const w = JSON.parse(localStorage.getItem(k)!);
      // eslint-disable-next-line @typescript-eslint/no-implied-eval
      new Function('w', f)(w);
      localStorage.setItem(k, JSON.stringify(w));
    },
    [KEY, fn] as const,
  );
}

const still = async (page: Page) => {
  await page.mouse.move(2, 2);
  await page.waitForTimeout(900);
};

const hook = (page: Page) => page.evaluate(() => ({ layout: window.__squeakeasyBurrow!.layout, tool: window.__squeakeasyBurrow!.tool }));

async function rig(page: Page): Promise<void> {
  await page.goto('/burrow');
  await page.waitForFunction(() => window.__squeakeasyBurrow?.ready === true, null, { timeout: 60_000 });
  const chip = (re: RegExp) => page.getByTestId('piece-palette').getByRole('button', { name: re });
  const cell = (c: number, l: number) => page.getByTestId('burrow-stage').locator(`button[data-col="${c}"][data-lane="${l}"]`);
  await chip(/^Clear fork/).click();
  for (const [c, f] of (await hook(page)).layout!.forks.entries()) {
    if (f.kind === 'empty') continue;
    await cell(c, f.lane).click();
    await expect.poll(async () => (await hook(page)).layout?.forks[c]?.kind).toBe('empty');
  }
  const place = async (re: RegExp, kind: string, c: number, l: number) => {
    await chip(re).click();
    await expect.poll(async () => (await hook(page)).tool).toBe(kind);
    await cell(c, l).click();
    await expect.poll(async () => (await hook(page)).layout?.forks[c]).toEqual({ kind, lane: l });
  };
  await place(/^Spike/, 'spike', 0, 0);
  await place(/^Ember grate/, 'grate', 1, 1);
  await place(/^Swinging axe/, 'axe', 2, 2);
  await place(/^Frost vent/, 'vent', 3, 3);
  await place(/^Frost guard/, 'guardFrost', 4, 3);
}

test.describe('P4 shots, desktop 2x', () => {
  test.use({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  test.setTimeout(400_000);

  test('burrow, raid, replay, result, report', async ({ page }) => {
    await page.goto('/burrow');
    await page.waitForFunction(() => window.__squeakeasyBurrow?.ready === true, null, { timeout: 60_000 });
    await patch(page, 'w.levels.kinds = 3; w.levels.crew = 1;');
    await rig(page);
    await chip(page, /^Iron guard/).click();
    await still(page);
    await page.screenshot({ path: shot('P4-burrow-editor'), fullPage: true });
    await page.getByTestId('encrypt-seal').click();
    await page.waitForFunction(() => {
      const h = window.__squeakeasyBurrow;
      return !!h && h.sealed && h.chipLanded && !h.sealing && !h.dirty;
    }, null, { timeout: 60_000 });
    await still(page);
    await page.screenshot({ path: shot('P4-burrow-sealed'), fullPage: true });

    // Raid: cards, crew (iron leads F1 & F4), route, the counter beat, result.
    await page.goto('/raid');
    await expect(page.getByTestId('target-card').first()).toBeVisible({ timeout: 60_000 });
    await still(page);
    await page.screenshot({ path: shot('P4-raid-cards') });
    await page.locator('[data-testid="target-card"][data-target="c1A"]').getByRole('button', { name: 'Raid · 1 energy' }).click();
    await expect(page.getByRole('heading', { name: 'Pick your crew' })).toBeVisible();
    await page.getByTestId('crew-element').filter({ hasText: /^Iron/ }).click();
    await page.getByRole('button', { name: /^Mouse 2\b/ }).click();
    await page.getByTestId('crew-element').filter({ hasText: /^Ember/ }).click();
    await page.getByRole('button', { name: /^Mouse 3\b/ }).click();
    await still(page);
    await page.screenshot({ path: shot('P4-raid-crew') });
    await page.getByRole('button', { name: 'Pick a route' }).click();
    await expect(page.locator('[data-testid="raid-stage"] button[data-col]')).toHaveCount(28, { timeout: 60_000 });
    // c1A on the seeded world: F2 spike lane 3, F3 spike lane 4, F4 grate lane 1, F6 spike lane 2, door lane 3.
    for (const [c, l] of [0, 0, 0, 0, 0, 0, 2].entries()) await page.locator(`[data-testid="raid-stage"] button[data-col="${c}"][data-lane="${l}"]`).click();
    await still(page);
    await page.screenshot({ path: shot('P4-raid-route') });
    await page.getByRole('button', { name: 'Launch raid · 1 energy' }).click();
    await expect(page.getByTestId('replay-log').getByRole('listitem').filter({ hasText: /countered!/ })).toHaveCount(1, { timeout: 150_000 });
    await page.screenshot({ path: shot('P4-raid-replay-counter') });
    await expect(page.getByTestId('result-card')).toBeVisible({ timeout: 150_000 });
    await still(page);
    await page.screenshot({ path: shot('P4-raid-result'), fullPage: true });

    // Sleep: the defense report shows their crew and the layout's manifest.
    await page.getByRole('button', { name: 'Sleep 8h' }).click();
    await page.getByTestId('raid-notice').getByRole('link').click();
    await expect(page.getByTestId('report-card')).toBeVisible({ timeout: 60_000 });
    await still(page);
    await page.getByTestId('report-card').screenshot({ path: shot('P4-burrow-report') });
  });
});

const chip = (page: Page, re: RegExp) => page.getByTestId('piece-palette').getByRole('button', { name: re });

test.describe('P4 shots, phone 2x', () => {
  test.use({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  test.setTimeout(240_000);

  test('burrow and crew on a phone', async ({ page }) => {
    await page.goto('/burrow');
    await page.waitForFunction(() => window.__squeakeasyBurrow?.ready === true, null, { timeout: 60_000 });
    await patch(page, 'w.levels.kinds = 3;');
    await rig(page);
    await still(page);
    await page.screenshot({ path: shot('P4-burrow-phone'), fullPage: true });
    await page.goto('/raid');
    await expect(page.getByTestId('target-card').first()).toBeVisible({ timeout: 60_000 });
    await page.locator('[data-testid="target-card"][data-target="p2"]').getByRole('button', { name: 'Raid · 1 energy' }).tap();
    await expect(page.getByRole('heading', { name: 'Pick your crew' })).toBeVisible();
    await still(page);
    await page.screenshot({ path: shot('P4-raid-crew-phone'), fullPage: true });
  });
});
