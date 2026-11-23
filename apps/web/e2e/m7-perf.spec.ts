import { expect, test, type Page } from '@playwright/test';

/**
 * SPEC §11 performance budgets: 60 fps desktop; ≥ 45 fps on a mid-range Android, proxied by
 * Chrome with a 4× CPU throttle. Measured with requestAnimationFrame during a real raid replay.
 */

async function settings(page: Page, s: Record<string, unknown>): Promise<void> {
  await page.goto('/');
  await page.evaluate((v) => localStorage.setItem('squeakeasy.settings', JSON.stringify(v)), s);
}

async function startReplay(page: Page): Promise<void> {
  await page.goto('/raid');
  const camp = page.getByTestId('target-card').filter({ hasText: 'Bandit camp' }).first();
  await camp.getByRole('button', { name: 'Raid · 1 energy' }).click();
  // The crew step (P4): take the default crew.
  await page.getByRole('button', { name: 'Pick a route' }).click();
  await page.getByRole('button', { name: 'Random route' }).click();
  await page.getByRole('button', { name: 'Launch raid · 1 energy' }).click();
  await expect(page.getByRole('button', { name: 'Skip', exact: true })).toBeEnabled({ timeout: 60_000 });
  await page.getByTestId('raid-stage').scrollIntoViewIfNeeded();
}

/** Frames per second over `ms`, plus the worst frame. */
async function measure(page: Page, ms = 4000): Promise<{ fps: number; worst: number }> {
  return page.evaluate(
    (dur) =>
      new Promise<{ fps: number; worst: number }>((resolve) => {
        let n = 0;
        let worst = 0;
        let last = performance.now();
        const t0 = last;
        const step = (now: number) => {
          worst = Math.max(worst, now - last);
          last = now;
          n++;
          if (now - t0 < dur) requestAnimationFrame(step);
          else resolve({ fps: (n * 1000) / (now - t0), worst });
        };
        requestAnimationFrame(step);
      }),
    ms,
  );
}

/** ms for a fixed chunk of JS work (to prove the throttle is on). */
const work = (page: Page) =>
  page.evaluate(() => {
    const t0 = performance.now();
    let x = 0;
    for (let i = 0; i < 3e7; i++) x = (x + i * 7) % 1000003;
    return performance.now() - t0 + (x < 0 ? 1 : 0);
  });

async function throttle(page: Page, rate: number): Promise<void> {
  const before = await work(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  const after = await work(page);
  console.log(`CPU throttle ${rate}x: work ${before.toFixed(0)} ms → ${after.toFixed(0)} ms`);
  expect(after, 'throttle applied').toBeGreaterThan(before * (rate - 1.5));
}

test.describe('frame budget (SPEC §11)', () => {
  test.setTimeout(180_000);

  test('desktop: 60 fps during a replay, full graphics', async ({ page }) => {
    await settings(page, { graphics: 'full' });
    await startReplay(page);
    const r = await measure(page);
    console.log(`desktop full: ${r.fps.toFixed(1)} fps, worst frame ${r.worst.toFixed(0)} ms`);
    expect(r.fps).toBeGreaterThanOrEqual(55);
  });

  test.describe('phone, 4× CPU throttle (mid-range Android proxy)', () => {
    test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });

    test('≥ 45 fps with full graphics', async ({ page }) => {
      await settings(page, { graphics: 'full' });
      await startReplay(page);
      await throttle(page, 4);
      const r = await measure(page);
      console.log(`phone 4x full: ${r.fps.toFixed(1)} fps, worst frame ${r.worst.toFixed(0)} ms`);
      expect(r.fps).toBeGreaterThanOrEqual(45);
    });

    test('≥ 45 fps in low power', async ({ page }) => {
      await settings(page, { graphics: 'low' });
      await startReplay(page);
      await throttle(page, 4);
      const r = await measure(page);
      console.log(`phone 4x low power: ${r.fps.toFixed(1)} fps, worst frame ${r.worst.toFixed(0)} ms`);
      expect(r.fps).toBeGreaterThanOrEqual(45);
      // Low power caps the canvas resolution at 1 (SPEC §11).
      const res = await page.getByTestId('raid-stage').locator('canvas').evaluate((c: HTMLCanvasElement) => c.width / c.clientWidth);
      expect(res).toBeCloseTo(1, 1);
    });
  });
});

test.describe('auto low power (SPEC §7.5: avg frame > 22 ms over 2 s)', () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });

  test('a very slow device switches itself to low power', async ({ page }) => {
    test.setTimeout(180_000);
    await settings(page, { graphics: 'auto' });
    await startReplay(page);
    const canvas = page.getByTestId('raid-stage').locator('canvas');
    const ratio = () => canvas.evaluate((c: HTMLCanvasElement) => c.width / c.clientWidth);
    expect(await ratio()).toBeCloseTo(1.5, 1); // coarse pointer: 1.5
    // Busy main thread on every frame: simulates a device far below budget.
    await page.evaluate(() => {
      const burn = () => {
        const t = performance.now();
        while (performance.now() - t < 30) {
          /* spin */
        }
        requestAnimationFrame(burn);
      };
      requestAnimationFrame(burn);
    });
    await expect(page.getByTestId('toast')).toContainText(/low power/i, { timeout: 15_000 });
    await expect.poll(ratio, { timeout: 5_000 }).toBeCloseTo(1, 1);
  });
});

