import { test } from '@playwright/test';

test('down-f2 hang probe (tmp)', async ({ page }) => {
  test.setTimeout(120_000);
  page.on('console', (m) => console.log('CONSOLE', m.type(), m.text().slice(0, 200)));
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/dev/replay');
  await page.locator('button[data-scenario="down-f2"]').click();
  await page.waitForFunction(() => window.__squeakeasyReplay?.scenario === 'down-f2' && window.__squeakeasyReplay.ready, null, { timeout: 60_000 });
  const t0 = Date.now();
  const log = async (what: string) => {
    const s = await page.evaluate(() => { const c = window.__squeakeasyReplay!.controller!; return { t: c.time, done: c.done, playing: c.playing }; });
    console.log('STATE', what, Date.now() - t0, JSON.stringify(s));
  };
  await log('start');
  await page.evaluate(() => window.__squeakeasyReplay!.controller!.setSpeed(2));
  for (let i = 0; i < 12; i++) { await page.waitForTimeout(1000); await log('tick' + i); }
  await page.evaluate(() => window.__squeakeasyReplay!.controller!.restart());
  await log('restart');
  for (let i = 0; i < 4; i++) { await page.waitForTimeout(1000); await log('tick' + i); }
  console.log('SHOT');
  await page.screenshot({ path: '/tmp/claude-0/-home-user-squeakeasy/e7deaf61-9ada-5420-98e4-2c3bbe418745/scratchpad/probe.png', fullPage: true, timeout: 20000 });
  console.log('SHOT DONE');
});
