import AxeBuilder from '@axe-core/playwright';
import { expect as baseExpect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { isConsoleProblem } from './console';

/**
 * P4 /burrow on rules v2 (docs/PIVOT.md §2.2–2.3): the rig kit (piece palette with locked tags and
 * the empty tag), placing pieces one per fork within the budget, guards between lanes (and the
 * wrap from lane 4), an over-budget refusal, the manifest preview, the 32-bit packed register, the
 * seal, and axe with zero violations. Mock mode, no wallet.
 * Run: `PW_DEV=1 npx playwright test e2e/p4-burrow.spec.ts` (or against a production build).
 */
const shot = (name: string) => fileURLToPath(new URL(`../../../docs/shots/${name}.png`, import.meta.url));
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
/** Generous waits: the scene and axe are slow on a loaded CI box. */
const expect = baseExpect.configure({ timeout: 20_000 });
const POLL = { timeout: 20_000 } as const;
test.describe.configure({ timeout: 240_000 });

function watchConsole(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (isConsoleProblem(m)) problems.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  return problems;
}

type Kind = 'empty' | 'spike' | 'grate' | 'axe' | 'vent' | 'guardEmber' | 'guardIron' | 'guardFrost';
interface Fork {
  kind: Kind;
  lane: number;
}

/**
 * Fresh mock world, then (optionally) edit it in storage and reload: the `kinds` upgrade level and
 * slot 1's layout. The mock reads `squeakeasy.mock.v2` on load (MockGameClient STORAGE_KEY).
 */
async function open(page: Page, edit?: { kinds?: number; slot0?: { forks: Fork[]; vault: number } }): Promise<void> {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('p4-burrow-e2e')) return;
    sessionStorage.setItem('p4-burrow-e2e', '1');
    localStorage.clear();
    localStorage.setItem('squeakeasy.onboarded', '2'); // e2e/onboarded.ts
  });
  await page.goto('/burrow');
  await ready(page);
  if (!edit) return;
  await page.evaluate((e) => {
    const w = JSON.parse(localStorage.getItem('squeakeasy.mock.v2')!) as {
      levels: Record<string, number>;
      deck: { layout: unknown; manifest: Record<string, number>; saved: boolean }[];
    };
    if (e.kinds !== undefined) w.levels.kinds = e.kinds;
    if (e.slot0) w.deck[0]!.layout = e.slot0;
    localStorage.setItem('squeakeasy.mock.v2', JSON.stringify(w));
  }, edit);
  await page.reload();
  await ready(page);
}

const ready = (page: Page) => page.waitForFunction(() => window.__squeakeasyBurrow?.ready === true, null, { timeout: 60_000 });

const hook = (page: Page) =>
  page.evaluate(() => {
    const h = window.__squeakeasyBurrow!;
    return { layout: h.layout, manifest: h.manifest, budget: h.budget, tool: h.tool, problem: h.problem, sealed: h.sealed, dirty: h.dirty };
  });

const cell = (page: Page, col: number, lane: number) => page.locator(`[data-col="${col}"][data-lane="${lane}"]`);
const chip = (page: Page, name: RegExp) => page.getByTestId('piece-palette').getByRole('button', { name });
const CHIP = {
  spike: /^Spike/,
  grate: /^Ember grate/,
  axe: /^Swinging axe/,
  vent: /^Frost vent/,
  guardEmber: /^Ember guard/,
  guardIron: /^Iron guard/,
  guardFrost: /^Frost guard/,
  empty: /^Clear fork/,
} as const;

async function pickTool(page: Page, kind: keyof typeof CHIP): Promise<void> {
  await chip(page, CHIP[kind]).click();
  await expect(chip(page, CHIP[kind])).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await hook(page)).tool, POLL).toBe(kind);
}

/** Pick `kind` and tap (col, lane); the draft must then hold it there. */
async function place(page: Page, kind: Exclude<keyof typeof CHIP, 'empty'>, col: number, lane: number): Promise<void> {
  await pickTool(page, kind);
  await cell(page, col, lane).click();
  await expect.poll(async () => (await hook(page)).layout?.forks[col], POLL).toEqual({ kind, lane });
}

/** The empty tag on every fork that holds a piece. */
async function clearAll(page: Page): Promise<void> {
  await pickTool(page, 'empty');
  const forks = (await hook(page)).layout!.forks;
  for (const [col, f] of forks.entries()) {
    if (f.kind === 'empty') continue;
    await cell(page, col, f.lane).click();
    await expect.poll(async () => (await hook(page)).layout?.forks[col]?.kind, POLL).toBe('empty');
  }
  expect((await hook(page)).budget.used).toBe(0);
}

async function sealAndLand(page: Page): Promise<void> {
  await page.getByTestId('encrypt-seal').click();
  await page.waitForFunction(
    () => {
      const h = window.__squeakeasyBurrow;
      return !!h && h.sealed && h.chipLanded && !h.sealing && !h.dirty;
    },
    null,
    { timeout: 45_000 }, // the seal runs on rAF: slow on a loaded software-GL box
  );
}

async function axe(page: Page): Promise<string[]> {
  await page.waitForTimeout(350);
  const r = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(' | ')}`);
}

test.describe('/burrow piece editor on desktop', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('a fresh burrow: locked tags say why and cannot be picked', async ({ page }) => {
    const problems = watchConsole(page);
    await open(page);
    await expect(page.getByRole('heading', { name: 'Rig kit' })).toBeVisible();
    const start = await hook(page);
    expect(start.tool).toBe('spike');
    expect(start.budget.total).toBe(12);
    expect(start.layout?.forks).toHaveLength(6);

    // Trap kinds level 1: spike and ember grate; the rest are locked with the upgrade that brings them.
    for (const k of ['spike', 'grate'] as const) await expect(chip(page, CHIP[k])).not.toHaveAttribute('aria-disabled', 'true');
    for (const k of ['axe', 'vent', 'guardEmber', 'guardIron', 'guardFrost'] as const) {
      await expect(chip(page, CHIP[k])).toHaveAttribute('aria-disabled', 'true');
    }
    const guard = chip(page, CHIP.guardFrost);
    await expect(guard).toHaveAccessibleDescription('Not yet: comes with Trap kinds level 4.');
    // aria-disabled keeps it focusable; Playwright treats it as disabled, so force the click.
    await guard.click({ force: true });
    await expect(guard).toHaveAttribute('aria-pressed', 'false');
    expect((await hook(page)).tool).toBe('spike');
    // The reason slip shows on keyboard focus too.
    await guard.focus();
    await expect(page.getByText('Not yet: comes with Trap kinds level 4.').first()).toBeVisible();

    expect(await axe(page)).toEqual([]);
    expect(problems, 'console errors/warnings').toEqual([]);
  });

  test('places five kinds within budget, refuses an over-budget guard, previews the manifest, and seals', async ({ page }) => {
    const problems = watchConsole(page);
    await open(page, { kinds: 3 });
    for (const k of Object.keys(CHIP) as (keyof typeof CHIP)[]) await expect(chip(page, CHIP[k])).not.toHaveAttribute('aria-disabled', 'true');
    await clearAll(page);
    await expect(page.getByTestId('manifest-text')).toContainText('Nothing rigged · 0 of 12 points');

    // Four hazards and a guard: 1 + 2 + 2 + 2 + 3 = 10 of 12.
    await place(page, 'spike', 0, 0);
    await place(page, 'grate', 1, 1);
    await place(page, 'axe', 2, 2);
    await place(page, 'vent', 3, 3);
    await expect(cell(page, 3, 3)).toHaveAttribute('aria-label', 'Fork 4, lane 4: Frost vent here');
    await expect(cell(page, 3, 3)).toHaveAttribute('aria-pressed', 'true');
    // One piece per fork: a grate on F1's other lane replaces the spike, and back again.
    await place(page, 'grate', 0, 2);
    await place(page, 'spike', 0, 0);

    // A guard stands between its two lanes; on lane 4 it wraps round to lane 1.
    await place(page, 'guardFrost', 4, 3);
    await expect(cell(page, 4, 3)).toHaveAttribute('aria-label', 'Fork 5, lane 4: Frost guard here, also guards lane 1');
    await expect(cell(page, 4, 0)).toHaveAttribute('aria-label', 'Fork 5, lane 1: Frost guard from lane 4 guards here');
    await expect(page.getByTestId('wrap-notes')).toContainText('F5: the Frost guard on lane 4 also guards lane 1.');
    expect((await hook(page)).budget).toEqual({ used: 10, total: 12 });

    // The budget strip previews the pick: an Iron guard would add 3.
    await pickTool(page, 'guardIron');
    await expect(page.getByTestId('budget-pips').getByRole('img')).toHaveAccessibleName(/^Budget 10 of 12, this piece adds 3, 1 over/);

    // Over budget: refused with a short toast, nothing changes.
    const before = (await hook(page)).layout;
    await cell(page, 5, 0).click();
    await expect(page.getByTestId('toast').filter({ hasText: 'Over budget: an Iron guard costs 3, and only 2 points are free there.' })).toBeVisible();
    expect((await hook(page)).layout).toEqual(before);

    // The manifest preview (rules manifestOf) and the 32-bit register.
    await expect(page.getByTestId('manifest-text')).toHaveText(
      '5 pieces: 1 × Spike, 1 × Ember grate, 1 × Swinging axe, 1 × Frost vent, 1 × Frost guard · 10 of 12 points',
    );
    await expect(page.getByTestId('manifest-preview').getByRole('list', { name: 'Manifest preview' }).getByRole('listitem')).toHaveCount(5);
    await expect(page.getByTestId('packed-value')).toContainText(/0x[0-9a-f]{8}/);
    await expect(page.getByTestId('packed-binary')).toContainText(/[01]{2}/);
    await expect(page.getByRole('img', { name: 'kind bits 111 (Frost guard), lane bits 11 (lane 4)' })).toHaveCount(1);
    expect(await axe(page)).toEqual([]);
    await page.mouse.move(10, 10);
    await page.waitForTimeout(300);
    await page.screenshot({ path: shot('P4-burrow-editor'), fullPage: true });

    // Seal: slot 1 shows Sealed, and the sealed manifest is what was previewed.
    await expect(page.getByTestId('encrypt-seal')).toBeEnabled();
    await sealAndLand(page);
    await expect(page.getByTestId('toast').filter({ hasText: 'Layout 1 encrypted and sealed' })).toBeVisible();
    await expect(page.getByTestId('slot-0')).toContainText('Sealed');
    const sealed = await page.evaluate(() => {
      const w = JSON.parse(localStorage.getItem('squeakeasy.mock.v2')!) as { deck: { manifest: Record<string, number>; saved: boolean }[] };
      return w.deck[0];
    });
    expect(sealed?.saved).toBe(true);
    expect(sealed?.manifest).toEqual({ spike: 1, grate: 1, axe: 1, vent: 1, guardEmber: 0, guardIron: 0, guardFrost: 1 });
    await expect(page.getByRole('heading', { name: 'Burrow sealed' })).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await page.waitForTimeout(300);
    await page.screenshot({ path: shot('P4-burrow-sealed'), fullPage: true });

    // Discard and Randomize still work on v2 layouts.
    await place(page, 'spike', 5, 1);
    await expect(page.getByRole('button', { name: 'Discard changes' })).toBeVisible();
    await page.getByRole('button', { name: 'Discard changes' }).click();
    await expect.poll(async () => (await hook(page)).sealed, POLL).toBe(true);
    await page.getByRole('button', { name: 'Randomize' }).click();
    await expect.poll(async () => (await hook(page)).dirty, POLL).toBe(true);
    const r = await hook(page);
    expect(r.problem).toBeNull();
    expect(r.budget.used).toBeLessThanOrEqual(12);
    expect(problems, 'console errors/warnings').toEqual([]);
  });

  test('seal is disabled while the manifest has a problem, with the reason shown', async ({ page }) => {
    const problems = watchConsole(page);
    // Slot 1 holds a guard the Trap kinds level has not unlocked yet.
    await open(page, {
      kinds: 0,
      slot0: {
        forks: [
          { kind: 'guardEmber', lane: 1 },
          { kind: 'spike', lane: 0 },
          { kind: 'empty', lane: 0 },
          { kind: 'empty', lane: 0 },
          { kind: 'empty', lane: 0 },
          { kind: 'empty', lane: 0 },
        ],
        vault: 2,
      },
    });
    expect((await hook(page)).problem).toBe('That piece is still locked.');
    await expect(page.getByTestId('seal-problem')).toHaveText('That piece is still locked.');
    await expect(page.getByTestId('encrypt-seal')).toBeDisabled();
    await expect(page.getByTestId('encrypt-seal')).toContainText('That piece is still locked.');
    // Sweeping the guard away fixes it.
    await pickTool(page, 'empty');
    await cell(page, 0, 1).click();
    await expect.poll(async () => (await hook(page)).problem, POLL).toBeNull();
    await expect(page.getByTestId('seal-problem')).toHaveCount(0);
    await expect(page.getByTestId('encrypt-seal')).toBeEnabled();
    expect(await axe(page)).toEqual([]);
    expect(problems, 'console errors/warnings').toEqual([]);
  });
});

test.describe('/burrow piece editor on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });

  test('the rig kit rides above the stage: no overflow, 44 px tags, a guard by tap', async ({ page }) => {
    const problems = watchConsole(page);
    await open(page, { kinds: 3 });
    const sizes = () =>
      page.evaluate(() => {
        const doc = document.documentElement;
        const small = [...document.querySelectorAll('main button, main a, main input')]
          .map((el) => {
            const r = el.getBoundingClientRect();
            return { text: (el.textContent ?? el.getAttribute('aria-label') ?? '').trim(), w: r.width, h: r.height };
          })
          .filter((s) => (s.w > 0 || s.h > 0) && (s.h < 44 || s.w < 44));
        return { overflow: doc.scrollWidth - doc.clientWidth, small };
      });
    const first = await sizes();
    expect(first.overflow).toBeLessThanOrEqual(0);
    expect(first.small).toEqual([]);

    await expect(page.getByTestId('rig-kit')).toBeVisible();
    await clearAll(page);
    await chip(page, CHIP.guardEmber).tap();
    await expect.poll(async () => (await hook(page)).tool, POLL).toBe('guardEmber');
    await cell(page, 2, 1).scrollIntoViewIfNeeded();
    await cell(page, 2, 1).tap();
    await expect.poll(async () => (await hook(page)).layout?.forks[2], POLL).toEqual({ kind: 'guardEmber', lane: 1 });
    await expect(cell(page, 2, 2)).toHaveAttribute('aria-label', 'Fork 3, lane 3: Ember guard from lane 2 guards here');
    expect((await sizes()).overflow).toBeLessThanOrEqual(0);
    expect(await axe(page)).toEqual([]);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    await page.screenshot({ path: shot('P4-burrow-phone'), fullPage: true });
    expect(problems, 'console errors/warnings').toEqual([]);
  });
});
