import { expect, test, type ConsoleMessage } from '@playwright/test';
import { isConsoleProblem } from './console';
import { fileURLToPath } from 'node:url';

const shot = (name: string) => fileURLToPath(new URL(`../../../docs/shots/${name}.png`, import.meta.url));

function collectConsole(page: import('@playwright/test').Page): string[] {
  const problems: string[] = [];
  page.on('console', (m: ConsoleMessage) => {
    if (isConsoleProblem(m)) problems.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  return problems;
}

test('home renders wordmark and tagline', async ({ page }) => {
  const problems = collectConsole(page);
  await page.goto('/');
  await expect(page).toHaveTitle('Squeakeasy');
  await expect(page.getByRole('heading', { name: 'Squeakeasy' })).toBeVisible();
  await expect(page.getByText('Raid burrows nobody can see into, not even us.')).toBeVisible();
  await page.screenshot({ path: shot('M0-home') });
  expect(problems).toEqual([]);
});

test('burrow renders the soil background client-side', async ({ page }) => {
  const problems = collectConsole(page);
  const response = await page.goto('/burrow');
  // Server HTML must not contain a canvas: Pixi runs client-only.
  expect(await response?.text()).not.toContain('<canvas');
  await expect(page).toHaveTitle('Squeakeasy · My burrow');

  const canvas = page.getByTestId('pixi-stage').locator('canvas');
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  expect(box?.width).toBeGreaterThan(600);
  // Check the app's console before the test itself reads pixels back (readbacks log GPU-stall warnings).
  await page.waitForTimeout(500);
  expect([...problems]).toEqual([]);

  // Sample pixels from a screenshot (the WebGL back buffer is cleared after present):
  // sky near the top, dark bedrock near the bottom. The HUD layers a vignette and panels over the
  // stage (docs/ui-revision.md), so hide everything but the canvas for the sample.
  const onlyCanvas =
    'body * { visibility: hidden !important; } *::before, *::after { display: none !important; } ' +
    '[data-testid="pixi-stage"], [data-testid="pixi-stage"] * { visibility: visible !important; }';
  const png = (await canvas.screenshot({ style: onlyCanvas })).toString('base64');
  const [top, bottom] = await page.evaluate(async (b64: string) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0);
    const px = (y: number) => Array.from(ctx.getImageData(Math.floor(img.width / 2), y, 1, 1).data);
    return [px(4), px(img.height - 4)];
  }, png);
  expect(top).toEqual([0xf6, 0xe7, 0xc8, 255]);
  expect(bottom).toEqual([0x3f, 0x28, 0x20, 255]);

  await page.screenshot({ path: shot('M0-burrow') });
});
