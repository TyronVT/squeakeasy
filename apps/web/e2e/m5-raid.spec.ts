import { expect, test, type Page } from '@playwright/test';
import { isConsoleProblem } from './console';
import { fileURLToPath } from 'node:url';

/**
 * /raid end to end on the mock client (SPEC §6, §13 M5). Each test gets a fresh browser context,
 * so it starts from a fresh mock world (localStorage is empty).
 * The mock runs at 'sepolia' latency (12 s a stage, as in Settings), so a slow browser can't race past a
 * stage before the stepper shows it (owner's call, P7 open question 19). A raid takes about 48 s.
 * Run: `PW_DEV=1 npx playwright test e2e/m5-raid.spec.ts` (or against a production build).
 */
const shot = (name: string) => fileURLToPath(new URL(`../../../docs/shots/${name}.png`, import.meta.url));
const STORAGE_KEY = 'squeakeasy.mock.v2';
/** Mock stage delay at 'sepolia' latency is 12 s (STAGE_DELAY_MS): four stages, plus room for a slow machine. */
const RAID_MS = 90_000;

// Settings → latency 'sepolia' on every page load (the settings JSON is merged, not replaced).
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const k = 'squeakeasy.settings';
    let v: Record<string, unknown> = {};
    try {
      v = (JSON.parse(localStorage.getItem(k) ?? '{}') as Record<string, unknown> | null) ?? {};
    } catch {
      v = {};
    }
    localStorage.setItem(k, JSON.stringify({ ...v, latency: 'sepolia' }));
  });
});
/** MockGameClient's fault switch: `raid` makes the next raid() revert after `submitted`. */
const FAULT_KEY = 'squeakeasy.mock.fault';

interface MockTargetLite {
  id: string;
  kind: 'rival' | 'camp';
  store: number;
  vault: number;
  shieldUntil: number;
}
interface MockWorldLite {
  energy: number;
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
  await expect(page).toHaveTitle('Squeakeasy · Raid');
  await expect(page.getByRole('heading', { name: 'Pick a target' })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('target-card').first()).toBeVisible();
}

const world = (page: Page) =>
  page.evaluate((k) => JSON.parse(window.localStorage.getItem(k) ?? 'null') as MockWorldLite | null, STORAGE_KEY);

/** Edit the persisted mock world and reload (the mock reads it on page load). */
async function patchWorld(page: Page, patch: (w: MockWorldLite) => void): Promise<void> {
  const w = await world(page);
  expect(w, 'mock world persisted').not.toBeNull();
  patch(w!);
  await page.evaluate(([k, v]) => window.localStorage.setItem(k, v), [STORAGE_KEY, JSON.stringify(w)] as const);
  await openList(page);
}

const card = (page: Page, id: string) => page.locator(`[data-testid="target-card"][data-target="${id}"]`);
const cell = (page: Page, col: number, lane: number) => page.locator(`[data-testid="raid-stage"] button[data-col="${col}"][data-lane="${lane}"]`);

/** The crew step (P4): take the crew as offered (plain by default) and go on to the route. */
async function acceptCrew(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { name: 'Pick your crew' })).toBeVisible();
  await page.getByRole('button', { name: 'Pick a route' }).click();
  // The board is up once the CellGrid overlay exists (28 cells).
  await expect(page.locator('[data-testid="raid-stage"] button[data-col]')).toHaveCount(28, { timeout: 60_000 });
}

/** Open a target: list → crew step (default crew accepted) → route board. */
async function startRaid(page: Page, id: string): Promise<void> {
  await card(page, id).getByRole('button', { name: 'Raid · 1 energy' }).click();
  await expect(page.getByRole('heading', { name: /^Raiding / })).toBeVisible();
  await acceptCrew(page);
}

/** Record every stepper stage the page shows (polled each frame, from before launch). */
async function recordStages(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __stagesSeen: string[] };
    w.__stagesSeen = [];
    const tick = () => {
      const s = document.querySelector<HTMLElement>('[data-testid="raid-stepper"] [aria-current="step"]')?.dataset.stage;
      if (s && w.__stagesSeen[w.__stagesSeen.length - 1] !== s) w.__stagesSeen.push(s);
      if (!document.querySelector('[data-testid="result-card"]')) requestAnimationFrame(tick);
    };
    tick();
  });
}

/**
 * Skip through the replay until the result card shows. Enter on the focused Skip button: a keyboard
 * press needs no stable frame, so a slow software-rendered replay never swallows it.
 */
async function skipToResult(page: Page): Promise<void> {
  const result = page.getByTestId('result-card');
  const skip = page.getByRole('button', { name: 'Skip', exact: true });
  await expect
    .poll(
      async () => {
        if (await result.isVisible()) return true;
        if (await skip.isEnabled().catch(() => false)) await skip.press('Enter', { timeout: 3_000 }).catch(() => undefined);
        return result.isVisible();
      },
      { timeout: 90_000, intervals: [2_000] },
    )
    .toBe(true);
}

async function pickRandomAndLaunch(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Random route' }).click();
  await page.getByRole('button', { name: 'Launch raid · 1 energy' }).click();
  await expect(page.getByRole('button', { name: 'Skip', exact: true })).toBeVisible({ timeout: RAID_MS });
}

async function noOverflow(page: Page): Promise<void> {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(over, 'horizontal overflow (px)').toBeLessThanOrEqual(0);
}

test.describe('/raid', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('target list: cards, sealed gold, band and energy', async ({ page }) => {
    const problems = watchConsole(page);
    await openList(page);
    await expect(page.getByText(/Matchmaking band \d+–\d+ trophies · 5 energy left · camps refresh daily/)).toBeVisible();

    const cards = page.getByTestId('target-card');
    expect(await cards.count()).toBe(6);
    await expect(card(page, 'p1')).toContainText('Rival');
    await expect(card(page, 'p1')).toContainText(/\d+ trophies · 3 rotating layouts/);
    await expect(card(page, 'p1').getByTestId('target-manifest-line')).toHaveText(/^\d+ pieces?, \d+ rig points?$/);
    await expect(card(page, 'c1A')).toContainText('Bandit camp');
    await expect(card(page, 'c1A')).toContainText('Contract-run · 1 random layout');
    await expect(page.getByText(/choose on trophies and what.s rigged, not on wealth/)).toBeVisible();

    // Gold only ever appears as a sealed handle; no target balance is printed anywhere.
    const w = await world(page);
    for (const t of w!.targets) {
      const c = card(page, t.id);
      await expect(c.getByTestId('target-gold')).toHaveText(/^0x[0-9a-f]{4}…[0-9a-f]{2}$/);
      const text = (await c.innerText()).replace(await c.getByTestId('target-gold').innerText(), '');
      for (const n of [t.store, t.vault, t.store + t.vault]) {
        expect(text, `${t.id} shows a balance`).not.toMatch(new RegExp(`\\b${n}\\b|\\b${n.toLocaleString('en-US')}\\b`));
      }
      await expect(c.getByRole('button')).toHaveText('Raid · 1 energy');
    }
    await page.screenshot({ path: shot('M5-raid-targets'), fullPage: true });
    expect(problems).toEqual([]);
  });

  test('raid a rival: keyboard + click route, stepper, replay, skip, result', async ({ page }) => {
    test.setTimeout(300_000);
    const problems = watchConsole(page);
    await openList(page);
    await startRaid(page, 'p1');
    await expect(page.getByText(/traps hit for \d+, guards for \d+, double when they beat the lead mouse · your crew has \d+ HP/)).toBeVisible();
    await expect(page.getByTestId('route-crew')).toContainText('Plain, Plain and Plain');
    await expect(page.getByText('No intel yet.')).toHaveCount(0);
    await expect(page.getByText(/None on this target/)).toBeVisible();

    const launch = page.getByRole('button', { name: 'Launch raid · 1 energy' });
    await expect(launch).toBeDisabled();

    // Keyboard: Enter on F1 lane 1, arrow to F2 lane 2, Space.
    await cell(page, 0, 0).focus();
    await page.keyboard.press('Enter');
    await expect(cell(page, 0, 0)).toHaveAttribute('aria-pressed', 'true');
    await expect(cell(page, 0, 0)).toHaveAttribute('aria-label', 'Fork 1, lane 1: your pick');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowDown');
    await expect(cell(page, 1, 1)).toBeFocused();
    await page.keyboard.press('Space');
    await expect(cell(page, 1, 1)).toHaveAttribute('aria-pressed', 'true');
    // Re-picking a column moves the pick.
    await cell(page, 1, 2).click();
    await expect(cell(page, 1, 1)).toHaveAttribute('aria-pressed', 'false');
    await expect(cell(page, 1, 2)).toHaveAttribute('aria-pressed', 'true');

    // Clicks for the rest.
    for (const [col, lane] of [
      [2, 3],
      [3, 0],
      [4, 1],
      [5, 2],
    ] as const) {
      await cell(page, col, lane).click();
    }
    await expect(page.getByText('6 of 7 picked')).toBeVisible();
    await expect(launch).toBeDisabled();
    await expect(page.getByText('Pick all 7 lanes first.')).toBeVisible();
    await cell(page, 6, 3).click();
    await expect(cell(page, 6, 3)).toHaveAttribute('aria-label', 'Back door, lane 4: your pick');
    await expect(launch).toBeEnabled();
    // The route handle lives behind the panel's [i]: tap it open, then close it.
    await page.getByRole('button', { name: 'Info: Your route on chain' }).click();
    await expect(page.getByTestId('route-handle')).toBeVisible();
    await expect(page.getByTestId('route-handle')).toHaveText(/^0x[0-9a-f]{4}…[0-9a-f]{2}$/);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    await page.screenshot({ path: shot('M5-raid-route') });

    // Launch: the stepper walks all four stages.
    await recordStages(page);
    await launch.click();
    const stepper = page.getByTestId('raid-stepper');
    await expect(stepper).toBeVisible();
    await expect(page.getByTestId('raid-status')).toHaveAttribute('aria-live', 'polite');
    // The FHE cost note sits behind the stepper's [i] (opened from the keyboard: the stepper draws
    // itself on, so a pointer click would wait for it to hold still).
    await stepper.getByRole('button', { name: 'Info: What the chain is doing' }).press('Enter');
    await expect(stepper.getByRole('note')).toContainText('4.5M of the 20M HCU cap');
    await page.keyboard.press('Escape');
    // `recordStages` checks every stage in order below; a slow browser may already be past the stepper here.
    if (await stepper.isVisible()) await page.screenshot({ path: shot('M5-raid-stages') });

    // Replay plays.
    const progress = page.getByRole('progressbar', { name: 'Replay progress' });
    await expect(progress).toBeVisible({ timeout: RAID_MS });
    expect(await page.evaluate(() => (window as unknown as { __stagesSeen: string[] }).__stagesSeen)).toEqual([
      'encrypting',
      'submitted',
      'computing',
      'decrypting',
    ]);
    await expect(page.getByTestId('raid-flow')).toHaveAttribute('data-view', 'replay');
    await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
    await expect.poll(async () => Number(await progress.getAttribute('aria-valuenow')), { timeout: 20_000 }).toBeGreaterThanOrEqual(15);
    await expect(page.getByTestId('replay-log').locator('li').first()).toBeVisible();
    await page.screenshot({ path: shot('M5-raid-replay') });

    // Skip to the result.
    await skipToResult(page);
    const result = page.getByTestId('result-card');
    await expect(result.getByRole('img', { name: /of 3 stars/ })).toBeVisible();
    await expect(result).toContainText(/from the pantry/);
    await expect(result).toContainText(/from the vault/);
    await expect(result).toContainText(/troph/);
    await expect(result).toContainText('Everyone can see that you raided and how many stars you got.');
    await expect(result.getByRole('link', { name: 'Spend on upgrades' })).toHaveAttribute('href', '/upgrades');
    await page.waitForTimeout(400);
    await page.screenshot({ path: shot('M5-raid-result') });

    // Back to the list: energy dropped, the rival has its shutters down and we hold intel.
    await result.getByRole('button', { name: 'Find another target' }).click();
    await expect(page.getByText(/· 4 energy left ·/)).toBeVisible();
    await expect(card(page, 'p1').getByRole('button')).toHaveText(/^Shutters down 4h$/);
    await expect(card(page, 'p1').getByRole('button')).toBeDisabled();
    await expect(card(page, 'p1').getByTestId('target-intel')).toHaveText('You have intel from a past raid.');

    // Later (shutters up again), the same rival shows intel dots on the lanes we walked.
    await patchWorld(page, (w) => {
      for (const t of w.targets) if (t.id === 'p1') t.shieldUntil = 0;
    });
    await startRaid(page, 'p1');
    await expect(page.getByText(/Dots mark only lanes you walked/)).toBeVisible();
    const labels = await page.locator('[data-testid="raid-stage"] button[data-col]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? ''));
    const intel = labels.filter((l) => l.includes('intel:'));
    expect(intel.length).toBeGreaterThan(0);
    // F1 was always reached: it was lane 1 on our route.
    expect(intel).toContainEqual(expect.stringMatching(/^Fork 1, lane 1: intel: (trapped|countered|clear) last time$/));
    // Only lanes we walked: F2 lane 3, never F2 lane 2 (the pick we moved away from).
    expect(labels.find((l) => l.startsWith('Fork 2, lane 2'))).toBe('Fork 2, lane 2');
    for (const l of intel) expect(l).toMatch(/^(Fork 1, lane 1|Fork 2, lane 3|Fork 3, lane 4|Fork 4, lane 1|Fork 5, lane 2|Fork 6, lane 3|Back door, lane 4): /);
    await page.waitForTimeout(300);
    await page.screenshot({ path: shot('M5-raid-intel') });
    expect(problems).toEqual([]);
  });

  test('raid a bandit camp (reduced motion): cleared today, energy drops', async ({ page }) => {
    test.setTimeout(240_000);
    const problems = watchConsole(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openList(page);
    await startRaid(page, 'c1A');
    await expect(page.getByText(/Contract-run bandit camp/)).toBeVisible();
    // Back goes to the crew step, Back again to the list, without spending energy.
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Pick your crew' })).toBeVisible();
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page.getByText(/· 5 energy left ·/)).toBeVisible();
    await startRaid(page, 'c1A');
    await pickRandomAndLaunch(page);
    await skipToResult(page);
    await page.getByRole('button', { name: 'Find another target' }).click();
    await expect(page.getByText(/· 4 energy left ·/)).toBeVisible();
    await expect(card(page, 'c1A').getByRole('button')).toHaveText('Cleared today');
    await expect(card(page, 'c1A').getByRole('button')).toBeDisabled();
    expect(problems).toEqual([]);
  });

  test('out of energy disables every raid button', async ({ page }) => {
    const problems = watchConsole(page);
    await openList(page);
    await patchWorld(page, (w) => {
      w.energy = 0;
    });
    await expect(page.getByText(/· 0 energy left ·/)).toBeVisible();
    const buttons = page.getByTestId('target-card').getByRole('button');
    expect(await buttons.count()).toBe(6);
    for (const b of await buttons.all()) {
      await expect(b).toHaveText('Out of energy');
      await expect(b).toBeDisabled();
    }
    expect(problems).toEqual([]);
  });

  test('a raid that fails mid-transaction: toast, back to the list, nothing spent', async ({ page }) => {
    test.setTimeout(240_000);
    const problems = watchConsole(page);
    await openList(page);
    const hud = page.getByTestId('hud');
    const hudBefore = (await hud.textContent()) ?? '';
    await startRaid(page, 'c1A');
    await page.getByRole('button', { name: 'Random route' }).click();
    // Flip the fault after the page loaded: the mock reads it live on raid().
    await page.evaluate((k) => window.localStorage.setItem(k, 'raid'), FAULT_KEY);
    await recordStages(page);
    await page.getByRole('button', { name: 'Launch raid · 1 energy' }).click();
    await expect(page.getByTestId('raid-stepper')).toBeVisible();

    const toast = page.getByTestId('toast');
    // Two stages (about 24 s at 'sepolia' latency), then the revert.
    await expect(toast).toHaveText(/The raid transaction reverted\. Nothing was spent\./, { timeout: 45_000 });
    await expect(toast).toHaveAttribute('data-tone', 'bad');
    await expect(page.getByRole('heading', { name: 'Pick a target' })).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { __stagesSeen: string[] }).__stagesSeen)).toEqual(['encrypting', 'submitted']);
    await expect(page.getByRole('progressbar', { name: 'Replay progress' })).toHaveCount(0);

    // Nothing spent, the camp is still open, the HUD is live again (its replay hold was dropped).
    await expect(page.getByText(/· 5 energy left ·/)).toBeVisible();
    await expect(card(page, 'c1A').getByRole('button')).toHaveText('Raid · 1 energy');
    await expect(hud).toHaveText(hudBefore);
    expect(await page.evaluate((k) => window.localStorage.getItem(k), FAULT_KEY)).toBeNull();

    // The fault is one-shot: the next raid goes through.
    await startRaid(page, 'c1A');
    await pickRandomAndLaunch(page);
    await skipToResult(page);
    expect(problems).toEqual([]);
  });
});

test.describe('/raid on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  test('stacks with no horizontal scroll, controls ≥ 44 px', async ({ page }) => {
    test.setTimeout(240_000);
    const problems = watchConsole(page);
    await openList(page);
    await noOverflow(page);
    await page.screenshot({ path: shot('M5-raid-phone'), fullPage: true });

    await startRaid(page, 'p2');
    await noOverflow(page);
    // Every lane button is a usable tap target.
    for (const b of await page.locator('[data-testid="raid-stage"] button[data-col]').all()) {
      const box = await b.boundingBox();
      expect(box!.width).toBeGreaterThanOrEqual(44);
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }
    await cell(page, 0, 2).tap();
    await expect(cell(page, 0, 2)).toHaveAttribute('aria-pressed', 'true');
    await page.screenshot({ path: shot('M5-raid-phone-route') });

    await pickRandomAndLaunch(page);
    await noOverflow(page);
    for (const b of await page.locator('main button:visible, main a:visible').all()) {
      const box = await b.boundingBox();
      if (!box) continue;
      const name = (await b.getAttribute('aria-label')) ?? (await b.innerText());
      expect(box.height, `${name} height`).toBeGreaterThanOrEqual(44);
    }
    await skipToResult(page);
    await noOverflow(page);
    expect(problems).toEqual([]);
  });
});
