import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';

/** Screenshot prefix: the milestone these shots document. */
const MILESTONE = 'M2';
const shot = (name: string) => fileURLToPath(new URL(`../../../docs/shots/${name}.png`, import.meta.url));
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
/** GALLERY_SECTION=traps limits screenshots to sections whose name contains it. */
const only = process.env.GALLERY_SECTION?.toLowerCase();

test('gallery bakes every part, renders every entry, and passes the silhouette check', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));

  await page.goto('/dev/gallery');
  await page.waitForFunction(() => window.__squeakeasyGallery?.ready === true, null, { timeout: 60_000 });
  const state = await page.evaluate(() => window.__squeakeasyGallery!);
  // Boil off for stable screenshots.
  await page.getByLabel('Boil').uncheck();
  await page.waitForTimeout(300);
  expect(problems, 'console errors/warnings').toEqual([]);
  expect(state.errors, 'gallery entries that threw').toEqual([]);

  const sections = page.locator('section.gallery-section');
  const names = await sections.evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.section ?? ''));
  for (const name of names) {
    if (only && !name.toLowerCase().includes(only)) continue;
    const section = page.locator(`section[data-section="${name}"]`);
    await section.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, -60)); // clear the sticky toolbar
    await page.waitForTimeout(250);
    await section.screenshot({ path: shot(`${MILESTONE}-gallery-${slug(name)}`) });
  }

  if (!only) {
    await page.getByLabel('Silhouette').check();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(250);
    await page.screenshot({ path: shot(`${MILESTONE}-gallery-silhouette-mode`) });
  }

  if (state.silhouette && state.silhouette.pairs.length > 0) {
    console.log('silhouette closest pair:', JSON.stringify(state.silhouette.min));
    expect(state.silhouette.pass, JSON.stringify(state.silhouette.min)).toBe(true);
  }
});

test('every gallery action runs cleanly, with and without reduced motion', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));

  await page.goto('/dev/gallery');
  await page.waitForFunction(() => window.__squeakeasyGallery?.ready === true, null, { timeout: 60_000 });
  const buttons = page.locator('.gallery-actions button');
  const count = await buttons.count();
  expect(count).toBeGreaterThan(20);

  for (const reduced of [false, true]) {
    await page.getByLabel('Reduced motion').setChecked(reduced);
    for (let i = 0; i < count; i++) await buttons.nth(i).click();
    // Click everything again mid-animation to exercise interruption.
    for (let i = 0; i < count; i++) await buttons.nth(i).click();
    await page.waitForTimeout(2500);
  }
  expect(problems).toEqual([]);
});

/** SPEC §11: 60 fps on desktop. Headless Chromium is a proxy, so the bar has a little slack. */
const MIN_FPS = 55;

test('squad stress (16 walking mice) holds the desktop frame budget', async ({ page }) => {
  await page.goto('/dev/gallery');
  await page.waitForFunction(() => window.__squeakeasyGallery?.ready === true, null, { timeout: 60_000 });
  const card = page.locator('figure.gallery-card', { has: page.locator('figcaption', { hasText: 'stress' }) });
  test.skip((await card.count()) === 0, 'no stress entry yet');

  await card.first().scrollIntoViewIfNeeded();
  await page.getByLabel('Boil').check(); // worst case: boil on too
  await page.waitForTimeout(3000); // fill the 120-frame window
  const fps = await page.evaluate(() => window.__squeakeasyGallery!.fps());
  console.log(`stress fps: ${fps.toFixed(1)}`);
  expect(fps).toBeGreaterThanOrEqual(MIN_FPS);
});
