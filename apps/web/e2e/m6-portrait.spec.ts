import { expect, test, type Page } from '@playwright/test';
import { isConsoleProblem } from './console';
import { fileURLToPath } from 'node:url';

/** SPEC §13 M6: "dig down" portrait layout, touch input, no horizontal scroll at 360 px. */
const shot = (name: string) => fileURLToPath(new URL(`../../../docs/shots/${name}.png`, import.meta.url));

function watchConsole(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (isConsoleProblem(m)) problems.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  return problems;
}

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Every CellGrid button inside `stage`: full size (portrait lanes ~84 px at 360) and inside the stage. */
async function expectFullSizeCells(page: Page, stageTestId: string): Promise<void> {
  const stage = page.getByTestId(stageTestId);
  const cells = stage.locator('button[data-col][data-lane]');
  await expect(cells).toHaveCount(28, { timeout: 60_000 });
  const box = (await stage.boundingBox())!;
  const rects = await cells.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON() as DOMRect));
  for (const r of rects) {
    expect(r.width, 'lane width').toBeGreaterThanOrEqual(76);
    expect(r.height, 'fork height').toBeGreaterThanOrEqual(76);
    expect(r.bottom, 'cell inside the stage').toBeLessThanOrEqual(box.y + box.height + 1);
    expect(r.right).toBeLessThanOrEqual(360);
  }
  // Fork 1 sits above the back door: the burrow digs down.
  const f1 = rects[0]!;
  const gate = rects[rects.length - 1]!;
  expect(gate.top).toBeGreaterThan(f1.top + 500);
  // A finger on the burrow scrolls the page (Pixi's default is touch-action: none).
  expect(await stage.locator('canvas').evaluate((c) => getComputedStyle(c).touchAction)).toBe('manipulation');
}

test.describe('phone portrait 360 × 740', () => {
  test.use({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });

  test('no horizontal scroll on any page', async ({ page }) => {
    const problems = watchConsole(page);
    for (const path of ['/', '/burrow', '/raid', '/upgrades', '/log']) {
      await page.goto(path);
      await page.waitForTimeout(800);
      expect(await overflow(page), `${path} horizontal overflow`).toBeLessThanOrEqual(0);
    }
    expect(problems).toEqual([]);
  });

  test('/burrow: the whole burrow at full size, tap to place a trap', async ({ page }) => {
    const problems = watchConsole(page);
    await page.goto('/burrow');
    await expectFullSizeCells(page, 'burrow-stage');
    const cell = page.getByTestId('burrow-stage').locator('button[data-col="2"][data-lane="3"]');
    await cell.scrollIntoViewIfNeeded();
    await cell.tap();
    await expect(page.getByTestId('encrypt-seal')).toBeEnabled();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: shot('M6-burrow-phone'), fullPage: true });
    expect(problems).toEqual([]);
  });

  test('/raid: full-size route picking, then a replay box the camera scrolls', async ({ page }) => {
    test.setTimeout(120_000);
    const problems = watchConsole(page);
    await page.goto('/raid');
    const camp = page.getByTestId('target-card').filter({ hasText: 'Bandit camp' }).first();
    await camp.getByRole('button', { name: 'Raid · 1 energy' }).tap();
    // The crew step (P4) comes first: take the default crew and go on to the route.
    await expect(page.getByRole('heading', { name: 'Pick your crew' })).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.getByRole('button', { name: 'Pick a route' }).tap();
    await expectFullSizeCells(page, 'raid-stage');
    for (let col = 0; col < 7; col++) {
      const c = page.getByTestId('raid-stage').locator(`button[data-col="${col}"][data-lane="${col % 4}"]`);
      await c.scrollIntoViewIfNeeded();
      await c.tap();
    }
    await page.screenshot({ path: shot('M6-raid-route-phone'), fullPage: true });
    await page.getByRole('button', { name: 'Launch raid · 1 energy' }).tap();
    const skip = page.getByRole('button', { name: 'Skip', exact: true });
    await expect(skip).toBeEnabled({ timeout: 30_000 });
    const stage = page.getByTestId('raid-stage');
    const box = (await stage.boundingBox())!;
    expect(box.height, 'replay box fits the phone').toBeLessThanOrEqual(740 * 0.7);
    expect(box.height).toBeGreaterThanOrEqual(300);
    // The page brings the replay box to the top; it and its controls fit above the tab bar.
    await page.waitForTimeout(1200);
    const stageTop = (await stage.boundingBox())!.y;
    expect(stageTop).toBeLessThan(140);
    const controls = page.getByRole('group', { name: 'Replay controls' });
    const cb = (await controls.boundingBox())!;
    const navH = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('nav[aria-label="Main"]')!).height) || 0);
    expect(cb.y + cb.height, 'controls visible above the tab bar').toBeLessThanOrEqual(740 - navH + 1);
    await page.waitForTimeout(1300);
    await stage.screenshot({ path: shot('M6-raid-replay-phone') });
    await skip.tap();
    await expect(page.getByTestId('result-card')).toBeVisible({ timeout: 30_000 });
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    expect(problems).toEqual([]);
  });
});
