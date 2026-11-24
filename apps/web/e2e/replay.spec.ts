import { expect, test, type Page } from '@playwright/test';
import { isConsoleProblem } from './console';
import { fileURLToPath } from 'node:url';

/** Runs on `next dev` (/dev/replay is dev only) via playwright.gallery.config.ts. */
const MILESTONE = 'M4';
const shot = (name: string) => fileURLToPath(new URL(`../../../docs/shots/${name}.png`, import.meta.url));

/** Mirrors `SCENARIOS` in src/replay/scenarios.ts (checked against the page below). */
const IDS = [
  'full-run',
  'down-f2',
  'vault-found',
  'empty-chamber',
  'defender',
  // P4 replay v2 (PIVOT §3.3): the new beats, from both sides.
  'counter',
  'defender-counter',
  'weak-hit',
  'defender-weak-hit',
  'guard-fight',
  'defender-guard-fight',
] as const;

function watchConsole(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (isConsoleProblem(m)) problems.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  return problems;
}

async function open(page: Page): Promise<void> {
  const res = await page.goto('/dev/replay');
  test.skip(res?.status() === 404, '/dev/replay only exists on `next dev`');
}

/** Wait until the page has settled for `id`: a controller is playing, or it reported why not. */
async function settle(page: Page, id: string): Promise<void> {
  await page.waitForFunction(
    (want) => {
      const r = window.__squeakeasyReplay;
      return !!r && r.scenario === want && (r.ready || r.error !== null);
    },
    id,
    { timeout: 60_000 },
  );
}

const ctl = (page: Page) =>
  page.evaluate(() => {
    const r = window.__squeakeasyReplay!;
    const c = r.controller;
    return {
      ready: r.ready,
      error: r.error,
      has: c !== null,
      playing: c?.playing ?? false,
      done: c?.done ?? false,
      speed: c?.speed ?? 1,
      time: c?.time ?? 0,
      progress: c?.progress ?? 0,
      duration: c?.duration ?? 0,
    };
  });

test.describe('replay engine (/dev/replay)', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('the picker lists every mock scenario', async ({ page }) => {
    await open(page);
    await page.locator('button[data-scenario]').first().waitFor({ timeout: 60_000 });
    const ids = await page.locator('button[data-scenario]').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.scenario));
    expect(ids).toEqual([...IDS]);
  });

  for (const id of IDS) {
    test(`${id}: plays, pauses, 2x, skips, completes`, async ({ page }) => {
      test.setTimeout(120_000);
      const problems = watchConsole(page);
      await open(page);
      await page.locator(`button[data-scenario="${id}"]`).click();
      await expect(page.locator(`button[data-scenario="${id}"]`)).toHaveAttribute('aria-pressed', 'true');
      await settle(page, id);

      let s = await ctl(page);
      expect(s.error, 'replay compile error').toBeNull();
      expect(s.ready).toBe(true);
      expect(s.has, 'controller exists').toBe(true);

      const playPause = (name: 'Play' | 'Pause') => page.getByRole('button', { name, exact: true });
      const twoX = page.getByRole('button', { name: '2x speed' });
      const skip = page.getByRole('button', { name: 'Skip', exact: true });
      const progressbar = page.getByRole('progressbar', { name: 'Replay progress' });
      await expect(progressbar).toBeVisible();

      // A real compiled replay: at least a couple of forks long.
      expect(s.duration).toBeGreaterThan(8);

      // Playing on load.
      await expect.poll(async () => (await ctl(page)).playing, { timeout: 10_000 }).toBe(true);

      // Pause holds the timeline still; Play resumes it.
      await playPause('Pause').click();
      s = await ctl(page);
      expect(s.playing).toBe(false);
      await page.waitForTimeout(400);
      expect((await ctl(page)).time).toBeCloseTo(s.time, 3);
      await playPause('Play').click();
      expect((await ctl(page)).playing).toBe(true);

      // Space toggles pause while the stage has focus (SPEC §11).
      const stage = page.getByTestId('replay-stage');
      await stage.focus();
      await page.keyboard.press('Space');
      expect((await ctl(page)).playing).toBe(false);
      await page.keyboard.press('Space');
      expect((await ctl(page)).playing).toBe(true);

      // The timeline advances.
      await expect.poll(async () => (await ctl(page)).time, { timeout: 15_000 }).toBeGreaterThan(1.5);
      expect((await ctl(page)).progress).toBeGreaterThan(0);
      await expect(progressbar).not.toHaveAttribute('aria-valuenow', '0');
      await page.screenshot({ path: shot(`${MILESTONE}-replay-${id}`) });

      // 2x. Paused first, so a slow runner cannot reach the end of a short replay before Skip.
      await playPause('Pause').click();
      await twoX.click();
      expect((await ctl(page)).speed).toBe(2);
      await expect(twoX).toHaveAttribute('aria-pressed', 'true');

      // Skip jumps ahead (gate if reached, else outro) and plays on, then the replay completes.
      const before = (await ctl(page)).time;
      await skip.click();
      expect((await ctl(page)).time).toBeGreaterThan(before + 1);
      expect((await ctl(page)).playing || (await ctl(page)).done).toBe(true);
      await expect.poll(async () => (await ctl(page)).done, { timeout: 30_000 }).toBe(true);
      await expect(page.getByTestId('result-card')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Restart', exact: true })).toBeVisible();
      await expect(skip).toBeDisabled();
      await page.waitForTimeout(300);
      await page.screenshot({ path: shot(`${MILESTONE}-replay-${id}-end`), fullPage: true });

      // Restart plays from the top and hides the result card.
      await page.getByRole('button', { name: 'Restart', exact: true }).click();
      await expect.poll(async () => (await ctl(page)).playing).toBe(true);
      await expect(page.getByTestId('result-card')).toBeHidden();

      expect(problems, 'console errors/warnings').toEqual([]);
    });
  }

  test('reduced motion recompiles without errors', async ({ page }) => {
    const problems = watchConsole(page);
    await open(page);
    await settle(page, IDS[0]);
    await page.evaluate(() => {
      (window as unknown as { __firstCtl: unknown }).__firstCtl = window.__squeakeasyReplay!.controller;
    });
    await page.getByLabel('Reduced motion').setChecked(true);
    await page.waitForTimeout(500);
    await settle(page, IDS[0]);
    const s = await ctl(page);
    expect(s.error).toBeNull();
    {
      expect(s.has).toBe(true);
      const replaced = await page.evaluate(
        () => window.__squeakeasyReplay!.controller !== (window as unknown as { __firstCtl: unknown }).__firstCtl,
      );
      expect(replaced, 'a new controller was compiled').toBe(true);
    }
    expect(problems, 'console errors/warnings').toEqual([]);
  });
});

test.describe('phone layout', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  test('controls fit at 375 px and every control is ≥ 44 px', async ({ page }) => {
    const problems = watchConsole(page);
    await open(page);
    await settle(page, IDS[0]);
    await page.waitForTimeout(1500);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, 'horizontal overflow (px)').toBeLessThanOrEqual(0);

    const controls = page.getByRole('group', { name: 'Replay controls' });
    if ((await controls.count()) > 0) {
      const sizes = await controls.locator('button').evaluateAll((els) =>
        els.map((e) => {
          const r = e.getBoundingClientRect();
          return { name: e.textContent?.trim(), w: r.width, h: r.height, right: r.right };
        }),
      );
      for (const b of sizes) {
        expect(b.w, `${b.name} width`).toBeGreaterThanOrEqual(44);
        expect(b.h, `${b.name} height`).toBeGreaterThanOrEqual(44);
        expect(b.right, `${b.name} inside the viewport`).toBeLessThanOrEqual(375);
      }
    }
    for (const b of await page.locator('button[data-scenario]').all()) {
      const box = await b.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
    await page.screenshot({ path: shot(`${MILESTONE}-replay-phone`), fullPage: true });
    expect(problems, 'console errors/warnings').toEqual([]);
  });
});

test.describe('resize', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('resizing mid-replay rebuilds at the new size and resumes at the same moment', async ({ page }) => {
    const problems = watchConsole(page);
    await open(page);
    await settle(page, IDS[0]);
    await page.waitForTimeout(3000);
    const before = await page.evaluate(() => ({
      builds: window.__squeakeasyReplay!.builds,
      time: window.__squeakeasyReplay!.controller!.time,
    }));
    await page.setViewportSize({ width: 900, height: 700 });
    await expect
      .poll(() => page.evaluate(() => window.__squeakeasyReplay?.builds ?? 0), { timeout: 10_000 })
      .toBeGreaterThan(before.builds);
    await settle(page, IDS[0]);
    const after = await page.evaluate(() => {
      const c = window.__squeakeasyReplay!.controller!;
      return { time: c.time, playing: c.playing };
    });
    // Resumed near where it was (the rebuild waits ~150 ms for the drag to end), still playing.
    expect(after.time).toBeGreaterThanOrEqual(before.time);
    expect(after.time).toBeLessThan(before.time + 3);
    expect(after.playing).toBe(true);
    expect(problems, 'console errors/warnings').toEqual([]);
  });
});

test.describe('sound (SPEC §10)', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('silent before the first gesture, plays after it, mute persists', async ({ page }) => {
    const problems = watchConsole(page);
    await open(page);
    await settle(page, IDS[0]);
    await page.waitForTimeout(2500);
    const played = () => page.evaluate(() => window.__squeakeasySfx?.played ?? -1);
    expect(await played(), 'no sound before a gesture').toBe(0);

    // A click is a gesture: the replay restarts with sound.
    await page.locator('button[data-scenario="down-f2"]').click();
    await settle(page, 'down-f2');
    await expect.poll(played, { timeout: 15_000 }).toBeGreaterThan(0);
    const names = await page.evaluate(() => window.__squeakeasySfx!.history);
    expect(names).toContain('step');

    // Mute: nothing more plays, and the setting survives a reload.
    await page.getByRole('button', { name: 'Sound on' }).click();
    const before = await played();
    await page.waitForTimeout(2000);
    expect(await played()).toBe(before);
    await page.reload();
    await settle(page, IDS[0]);
    await expect(page.getByRole('button', { name: 'Sound off' })).toHaveAttribute('aria-pressed', 'true');
    expect(problems, 'console errors/warnings').toEqual([]);
  });
});

test.describe('portrait follow camera (M6, SPEC §8.2)', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  test('full-size cells; the camera digs down after the crew and stays inside the world', async ({ page }) => {
    const problems = watchConsole(page);
    await open(page);
    await settle(page, IDS[0]);
    const cam = () => page.evaluate(() => window.__squeakeasyReplay!.camera());
    await expect.poll(async () => (await cam())?.following).toBe(true);
    const start = (await cam())!;
    expect(start.scale).toBe(1);
    expect(start.worldHeight).toBeGreaterThan(start.viewportHeight);

    // Jump to the gate (the bottom of the world) and let the camera catch up.
    await page.evaluate(() => {
      const c = window.__squeakeasyReplay!.controller!;
      c.seek(c.plan.labels.gate!);
      c.play();
    });
    await page.waitForTimeout(1200);
    const deep = (await cam())!;
    expect(deep.scale).toBe(1);
    expect(deep.y, 'scrolled down toward the gate').toBeLessThan(start.y - 200);
    expect(deep.y, 'never past the bottom of the world').toBeGreaterThanOrEqual(deep.viewportHeight - deep.worldHeight - 1);
    await page.locator('[data-testid=replay-stage]').screenshot({ path: shot(`M6-replay-follow-gate`) });

    // Restart: back up to the surface.
    await page.getByRole('button', { name: 'Restart', exact: true }).click().catch(() => page.evaluate(() => window.__squeakeasyReplay!.controller!.restart()));
    await page.waitForTimeout(1200);
    expect((await cam())!.y).toBeGreaterThan(deep.y + 200);
    expect(problems, 'console errors/warnings').toEqual([]);
  });
});
