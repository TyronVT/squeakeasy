import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { isConsoleProblem } from './console';

/**
 * P4 /raid on rules v2 (docs/PIVOT.md §2.3–2.4): manifest chips on the target cards, the crew step
 * (default plain crew, frost and iron locked at Crew elements level 1), and a raid with an ember
 * crew through to the replay. Mock client, fresh world per test (empty localStorage).
 * Run: `PW_DEV=1 npx playwright test e2e/p4-raid.spec.ts` (or against a production build).
 */
const shot = (name: string) => fileURLToPath(new URL(`../../../docs/shots/${name}.png`, import.meta.url));
const STORAGE_KEY = 'squeakeasy.mock.v2';
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const STRUCTURE = ['landmark-one-main', 'landmark-unique', 'page-has-heading-one', 'heading-order', 'empty-heading', 'region'];
const PIECE_NAMES: Record<string, string> = {
  spike: 'Spike',
  grate: 'Ember grate',
  axe: 'Swinging axe',
  vent: 'Frost vent',
  guardEmber: 'Ember guard',
  guardIron: 'Iron guard',
  guardFrost: 'Frost guard',
};

interface MockTargetLite {
  id: string;
  name: string;
  next: number;
  deck: { manifest: Record<string, number> }[];
}
interface MockWorldLite {
  levels: Record<string, number>;
  targets: MockTargetLite[];
}

function watchConsole(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (isConsoleProblem(m)) problems.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  return problems;
}

async function openList(page: Page): Promise<void> {
  await page.goto('/raid');
  await expect(page.getByRole('heading', { name: 'Pick a target' })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('target-card').first()).toBeVisible();
}

const world = (page: Page) =>
  page.evaluate((k) => JSON.parse(window.localStorage.getItem(k) ?? 'null') as MockWorldLite | null, STORAGE_KEY);

const card = (page: Page, id: string) => page.locator(`[data-testid="target-card"][data-target="${id}"]`);
const slot = (page: Page, n: number) => page.getByRole('button', { name: new RegExp(`^Mouse ${n}\\b`) });
const element = (page: Page, name: string) => page.getByTestId('crew-element').filter({ hasText: new RegExp(`^${name}`) });

async function openCrew(page: Page, id: string): Promise<void> {
  await card(page, id).getByRole('button', { name: 'Raid · 1 energy' }).click();
  await expect(page.getByRole('heading', { name: 'Pick your crew' })).toBeVisible();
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

/** Visible buttons on the crew step smaller than 44 × 44 px (SPEC §11). */
function smallControls(page: Page) {
  return page.evaluate(() => {
    const out: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('[data-testid="raid-flow"] button, [data-testid="raid-flow"] a[href]')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      if (r.width < 43.5 || r.height < 43.5) out.push(`${el.textContent?.trim().slice(0, 30)} ${Math.round(r.width)}×${Math.round(r.height)}`);
    }
    return out;
  });
}

test.describe('/raid v2', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('target cards show the public manifest as piece chips', async ({ page }) => {
    const problems = watchConsole(page);
    await openList(page);
    const w = await world(page);
    expect(w).not.toBeNull();
    for (const t of w!.targets) {
      const manifest = t.deck[t.next]!.manifest;
      const held = Object.entries(manifest).filter(([, n]) => n > 0);
      const c = card(page, t.id);
      const chips = c.getByTestId('target-manifest').getByRole('listitem');
      await expect(chips).toHaveCount(held.length);
      for (const [kind, n] of held) {
        await expect(c.getByTestId('target-manifest')).toContainText(`${PIECE_NAMES[kind]}`);
        await expect(c.getByTestId('target-manifest').locator(`[data-kind="${kind}"]`)).toContainText(`×${n}`);
      }
      const pieces = held.reduce((s, [, n]) => s + n, 0);
      await expect(c.getByTestId('target-manifest-line')).toHaveText(new RegExp(`^${pieces} pieces?, \\d+ rig points?$`));
      // Chips are read-only on a card: no buttons besides Raid.
      await expect(c.getByRole('button')).toHaveCount(1);
    }
    await page.screenshot({ path: shot('P4-raid-cards') });
    expect(problems).toEqual([]);
  });

  test('crew step: plain by default, frost and iron locked at level 0, zero axe violations', async ({ page }) => {
    test.setTimeout(90_000);
    const problems = watchConsole(page);
    await openList(page);
    expect((await world(page))!.levels.crew).toBe(0);
    await openCrew(page, 'p1');

    // Three mice in lead order, mouse 1 picked, all plain.
    const slots = page.getByTestId('crew-slot');
    await expect(slots).toHaveCount(3);
    for (let i = 0; i < 3; i++) await expect(slots.nth(i)).toHaveAttribute('data-element', 'plain');
    await expect(slot(page, 1)).toHaveAttribute('aria-pressed', 'true');
    await expect(slot(page, 2)).toHaveAttribute('aria-pressed', 'false');
    await expect(slot(page, 1)).toContainText('leads F1 & F4');
    await expect(slot(page, 3)).toContainText('leads F3 & F6');
    await expect(page.getByTestId('crew-summary')).toHaveText('Your crew: Plain, Plain and Plain');

    // The tray: plain and ember open, iron and frost locked with a reason.
    await expect(element(page, 'Plain')).toHaveAttribute('aria-pressed', 'true');
    await expect(element(page, 'Ember')).not.toHaveAttribute('aria-disabled', 'true');
    for (const [name, lvl] of [
      ['Iron', 2],
      ['Frost', 3],
    ] as const) {
      const b = element(page, name);
      await expect(b).toHaveAttribute('aria-disabled', 'true');
      await expect(b).toHaveAccessibleDescription(`Not yet: ${name} mice join with Crew elements level ${lvl}.`);
      await b.click({ force: true });
      await expect(b).toHaveAttribute('aria-pressed', 'false');
    }
    await expect(page.getByTestId('crew-summary')).toHaveText('Your crew: Plain, Plain and Plain');

    // The case file shows the manifest and the matchups for those pieces, never a position.
    const file = page.getByTestId('crew-manifest');
    await expect(file.getByRole('heading', { name: "What's rigged" })).toBeVisible();
    await expect(file.getByRole('list', { name: "nyx.eth's pieces" })).toBeVisible();
    await expect(file).toContainText(/\d+ pieces?, \d+ rig points?\. Which fork each one guards stays sealed\./);
    await expect(file).toContainText('Plain mice never counter and are never weak.');
    const notes = await file.getByRole('list', { name: 'Matchups' }).getByRole('listitem').allInnerTexts();
    expect(notes.length).toBeGreaterThan(0);
    for (const n of notes) expect(n).not.toMatch(/\bF\d\b|fork \d|lane/i);

    // Keyboard: Tab to mouse 2, Enter picks it; the tray follows.
    await slot(page, 2).focus();
    await page.keyboard.press('Enter');
    await expect(slot(page, 2)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('Mouse 2 carries')).toBeVisible();
    await element(page, 'Ember').focus();
    await page.keyboard.press('Space');
    await expect(slots.nth(1)).toHaveAttribute('data-element', 'ember');
    await expect(page.getByTestId('crew-summary')).toHaveText('Your crew: Plain, Ember and Plain');

    expect(await smallControls(page)).toEqual([]);
    expect(await axe(page)).toEqual([]);
    await page.screenshot({ path: shot('P4-raid-crew') });
    // Daylight theme too.
    await page.emulateMedia({ colorScheme: 'light' });
    expect(await axe(page)).toEqual([]);
    expect(problems).toEqual([]);
  });

  test('a raid with an ember crew reaches the replay', async ({ page }) => {
    test.setTimeout(240_000);
    const problems = watchConsole(page);
    // Reduced motion: the replay cross-fades instead of travelling, which keeps this test quick on
    // software-rendered CI browsers (the full-motion replay is covered by m5-raid).
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openList(page);
    await openCrew(page, 'c1A');
    for (const n of [1, 2, 3]) {
      await slot(page, n).click();
      await element(page, 'Ember').click();
    }
    await expect(page.getByTestId('crew-summary')).toHaveText('Your crew: Ember, Ember and Ember');

    await page.getByRole('button', { name: 'Pick a route' }).click();
    await expect(page.locator('[data-testid="raid-stage"] button[data-col]')).toHaveCount(28, { timeout: 60_000 });
    await expect(page.getByTestId('route-crew')).toContainText('Ember, Ember and Ember');
    await expect(page.getByText(/A fork may hold a trap, a guard or nothing at all/).first()).toBeAttached();
    // The manifest stays in view while routing.
    await expect(page.getByRole('list', { name: /'s pieces$/ })).toBeVisible();

    // Back to the crew keeps the crew; forward again.
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page.getByTestId('crew-summary')).toHaveText('Your crew: Ember, Ember and Ember');
    await page.getByRole('button', { name: 'Pick a route' }).click();
    await expect(page.locator('[data-testid="raid-stage"] button[data-col]')).toHaveCount(28, { timeout: 60_000 });

    await page.getByRole('button', { name: 'Random route' }).click();
    await page.getByRole('button', { name: 'Launch raid · 1 energy' }).click();
    await expect(page.getByTestId('raid-stepper')).toBeVisible();
    await expect(page.getByRole('progressbar', { name: 'Replay progress' })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('raid-flow')).toHaveAttribute('data-view', 'replay');

    // Skip to the result: Enter on the focused Skip button (keyboard, so a slow frame never blocks the press).
    const result = page.getByTestId('result-card');
    const skip = page.getByRole('button', { name: 'Skip', exact: true });
    await expect
      .poll(
        async () => {
          if (await result.isVisible()) return true;
          if (await skip.isEnabled().catch(() => false)) await skip.press('Enter', { timeout: 3_000 }).catch(() => undefined);
          return result.isVisible();
        },
        { timeout: 120_000, intervals: [2_000] },
      )
      .toBe(true);
    await expect(result.getByRole('img', { name: /of 3 stars/ })).toBeVisible();
    expect(problems).toEqual([]);
  });
});

test.describe('/raid v2 on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  test('crew step fits, controls ≥ 44 px, zero axe violations', async ({ page }) => {
    test.setTimeout(90_000);
    const problems = watchConsole(page);
    await openList(page);
    await card(page, 'p2').getByRole('button', { name: 'Raid · 1 energy' }).tap();
    await expect(page.getByRole('heading', { name: 'Pick your crew' })).toBeVisible();
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over, 'horizontal overflow (px)').toBeLessThanOrEqual(0);
    expect(await smallControls(page)).toEqual([]);
    expect(await axe(page)).toEqual([]);
    await page.screenshot({ path: shot('P4-raid-crew-phone'), fullPage: true });
    expect(problems).toEqual([]);
  });
});
