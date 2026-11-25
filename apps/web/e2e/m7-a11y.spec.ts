import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/**
 * M7 accessibility audit (SPEC §11). On every page and every state a player can reach, at desktop
 * 1280 × 800 and phone 360 × 740, in both themes (dark and light):
 *  - axe-core with the WCAG 2.0 / 2.1 / 2.2 A + AA rule sets: zero violations;
 *  - axe's landmark and heading rules (one `main`, labelled unique landmarks, headings in order);
 *  - our own SPEC §11 rule: every control is at least 44 × 44 px (WCAG 2.5.8 asks for 24).
 * No rule is disabled and nothing is excluded: the Pixi <canvas> is aria-hidden inside a labelled
 * role="img" host, and axe has nothing to say about it.
 * Runs on the production build; also passes with PW_DEV=1 against `next dev`.
 */

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
/** Best-practice rules axe files outside the WCAG tags; SPEC §11 wants them too. */
const STRUCTURE = [
  'landmark-one-main',
  'landmark-no-duplicate-main',
  'landmark-main-is-top-level',
  'landmark-unique',
  'landmark-banner-is-top-level',
  'landmark-complementary-is-top-level',
  'page-has-heading-one',
  'heading-order',
  'empty-heading',
  'region',
];

interface Found {
  state: string;
  rule: string;
  help: string;
  targets: string[];
}

/** Controls smaller than 44 × 44 px. A checkbox, radio or range is measured by its <label>. */
function smallControls(page: Page) {
  return page.evaluate(() => {
    const sel = 'a[href], button, input, select, textarea, [role="button"], [role="switch"], [role="tab"], [tabindex="0"]';
    const out: { name: string; w: number; h: number }[] = [];
    for (const el of document.querySelectorAll<HTMLElement>(sel)) {
      if (el.closest('[hidden], [aria-hidden="true"]')) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      // The skip link sits off-screen until it has focus.
      if (el.classList.contains('skip-link') && document.activeElement !== el) continue;
      // A focusable region (the news Marquee: keyboard pause, hand-scrolled under reduced motion) is a
      // scroll container, not a pointer target, so the 44 px target rule doesn't apply to it.
      if (el.getAttribute('role') === 'region') continue;
      const box = (el.tagName === 'INPUT' && el.closest('label')) || el;
      const r = box.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      if (r.width < 43.5 || r.height < 43.5) {
        const name = el.getAttribute('aria-label') ?? el.textContent?.trim() ?? el.tagName;
        out.push({ name: `${el.tagName.toLowerCase()} "${name.slice(0, 40)}"`, w: Math.round(r.width), h: Math.round(r.height) });
      }
    }
    return out;
  });
}

async function audit(page: Page, state: string, found: Found[], settle = 350): Promise<void> {
  // Let entrance transitions (toasts, the sheet) settle so contrast is measured on final colours.
  // The HUD's staggered entrances (cards sliding in, the log terminal powering on) run up to ~1 s:
  // also wait for every finite animation to finish (looping idle effects are left alone).
  if (settle) {
    await page.waitForTimeout(settle);
    await page.evaluate(() =>
      Promise.race([
        Promise.all(
          document
            .getAnimations()
            .filter((a) => a.playState === 'running' && Number.isFinite(Number(a.effect?.getComputedTiming().endTime)))
            .map((a) => a.finished.catch(() => undefined)),
        ),
        new Promise((r) => setTimeout(r, 3000)),
      ]),
    );
  }
  const wcag = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  const structure = await new AxeBuilder({ page }).withRules(STRUCTURE).analyze();
  for (const v of [...wcag.violations, ...structure.violations]) {
    found.push({
      state,
      rule: v.id,
      help: v.help,
      targets: v.nodes.slice(0, 6).map((n) => `${n.target.join(' ')} :: ${(n.failureSummary ?? '').split('\n').slice(1).join(' ').trim()}`),
    });
  }
  const small = await smallControls(page);
  if (small.length) found.push({ state, rule: 'target-44px', help: 'Controls are at least 44 × 44 px (SPEC §11)', targets: small.map((s) => `${s.name} ${s.w}×${s.h}`) });
}

function report(found: Found[]): void {
  if (found.length) console.log(JSON.stringify(found, null, 2));
  expect(found.map((f) => `${f.state}: ${f.rule} ×${f.targets.length}: ${f.targets[0] ?? ''}`)).toEqual([]);
}

/**
 * Fresh mock world per test (the first load only; reloads keep the world), at 'sepolia' mock latency
 * (12 s a stage, as in Settings) so the audits never race the raid stepper (owner's call, P7 open question 19).
 */
async function fresh(page: Page): Promise<void> {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('a11y-e2e')) return;
    sessionStorage.setItem('a11y-e2e', '1');
    localStorage.clear();
    localStorage.setItem('squeakeasy.onboarded', '2'); // e2e/onboarded.ts
    localStorage.setItem('squeakeasy.settings', JSON.stringify({ latency: 'sepolia' }));
  });
}

/** A raid at 'sepolia' latency: four 12 s stages, plus room for a slow machine. */
const RAID_MS = 90_000;

const hudReady = (page: Page) => expect(page.getByTestId('hud-pantry')).not.toHaveText('…');
const toastGone = (page: Page) => expect(page.getByTestId('toast')).toHaveCount(0, { timeout: 5000 });

async function burrowReady(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__squeakeasyBurrow?.ready === true, null, { timeout: 60_000 });
}

async function sealAndLand(page: Page): Promise<void> {
  await page.getByTestId('encrypt-seal').click();
  await page.waitForFunction(
    () => {
      const h = window.__squeakeasyBurrow;
      return !!h && h.sealed && h.chipLanded && !h.sealing && !h.dirty;
    },
    null,
    { timeout: 15_000 },
  );
}

/** Open the HUD's More sheet (phones) and wait for its drop-in. */
async function openMore(page: Page) {
  await page.getByRole('button', { name: 'More' }).click();
  const sheet = page.getByRole('dialog', { name: 'Your burrow' });
  await expect(sheet).toBeVisible();
  await sheet.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  return sheet;
}

async function walkAll(page: Page, found: Found[], phone: boolean): Promise<void> {
  // ---- Home.
  await page.goto('/');
  await hudReady(page);
  await audit(page, 'home', found);

  // ---- /burrow: editor, sealed, observer, defense report, its replay and result.
  await page.goto('/burrow');
  await burrowReady(page);
  await audit(page, 'burrow editor', found);
  await sealAndLand(page);
  await toastGone(page);
  await audit(page, 'burrow sealed', found);
  await page.evaluate(() => window.__squeakeasyBurrow!.setObserver(true));
  await expect(page.getByRole('heading', { name: 'What rivals see' })).toBeVisible();
  // Teal handle chips in the HUD, the bank card and the seal panel.
  await audit(page, 'burrow observer', found);
  await page.evaluate(() => window.__squeakeasyBurrow!.setObserver(false));
  await page.getByRole('button', { name: 'Simulate an incoming raid' }).click();
  await expect(page.getByTestId('report-card')).toBeVisible();
  // P5: a rival raid earns a revenge token; the report carries its slip (stamp, countdown, link).
  await expect(page.getByTestId('revenge-slip')).toBeVisible();
  // P7: the raider sniffed first (mock rivals always do before the first raid on you): "Noses at your door".
  await expect(page.getByTestId('sniffed-note')).toBeVisible();
  await audit(page, 'burrow report', found);
  await page.getByRole('button', { name: 'Watch the replay' }).click();
  await page.waitForFunction(() => window.__squeakeasyBurrow?.view === 'replay' && window.__squeakeasyBurrow.controller !== null, null, {
    timeout: 15_000,
  });
  await page.waitForTimeout(1500);
  await audit(page, 'burrow report replay', found);
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await page.waitForFunction(() => window.__squeakeasyBurrow?.replayDone === true, null, { timeout: 20_000 });
  await expect(page.getByTestId('result-card')).toBeVisible();
  await audit(page, 'burrow report result', found);

  // ---- /raid: list, route mode, stage stepper, replay, result.
  await page.goto('/raid');
  await expect(page.getByRole('heading', { name: 'Pick a target' })).toBeVisible({ timeout: 60_000 });
  // P7: the rival who raided you offers revenge on their card.
  await expect(page.getByTestId('target-revenge')).toHaveCount(1);
  await audit(page, 'raid list', found);
  // A camp: the crew step, then its route, where a short note stands in for the sniff panel (camps keep no seal).
  const camp = page.getByTestId('target-card').filter({ hasText: 'Bandit camp' }).first();
  await camp.getByRole('button', { name: 'Raid · 1 energy' }).click();
  await expect(page.getByRole('heading', { name: 'Pick your crew' })).toBeVisible();
  await audit(page, 'raid crew', found);
  await page.getByRole('button', { name: 'Pick a route' }).click();
  await expect(page.locator('[data-testid="raid-stage"] button[data-col]')).toHaveCount(28, { timeout: 60_000 });
  await expect(page.getByTestId('sniff-closed')).toBeVisible();
  await expect(page.getByTestId('sniff-panel')).toHaveCount(0);
  await audit(page, 'raid route, camp', found);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Pick a target' })).toBeVisible();
  // A rival: route, sniff, launch.
  await page.locator('[data-testid="target-card"][data-target="p2"]').getByRole('button', { name: 'Raid · 1 energy' }).click();
  await expect(page.getByRole('heading', { name: 'Pick your crew' })).toBeVisible();
  await page.getByRole('button', { name: 'Pick a route' }).click();
  await expect(page.locator('[data-testid="raid-stage"] button[data-col]')).toHaveCount(28, { timeout: 60_000 });
  await page.getByRole('button', { name: 'Random route' }).click();
  await audit(page, 'raid route', found);
  // P5: the sniff panel with a picked scout, then with its answer listed and pinned on the board.
  const sniff = page.getByTestId('sniff-panel');
  await sniff.getByRole('button', { name: /^Scout Lane 1 ?, forks 1 to 3$/ }).click();
  await audit(page, 'raid route, scout picked', found);
  await sniff.getByTestId('sniff-ask').click();
  await expect(sniff.getByTestId('sniff-answer')).toHaveCount(1, { timeout: 45_000 });
  await audit(page, 'raid route, sniffed', found);
  await page.getByRole('button', { name: 'Launch raid · 1 energy' }).click();
  await expect(page.getByTestId('raid-stepper')).toBeVisible();
  // At 'sepolia' latency the stepper stays up about 48 s: audit straight away all the same.
  await audit(page, 'raid stepper', found, 0);
  await expect(page.getByTestId('raid-stepper'), 'the stepper outlived the audit').toBeVisible();
  const skip = page.getByRole('button', { name: 'Skip', exact: true });
  await expect(skip).toBeEnabled({ timeout: RAID_MS });
  await page.waitForTimeout(1500);
  await audit(page, 'raid replay', found);
  const result = page.getByTestId('result-card');
  for (let i = 0; i < 6 && !(await result.isVisible()); i++) {
    await skip.click({ timeout: 2_000 }).catch(() => undefined);
    await result.waitFor({ timeout: 2_500 }).catch(() => undefined);
  }
  await expect(result).toBeVisible({ timeout: 20_000 });
  await audit(page, 'raid result', found);

  // ---- /upgrades: idle, then building.
  await page.goto('/upgrades');
  await hudReady(page);
  await audit(page, 'upgrades idle', found);
  await page.getByRole('button', { name: 'Upgrade' }).first().click();
  await expect(page.getByTestId('builder')).toContainText(/Building/);
  await audit(page, 'upgrades building', found);

  // ---- /log, then a raid while you sleep: the notice bar and the report pill.
  await page.goto('/log');
  await hudReady(page);
  await audit(page, 'log', found);

  if (phone) {
    let sheet = await openMore(page);
    await audit(page, 'hud more', found);
    await sheet.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByRole('checkbox', { name: /Reduce motion/ })).toBeVisible();
    await audit(page, 'hud more + settings', found);
    await page.getByRole('button', { name: 'Reset game…' }).click();
    await audit(page, 'hud more + reset confirm', found);
    await page.getByRole('button', { name: 'Keep playing' }).click();
    await page.keyboard.press('Escape');
    await sheet.getByText('Chain observer view').click();
    // The simulated raid left the shutters down for 4 h: wait them out, then get raided in your sleep.
    for (let i = 0; i < 4; i++) await sheet.getByRole('button', { name: '+1h' }).click();
    await sheet.getByRole('button', { name: 'Sleep 8h' }).click();
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(page.getByTestId('raid-notice')).toBeVisible();
    await toastGone(page);
    // Observer glance chips (teal handles) + the notice bar + the "!" pill on the tab bar.
    await audit(page, 'log raided + observer', found);
    sheet = await openMore(page);
    await audit(page, 'hud more observer', found);
  } else {
    const settings = page.getByRole('button', { name: 'Settings' });
    await settings.click();
    await expect(page.getByRole('checkbox', { name: /Reduce motion/ })).toBeVisible();
    await audit(page, 'hud settings', found);
    await page.getByRole('button', { name: 'Reset game…' }).click();
    await audit(page, 'hud settings + reset confirm', found);
    await page.getByRole('button', { name: 'Keep playing' }).click();
    await page.keyboard.press('Escape');
    await page.getByText('Chain observer view').click();
    for (let i = 0; i < 4; i++) await page.getByRole('button', { name: '+1h' }).click();
    await page.getByRole('button', { name: 'Sleep 8h' }).click();
    await expect(page.getByTestId('raid-notice')).toBeVisible();
    await toastGone(page);
    await audit(page, 'log raided + observer', found);
    await page.goto('/upgrades');
    await hudReady(page);
    await audit(page, 'upgrades observer', found);
  }
}

/** The theme setting is 'auto' in a fresh world, so the emulated device picks the theme. */
async function expectTheme(page: Page, theme: 'light' | 'dark'): Promise<void> {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
}

// Both themes (docs/ui-revision.md "Theming"): every state must pass in light and in dark.
for (const theme of ['dark', 'light'] as const) {
  test.describe(`axe: desktop 1280 x 800, ${theme}`, () => {
    test.use({ viewport: { width: 1280, height: 800 }, colorScheme: theme });
    test('every page and state: no WCAG 2.2 AA violations, landmarks and headings in order, 44 px controls', async ({ page }) => {
      test.setTimeout(420_000);
      await fresh(page);
      await expectTheme(page, theme);
      const found: Found[] = [];
      await walkAll(page, found, false);
      report(found);
    });
  });

  test.describe(`axe: phone 360 x 740, ${theme}`, () => {
    test.use({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, colorScheme: theme });
    test('every page and state: no WCAG 2.2 AA violations, landmarks and headings in order, 44 px controls', async ({ page }) => {
      test.setTimeout(420_000);
      await fresh(page);
      await expectTheme(page, theme);
      const found: Found[] = [];
      await walkAll(page, found, true);
      report(found);
    });
  });
}

/**
 * SPEC §9.6 with prefers-reduced-motion: reduce. After a second on each screen, nothing may still be
 * animating except short fades (opacity only, ≤ 200 ms). The raid replay must still play to the end.
 */
test.describe('reduced motion', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  /** Animations still running, other than opacity-only fades of ≤ 200 ms. */
  const moving = (page: Page) =>
    page.evaluate(() =>
      document
        .getAnimations()
        .filter((a) => a.playState === 'running')
        .map((a) => {
          const effect = a.effect as KeyframeEffect | null;
          const props = new Set((effect?.getKeyframes() ?? []).flatMap((k) => Object.keys(k)).filter((k) => !['offset', 'easing', 'composite', 'computedOffset'].includes(k)));
          const duration = Number(effect?.getComputedTiming().duration ?? 0);
          const target = effect?.target as Element | null;
          return {
            kind: a.constructor.name,
            name: (a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty ?? '',
            props: [...props],
            duration,
            on: target ? `${target.tagName.toLowerCase()}.${String(target.className).slice(0, 40)}` : '?',
          };
        })
        .filter((a) => !(a.props.every((p) => p === 'opacity') && a.duration <= 200)),
    );

  async function settledStill(page: Page, where: string): Promise<void> {
    await page.waitForTimeout(1000);
    expect(await moving(page), `${where}: animations still running`).toEqual([]);
  }

  test('no CSS animation keeps running on any page; the replay still finishes', async ({ page }) => {
    test.setTimeout(240_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await fresh(page);

    await page.goto('/');
    await hudReady(page);
    await settledStill(page, 'home');

    await page.goto('/burrow');
    await burrowReady(page);
    await settledStill(page, 'burrow');
    await sealAndLand(page);
    await settledStill(page, 'burrow sealed');

    // Upgrades while building (the pickaxe digs), then a raid while you sleep (the notice bobs, the pill wiggles).
    await page.goto('/upgrades');
    await hudReady(page);
    await page.getByRole('button', { name: 'Upgrade' }).first().click();
    await expect(page.getByTestId('builder')).toContainText(/Building/);
    await settledStill(page, 'upgrades building');
    await page.getByRole('button', { name: 'Sleep 8h' }).click();
    await expect(page.getByTestId('raid-notice')).toBeVisible();
    await expect(page.getByTestId('nav-report-pill')).toBeVisible();
    await settledStill(page, 'raided notice');

    await page.goto('/log');
    await hudReady(page);
    await settledStill(page, 'log');

    await page.goto('/raid');
    await expect(page.getByRole('heading', { name: 'Pick a target' })).toBeVisible({ timeout: 60_000 });
    await settledStill(page, 'raid list');
    await page.getByTestId('target-card').filter({ hasText: 'Bandit camp' }).first().getByRole('button', { name: 'Raid · 1 energy' }).click();
    await expect(page.getByRole('heading', { name: 'Pick your crew' })).toBeVisible();
    await settledStill(page, 'raid crew');
    await page.getByRole('button', { name: 'Pick a route' }).click();
    await expect(page.locator('[data-testid="raid-stage"] button[data-col]')).toHaveCount(28, { timeout: 60_000 });
    await page.getByRole('button', { name: 'Random route' }).click();
    await settledStill(page, 'raid route');
    await page.getByRole('button', { name: 'Launch raid · 1 energy' }).click();
    await expect(page.getByTestId('raid-stepper')).toBeVisible();
    // The "now" step's pulse is off.
    expect(await moving(page), 'raid stepper').toEqual([]);

    // The replay plays through on its own, at the normal pace (no Skip).
    await expect(page.getByRole('button', { name: 'Skip', exact: true })).toBeVisible({ timeout: RAID_MS });
    await settledStill(page, 'raid replay');
    await expect(page.getByTestId('result-card')).toBeVisible({ timeout: 90_000 });
    await expect(page.getByRole('button', { name: 'Restart' })).toBeVisible();
    await settledStill(page, 'raid result');
  });
});
