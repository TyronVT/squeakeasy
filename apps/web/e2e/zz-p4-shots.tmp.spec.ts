import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

// Temporary: 2x screenshots of the P4 screens for docs/shots. Deleted after the run.
const shot = (name: string) => fileURLToPath(new URL(`../../../docs/shots/${name}.png`, import.meta.url));
const KEY = 'squeakeasy.mock.v2';

type Kind = 'empty' | 'spike' | 'grate' | 'axe' | 'vent' | 'guardEmber' | 'guardIron' | 'guardFrost';
interface Fork {
  kind: Kind;
  lane: number;
}
interface World {
  targets: { id: string; kind: string; next: number; deck: { layout: { forks: Fork[]; vault: number } }[] }[];
}
const ELEMENT: Record<Exclude<Kind, 'empty'>, string> = {
  spike: 'plain',
  grate: 'ember',
  axe: 'iron',
  vent: 'frost',
  guardEmber: 'ember',
  guardIron: 'iron',
  guardFrost: 'frost',
};
const GUARD = (k: Kind) => k.startsWith('guard');
/** The lead element that counters a piece element (BEATS: iron beats ember, ember beats frost, frost beats iron). */
const COUNTER: Record<string, string> = { ember: 'Iron', frost: 'Ember', iron: 'Frost' };
const covers = (f: Fork, lane: number) => f.kind !== 'empty' && (f.lane === lane || (GUARD(f.kind) && (f.lane + 1) % 4 === lane));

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
  await page.waitForTimeout(1200);
};
const hook = (page: Page) => page.evaluate(() => ({ layout: window.__squeakeasyBurrow!.layout, tool: window.__squeakeasyBurrow!.tool }));
const chip = (page: Page, re: RegExp) => page.getByTestId('piece-palette').getByRole('button', { name: re });

async function rig(page: Page): Promise<void> {
  await page.goto('/burrow');
  await page.waitForFunction(() => window.__squeakeasyBurrow?.ready === true, null, { timeout: 60_000 });
  const cell = (c: number, l: number) => page.getByTestId('burrow-stage').locator(`button[data-col="${c}"][data-lane="${l}"]`);
  await chip(page, /^Clear fork/).click();
  await expect.poll(async () => (await hook(page)).tool).toBe('empty');
  for (const [c, f] of (await hook(page)).layout!.forks.entries()) {
    if (f.kind === 'empty') continue;
    await cell(c, f.lane).click();
    await expect.poll(async () => (await hook(page)).layout?.forks[c]?.kind).toBe('empty');
  }
  const place = async (re: RegExp, kind: string, c: number, l: number) => {
    await chip(page, re).click();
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

/** A target whose next layout holds an element piece, a crew whose lead there counters it, and a route that walks into only that piece. */
function plan(w: World) {
  for (const preferGuard of [false, true]) {
    for (const t of w.targets) {
      const { forks, vault } = t.deck[t.next]!.layout;
      const col = forks.findIndex((f) => f.kind !== 'empty' && ELEMENT[f.kind] !== 'plain' && GUARD(f.kind) === preferGuard);
      if (col < 0) continue;
      const piece = forks[col]!;
      const clear = (f: Fork) => [0, 1, 2, 3].find((l) => !covers(f, l))!;
      const route = forks.map((f, j) => (j === col ? piece.lane : clear(f)));
      route.push(vault);
      const crew = ['Plain', 'Ember', 'Frost'];
      crew[col % 3] = COUNTER[ELEMENT[piece.kind as Exclude<Kind, 'empty'>]]!;
      return { id: t.id, col, route, crew };
    }
  }
  return null;
}

test.describe('P4 shots, desktop 2x', () => {
  test.use({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  test.setTimeout(600_000);

  test('burrow, raid, replay, result, report', async ({ page }) => {
    await page.goto('/burrow');
    await page.waitForFunction(() => window.__squeakeasyBurrow?.ready === true, null, { timeout: 60_000 });
    await patch(page, 'w.levels.kinds = 3; w.levels.crew = 2;');
    await rig(page);
    await chip(page, /^Iron guard/).click();
    await still(page);
    await page.screenshot({ path: shot('P4-burrow-editor') });
    await page.getByTestId('encrypt-seal').click();
    await page.waitForFunction(
      () => {
        const h = window.__squeakeasyBurrow;
        return !!h && h.sealed && h.chipLanded && !h.sealing && !h.dirty;
      },
      null,
      { timeout: 90_000 },
    );
    await still(page);
    await page.screenshot({ path: shot('P4-burrow-sealed') });

    // Raid: cards, crew, route, the counter beat, result.
    await page.goto('/raid');
    await expect(page.getByTestId('target-card').first()).toBeVisible({ timeout: 60_000 });
    await still(page);
    await page.screenshot({ path: shot('P4-raid-cards') });
    const w = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!) as World, KEY);
    const p = plan(w);
    expect(p, 'a target with an element piece').not.toBeNull();
    const { id, col, route, crew } = p!;
    await page.locator(`[data-testid="target-card"][data-target="${id}"]`).getByRole('button', { name: 'Raid · 1 energy' }).click();
    await expect(page.getByRole('heading', { name: 'Pick your crew' })).toBeVisible();
    for (const [i, el] of crew.entries()) {
      await page.getByRole('button', { name: new RegExp(`^Mouse ${i + 1}\\b`) }).click();
      await page.getByTestId('crew-element').filter({ hasText: new RegExp(`^${el}`) }).click();
    }
    await expect(page.getByTestId('crew-summary')).toHaveText(`Your crew: ${crew[0]}, ${crew[1]} and ${crew[2]}`);
    await page.getByRole('button', { name: new RegExp(`^Mouse ${(col % 3) + 1}\\b`) }).click();
    await still(page);
    await page.screenshot({ path: shot('P4-raid-crew') });
    await page.getByRole('button', { name: 'Pick a route' }).click();
    await expect(page.locator('[data-testid="raid-stage"] button[data-col]')).toHaveCount(28, { timeout: 60_000 });
    for (const [c, l] of route.entries()) await page.locator(`[data-testid="raid-stage"] button[data-col="${c}"][data-lane="${l}"]`).click();
    await expect(page.getByText('7 of 7 picked')).toBeVisible();
    await still(page);
    await page.screenshot({ path: shot('P4-raid-route') });
    await page.getByRole('button', { name: 'Launch raid · 1 energy' }).click();
    await expect(page.getByTestId('replay-log').getByRole('listitem').filter({ hasText: /countered!/ })).toHaveCount(1, { timeout: 180_000 });
    await page.waitForTimeout(700);
    await page.screenshot({ path: shot('P4-raid-replay-counter') });
    const skip = page.getByRole('button', { name: 'Skip', exact: true });
    const result = page.getByTestId('result-card');
    await expect
      .poll(
        async () => {
          if (await result.isVisible()) return true;
          if (await skip.isEnabled().catch(() => false)) await skip.press('Enter', { timeout: 3_000 }).catch(() => undefined);
          return result.isVisible();
        },
        { timeout: 90_000, intervals: [1_000] },
      )
      .toBe(true);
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

test.describe('P4 shots, phone 2x', () => {
  test.use({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  test.setTimeout(300_000);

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
