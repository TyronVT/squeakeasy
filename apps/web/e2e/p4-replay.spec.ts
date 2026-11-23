import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { isConsoleProblem } from './console';

/**
 * P4 replay v2 (PIVOT §3.3): the three new beats (counter, weak hit, guard fight) play on /dev/replay
 * from both sides, at full motion and reduced, with no console errors. Runs on `next dev` via
 * playwright.gallery.config.ts.
 */
const shot = (name: string) => fileURLToPath(new URL(`../../../docs/shots/${name}.png`, import.meta.url));

interface Built {
  traps: number;
  hazards: number;
  guards: number;
  bursts: number;
  gears: number;
}

interface Case {
  id: string;
  /** Fork column of the beat under test. */
  col: number;
  /** A line the narration log shows for it. */
  line: string;
  built: Built;
}

const CASES: Case[] = [
  { id: 'counter', col: 1, line: 'Fork 2, lane 2: countered! Iron beats ember.', built: { traps: 0, hazards: 3, guards: 0, bursts: 3, gears: 3 } },
  { id: 'weak-hit', col: 2, line: 'weak hit! Iron beats ember, double damage.', built: { traps: 0, hazards: 1, guards: 0, bursts: 1, gears: 3 } },
  { id: 'guard-fight', col: 4, line: 'an ember guard pounced!', built: { traps: 0, hazards: 0, guards: 1, bursts: 0, gears: 3 } },
  // A plain lead cannot tell the guard's element: a shadowed guard (and a generic trap at F1).
  { id: 'vault-found', col: 4, line: 'Fork 5, lane 2: a guard pounced!', built: { traps: 1, hazards: 0, guards: 1, bursts: 0, gears: 3 } },
  // The defender sees their own layout: five hazards and the ember guard, and the attacker's crew.
  { id: 'defender-counter', col: 1, line: 'their Iron lead countered your ember grate.', built: { traps: 0, hazards: 5, guards: 1, bursts: 3, gears: 3 } },
  { id: 'defender-weak-hit', col: 2, line: "found their Ember lead's weak side", built: { traps: 0, hazards: 5, guards: 1, bursts: 1, gears: 3 } },
  { id: 'defender-guard-fight', col: 4, line: 'your ember guard caught them.', built: { traps: 0, hazards: 5, guards: 1, bursts: 0, gears: 3 } },
];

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

/**
 * Seek to the start of fork `col` and play its beats through to just after the resolve, stepping the
 * paused timeline forward in 0.1 s steps with a rendered frame between each: every tween and call of
 * the beat runs in order, at any runner speed (GSAP's lag smoothing slows real-time play on slow CI).
 */
async function playFork(page: Page, col: number): Promise<void> {
  const end = await page.evaluate(async (c) => {
    const ctl = window.__squeakeasyReplay!.controller!;
    const resolve = ctl.plan.beats.find((b) => b.kind === 'resolve' && b.col === c)!;
    ctl.seek(ctl.plan.labels[`col${c}`]!);
    ctl.pause();
    const until = resolve.start + resolve.duration + 0.8;
    for (let t = ctl.time; t <= until; t += 0.1) {
      ctl.timeline.time(t, false);
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    }
    return until;
  }, col);
  expect(await page.evaluate(() => window.__squeakeasyReplay!.controller!.time)).toBeGreaterThan(end - 0.2);
}

test.describe('replay v2 beats (/dev/replay)', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  for (const c of CASES) {
    test(`${c.id}: the beat plays, at full and reduced motion, with no console errors`, async ({ page }) => {
      test.setTimeout(180_000);
      const problems = watchConsole(page);
      await open(page);
      await page.locator(`button[data-scenario="${c.id}"]`).click();
      await settle(page, c.id);
      expect(await page.evaluate(() => window.__squeakeasyReplay!.error)).toBeNull();
      expect(await page.evaluate(() => window.__squeakeasyReplay!.built())).toEqual(c.built);

      await playFork(page, c.col);
      await expect(page.getByTestId('replay-log')).toContainText(c.line);
      // A still of the beat itself, held mid-resolve.
      await page.evaluate((col) => {
        const ctl = window.__squeakeasyReplay!.controller!;
        const resolve = ctl.plan.beats.find((b) => b.kind === 'resolve' && b.col === col)!;
        ctl.seek(resolve.start + 0.55);
        ctl.pause();
      }, c.col);
      await page.waitForTimeout(250);
      await page.getByTestId('replay-stage').screenshot({ path: shot(`P4-replay-${c.id}`) });

      // Skip to the end: the result card names what happened.
      await page.evaluate(() => {
        const ctl = window.__squeakeasyReplay!.controller!;
        ctl.seek(ctl.duration);
      });
      await expect(page.getByTestId('result-card')).toBeVisible();
      await expect(page.getByTestId('result-matchups')).toBeVisible();

      // Reduced motion recompiles; the same beat plays again from a fresh stage.
      await page.getByLabel('Reduced motion').setChecked(true);
      await page.waitForTimeout(300);
      await settle(page, c.id);
      expect(await page.evaluate(() => window.__squeakeasyReplay!.built())).toEqual(c.built);
      await playFork(page, c.col);

      // Seeking back over the beat and replaying it is safe (rewind guards).
      await page.evaluate(() => window.__squeakeasyReplay!.controller!.restart());
      await page.waitForTimeout(500);
      expect(problems, 'console errors/warnings').toEqual([]);
    });
  }
});
