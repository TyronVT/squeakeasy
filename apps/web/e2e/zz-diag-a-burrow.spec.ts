import { test } from '@playwright/test';
test('diag seal', async ({ page }) => {
  test.setTimeout(180_000);
  page.on('console', (m) => console.log('CONSOLE', m.type(), m.text().slice(0, 300)));
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message, e.stack?.slice(0, 600)));
  await page.addInitScript(() => {
    if (sessionStorage.getItem('d')) return;
    sessionStorage.setItem('d', '1');
    localStorage.clear();
    localStorage.setItem('squeakeasy.onboarded', '1');
  });
  await page.goto('/burrow');
  await page.waitForFunction(() => window.__squeakeasyBurrow?.ready === true, null, { timeout: 90_000 });
  await page.getByTestId('encrypt-seal').click();
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(1000);
    console.log(i, JSON.stringify(await page.evaluate(() => { const h = window.__squeakeasyBurrow!; return { s: h.sealed, c: h.chipLanded, g: h.sealing, d: h.dirty, ready: h.ready }; })));
  }
});
