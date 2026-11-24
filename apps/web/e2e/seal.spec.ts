import { expect, test, type Page } from '@playwright/test';
import { isConsoleProblem } from './console';
import { fileURLToPath } from 'node:url';

/** Runs on `next dev` (/dev/seal is dev only) via playwright.gallery.config.ts. */
const MILESTONE = 'M4';
const shot = (name: string) => fileURLToPath(new URL(`../../../docs/shots/${name}.png`, import.meta.url));

function watchConsole(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (isConsoleProblem(m)) problems.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  return problems;
}

async function open(page: Page, query = ''): Promise<void> {
  const res = await page.goto(`/dev/seal${query}`);
  test.skip(res?.status() === 404, '/dev/seal only exists on `next dev`');
  await page.waitForFunction(() => window.__squeakeasySeal?.ready === true, null, { timeout: 60_000 });
}

const hook = (page: Page) => page.evaluate(() => ({ ...window.__squeakeasySeal! }));

async function sealAndLand(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Encrypt & seal' }).click();
  await page.waitForFunction(() => window.__squeakeasySeal?.sealed === true && window.__squeakeasySeal.chipLanded, null, {
    timeout: 15_000,
  });
}

/** The chip sits inside the packed-bits panel. */
async function expectChipInPanel(page: Page): Promise<void> {
  const chip = await page.getByTestId('handle-chip').boundingBox();
  const panel = await page.getByTestId('packed-panel').boundingBox();
  expect(chip).not.toBeNull();
  expect(panel).not.toBeNull();
  expect(chip!.x).toBeGreaterThanOrEqual(panel!.x);
  expect(chip!.y).toBeGreaterThanOrEqual(panel!.y);
  expect(chip!.x + chip!.width).toBeLessThanOrEqual(panel!.x + panel!.width);
  expect(chip!.y + chip!.height).toBeLessThanOrEqual(panel!.y + panel!.height);
  await expect(page.getByTestId('handle-chip')).toHaveText(/^0x[0-9a-f]{4}…[0-9a-f]{2}$/);
}

test.describe('Encrypt & seal (/dev/seal)', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('seals, lands the handle chip in the panel, and edits again', async ({ page }) => {
    const problems = watchConsole(page);
    await open(page);
    await expect(page).toHaveTitle('Squeakeasy · Seal');
    await expect(page.getByRole('heading', { name: 'Seal', level: 1 })).toBeVisible();
    const before = await hook(page);
    expect(before).toMatchObject({ ready: true, sealed: false, observer: false, chipLanded: false });
    expect(before.packed).toBeGreaterThanOrEqual(0);
    // A v2 layout packs into all 32 bits of an euint32 (PIVOT §3.1).
    expect(before.packed).toBeLessThan(2 ** 32);
    await expect(page.getByTestId('packed-value')).toContainText(String(before.packed));
    await expect(page.getByRole('button', { name: 'Edit again' })).toBeDisabled();

    await sealAndLand(page);
    await expectChipInPanel(page);
    await expect(page.getByRole('heading', { name: 'Sealed as euint32' })).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: shot(`${MILESTONE}-seal-sealed`), fullPage: true });

    await page.getByRole('button', { name: 'Edit again' }).click();
    await expect.poll(async () => (await hook(page)).sealed).toBe(false);
    expect((await hook(page)).chipLanded).toBe(false);
    await expect(page.getByTestId('handle-chip')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Encrypt & seal' })).toBeEnabled();

    // Randomize changes the packed value; sealing again still works.
    const packed = (await hook(page)).packed;
    for (let i = 0; i < 5 && (await hook(page)).packed === packed; i++) {
      await page.getByRole('button', { name: 'Randomize' }).click();
    }
    await sealAndLand(page);
    await expectChipInPanel(page);
    expect(problems, 'console errors/warnings').toEqual([]);
  });

  test('mid-seal frame (slowed down for a stable shot)', async ({ page }) => {
    const problems = watchConsole(page);
    await open(page, '?speed=0.25');
    await page.waitForTimeout(300);
    await page.getByRole('button', { name: 'Encrypt & seal' }).click();
    // ~0.8 s into the seal: the fog front is halfway across the burrow.
    await page.waitForTimeout(3200);
    await page.getByTestId('seal-stage').screenshot({ path: shot(`${MILESTONE}-seal-mid`) });
    await page.waitForFunction(() => window.__squeakeasySeal?.chipLanded === true, null, { timeout: 20_000 });
    expect(problems, 'console errors/warnings').toEqual([]);
  });

  test('chain observer view seals every cell and hides the bits', async ({ page }) => {
    const problems = watchConsole(page);
    await open(page);
    await page.locator('main').getByLabel('Chain observer view').check();
    await expect.poll(async () => (await hook(page)).observer).toBe(true);
    await expect(page.getByRole('heading', { name: 'What the chain sees' })).toBeVisible();
    await expect(page.getByTestId('packed-value')).not.toContainText(String((await hook(page)).packed));
    // Sealing in observer view still produces the handle.
    await sealAndLand(page);
    await expectChipInPanel(page);
    await page.waitForTimeout(300);
    await page.screenshot({ path: shot(`${MILESTONE}-seal-observer`), fullPage: true });
    await page.locator('main').getByLabel('Chain observer view').uncheck();
    await expect.poll(async () => (await hook(page)).observer).toBe(false);
    await expect(page.getByRole('heading', { name: 'Sealed as euint32' })).toBeVisible();

    // Turning the observer view on mid-seal cuts the seal to its end.
    await page.getByRole('button', { name: 'Edit again' }).click();
    await page.getByRole('button', { name: 'Encrypt & seal' }).click();
    await page.locator('main').getByLabel('Chain observer view').check();
    await page.waitForFunction(() => window.__squeakeasySeal?.sealed === true && window.__squeakeasySeal.chipLanded, null, {
      timeout: 15_000,
    });
    expect(problems, 'console errors/warnings').toEqual([]);
  });

  test('reduced motion seal', async ({ page }) => {
    const problems = watchConsole(page);
    await open(page);
    await page.locator('main').getByLabel('Reduced motion').check();
    await sealAndLand(page);
    await expectChipInPanel(page);
    await page.getByRole('button', { name: 'Edit again' }).click();
    await expect.poll(async () => (await hook(page)).sealed).toBe(false);
    expect(problems, 'console errors/warnings').toEqual([]);
  });
});

test.describe('Encrypt & seal on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });

  test('no horizontal overflow, controls ≥ 44 px', async ({ page }) => {
    const problems = watchConsole(page);
    await open(page);
    const sizes = async () =>
      page.evaluate(() => {
        const doc = document.documentElement;
        const small = [...document.querySelectorAll('main button, main label')]
          .map((el) => {
            const r = el.getBoundingClientRect();
            return { text: (el.textContent ?? '').trim(), w: r.width, h: r.height };
          })
          .filter((s) => s.h < 44 || s.w < 44);
        return { overflow: doc.scrollWidth - doc.clientWidth, small };
      });
    const open1 = await sizes();
    expect(open1.overflow).toBeLessThanOrEqual(0);
    expect(open1.small).toEqual([]);

    await sealAndLand(page);
    await expectChipInPanel(page);
    const sealed = await sizes();
    expect(sealed.overflow).toBeLessThanOrEqual(0);
    expect(sealed.small).toEqual([]);
    await page.waitForTimeout(300);
    await page.screenshot({ path: shot(`${MILESTONE}-seal-phone`), fullPage: true });
    expect(problems, 'console errors/warnings').toEqual([]);
  });
});

test.describe('fog gallery cards (/dev/gallery)', () => {
  test.use({ viewport: { width: 1280, height: 1000 } });

  test('reveal cards seek to the middle, the end and back to sealed', async ({ page }) => {
    const problems = watchConsole(page);
    await page.goto('/dev/gallery');
    await page.waitForFunction(() => window.__squeakeasyGallery?.ready === true, null, { timeout: 60_000 });
    await page.getByLabel('Boil').uncheck();
    const section = page.locator('section[data-section="Fog"]');
    await section.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, -60)); // clear the sticky toolbar
    await page.waitForTimeout(300);
    await section.screenshot({ path: shot(`${MILESTONE}-fog-reveal-sealed`) });

    const card = (label: string) => page.locator('figure.gallery-card', { has: page.locator('figcaption', { hasText: label }) });
    const reveals = ['Reveal → trap', 'Reveal → safe', 'Reveal → vault door'];
    const press = async (label: string, button: string) =>
      card(label).getByRole('button', { name: `▶ ${button}`, exact: true }).click();

    for (const r of reveals) await press(r, 'Scrub');
    await page.waitForTimeout(150);
    await section.screenshot({ path: shot(`${MILESTONE}-fog-reveal-mid`) });

    for (const r of reveals) await press(r, 'Seek end');
    await press('mini board', 'Seal');
    await page.waitForTimeout(1500);
    await section.screenshot({ path: shot(`${MILESTONE}-fog-reveal-end`) });

    // Back to the sealed look by seeking (events suppressed), then a live reveal.
    for (const r of reveals) await press(r, 'Reset');
    await page.waitForTimeout(150);
    for (const r of reveals) await press(r, 'Reveal');
    await page.waitForTimeout(800);
    expect(problems, 'console errors/warnings').toEqual([]);
  });
});
