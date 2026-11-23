import { expect, test, type Page } from '@playwright/test';
import { isConsoleProblem } from './console';
import { fileURLToPath } from 'node:url';

/**
 * M7 keyboard-only walkthrough (SPEC §8.3, §11): the whole loop with nothing but Tab, Shift+Tab,
 * Enter, Space, the arrow keys and Escape. Every stop must show a visible focus indicator
 * (a non-`none` outline or box-shadow in the computed style). No clicks, no `.focus()`.
 * Runs on the production build; also passes with PW_DEV=1 against `next dev`.
 */

const shot = (name: string) => fileURLToPath(new URL(`../../../docs/shots/${name}.png`, import.meta.url));

function watchConsole(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (isConsoleProblem(m)) problems.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  return problems;
}

interface Focused {
  tag: string;
  name: string;
  testid: string | null;
  col: string | null;
  lane: string | null;
  /** Has a visible ring: its own outline / box-shadow, or (a visually hidden switch input) its painted track's. */
  ring: boolean;
  ringDetail: string;
}

/** What has focus, and whether it shows. */
function focused(page: Page): Promise<Focused> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return { tag: 'body', name: '', testid: null, col: null, lane: null, ring: false, ringDetail: 'body' };
    const shows = (n: Element | null): string | null => {
      if (!n) return null;
      const cs = getComputedStyle(n);
      if (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) return `outline ${cs.outlineWidth} ${cs.outlineStyle}`;
      if (cs.boxShadow && cs.boxShadow !== 'none') return `box-shadow ${cs.boxShadow}`;
      return null;
    };
    // The HUD observer switch: the real checkbox is invisible; its painted track carries the ring.
    const hiddenInput = el.tagName === 'INPUT' && parseFloat(getComputedStyle(el).opacity) === 0;
    const ring = shows(el) ?? (hiddenInput ? shows(el.nextElementSibling) : null);
    // SVG links on the home ring draw a dashed ring rect instead of an outline.
    const svgRing = el.closest('svg') ? el.querySelector('rect') : null;
    const svgShows = svgRing ? getComputedStyle(svgRing).opacity === '1' : false;
    const label = el instanceof HTMLInputElement ? el.labels?.[0]?.textContent : null;
    const name = (el.getAttribute('aria-label') ?? label ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
    return {
      tag: el.tagName.toLowerCase(),
      name,
      testid: el.dataset.testid ?? null,
      col: el.dataset.col ?? null,
      lane: el.dataset.lane ?? null,
      ring: !!ring || svgShows,
      ringDetail: ring ?? (svgShows ? 'svg ring' : 'none'),
    };
  });
}

/** Assert the focused element shows a visible focus indicator. */
async function expectRing(page: Page, where: string): Promise<Focused> {
  const f = await focused(page);
  expect(f.ring, `${where}: focus on <${f.tag}> "${f.name.slice(0, 40)}" has no visible ring (${f.ringDetail})`).toBe(true);
  return f;
}

/**
 * Press Tab (or Shift+Tab) until `match` says yes; every stop on the way must show its focus ring.
 */
async function tabTo(page: Page, what: string, match: (f: Focused) => boolean, { back = false, max = 80 } = {}): Promise<Focused> {
  const path: string[] = [];
  for (let i = 0; i < max; i++) {
    await page.keyboard.press(back ? 'Shift+Tab' : 'Tab');
    const f = await focused(page);
    path.push(`${f.tag}:${f.testid ?? f.name.slice(0, 24)}`);
    expect(f.ring, `on the way to ${what}, no visible ring on <${f.tag}> "${f.name.slice(0, 40)}" (${f.ringDetail}); path ${path.join(' → ')}`).toBe(true);
    if (match(f)) return f;
  }
  throw new Error(`${what}: not reached in ${max} ${back ? 'Shift+Tab' : 'Tab'} presses`);
}

const byName = (re: RegExp) => (f: Focused) => re.test(f.name);

const hook = (page: Page) => page.evaluate(() => ({ ...window.__squeakeasyBurrow!, controller: null }));

test.describe('keyboard only, desktop 1280 x 800', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('home → burrow (rig with arrows, seal, bank) → raid (7 lanes, Space, Skip) → another target → upgrade', async ({ page }) => {
    test.setTimeout(180_000);
    const problems = watchConsole(page);
    await page.addInitScript(() => {
      if (sessionStorage.getItem('kbd-e2e')) return;
      sessionStorage.setItem('kbd-e2e', '1');
      localStorage.clear();
    localStorage.setItem('squeakeasy.onboarded', '1'); // e2e/onboarded.ts
      localStorage.setItem('squeakeasy.onboarded', '1'); // e2e/onboarded.ts
    });

    // ---- Home: the first Tab lands on "Skip to content", ink on paper, on screen.
    await page.goto('/');
    await expect(page.getByTestId('hud-pantry')).not.toHaveText('…');
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Skip to content' });
    await expect(skip).toBeFocused();
    await expectRing(page, 'skip link');
    await expect(skip).toBeInViewport();
    const look = await skip.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { color: cs.color, background: cs.backgroundColor };
    });
    expect(look).toEqual({ color: 'rgb(43, 26, 20)', background: 'rgb(251, 244, 230)' });
    await page.screenshot({ path: shot('M7-a11y-skip-link'), clip: { x: 0, y: 0, width: 640, height: 200 } });
    // Enter skips the HUD: focus moves to <main>, and the next Tab is inside the page.
    await page.keyboard.press('Enter');
    await expect(page.locator('main')).toBeFocused();
    await expect(page).toHaveURL(/\/$/);
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement?.closest('main'))).toBe(true);
    await expectRing(page, 'first stop in main');

    // ---- Open My burrow: on Home every control is a tile inside <main> (RAID first, then My burrow).
    await tabTo(page, 'My burrow', byName(/^My burrow/));
    await page.screenshot({ path: shot('M7-a11y-focus-nav'), clip: { x: 0, y: 0, width: 1280, height: 160 } });
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/burrow$/);
    await page.waitForFunction(() => window.__squeakeasyBurrow?.ready === true, null, { timeout: 60_000 });

    // ---- Rig with the CellGrid: one tab stop, arrows move, Enter places.
    const start = await hook(page);
    const f0 = await tabTo(page, 'the burrow grid', (f) => f.col !== null);
    expect([f0.col, f0.lane]).toEqual(['0', '0']);
    const f2lane = (start.draft![1]! + 2) % 4;
    await page.keyboard.press('ArrowRight');
    for (let i = 0; i < f2lane; i++) await page.keyboard.press('ArrowDown');
    let f = await expectRing(page, 'grid cell');
    expect([f.col, f.lane]).toEqual(['1', String(f2lane)]);
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await hook(page)).draft?.[1]).toBe(f2lane);
    await expect(page.locator('[data-col="1"][data-lane="' + f2lane + '"]')).toHaveAttribute('aria-pressed', 'true');
    // The back door: End jumps to the last column; move the vault one lane.
    const door = (start.draft![6]! + 1) % 4;
    await page.keyboard.press('End');
    const doorNow = Number((await focused(page)).lane);
    for (let i = doorNow; i < door; i++) await page.keyboard.press('ArrowDown');
    for (let i = doorNow; i > door; i--) await page.keyboard.press('ArrowUp');
    f = await expectRing(page, 'back door cell');
    expect([f.col, f.lane]).toEqual(['6', String(door)]);
    await page.screenshot({ path: shot('M7-a11y-focus-cell'), fullPage: false });
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await hook(page)).draft?.[6]).toBe(door);

    // ---- Encrypt & seal; focus lands on the packed panel that now shows the handle.
    await tabTo(page, 'Encrypt & seal', (x) => x.testid === 'encrypt-seal');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => {
      const h = window.__squeakeasyBurrow;
      return !!h && h.sealed && h.chipLanded && !h.sealing && !h.dirty;
    }, null, { timeout: 15_000 });
    await expect(page.getByTestId('packed-panel')).toBeFocused();
    await expect(page.getByTestId('slot-0')).toContainText('Sealed');

    // ---- Bank: the slider (arrows) and Pantry → vault.
    const vault0 = await page.getByTestId('bank-vault').innerText();
    await tabTo(page, 'the bank amount', (x) => x.tag === 'input');
    await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('bank-amount')).toHaveText('250');
    await tabTo(page, 'Pantry → vault', byName(/^Pantry → vault$/));
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('bank-vault')).not.toHaveText(vault0);

    // ---- Raid: back up to the nav, pick the first target.
    await tabTo(page, 'Raid in the nav', (x) => x.tag === 'a' && /^Raid/.test(x.name), { back: true, max: 120 });
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/raid$/);
    await expect(page.getByRole('heading', { name: 'Pick a target' })).toBeVisible({ timeout: 60_000 });
    await tabTo(page, 'a target', byName(/^Raid · 1 energy$/));
    await page.keyboard.press('Enter');
    // The card's button left with the list: focus lands on "Raiding …".
    await expect(page.getByRole('heading', { name: /^Raiding / })).toBeFocused();

    // ---- Crew (P4): Tab to mouse 2, Enter picks it; Tab to Ember, Space hands it over; on to the route.
    await expect(page.getByRole('heading', { name: 'Pick your crew' })).toBeVisible();
    await tabTo(page, 'mouse 2', byName(/^Mouse 2(?!\d)/));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: /^Mouse 2\b/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('Mouse 2 carries')).toBeVisible();
    await tabTo(page, 'Ember', (x) => x.testid === 'crew-element' && /^Ember/.test(x.name));
    await page.keyboard.press('Space');
    await expect(page.getByTestId('crew-summary')).toHaveText('Your crew: Plain, Ember and Plain');
    // Locked elements stay on the Tab path (and say why); Enter on one changes nothing.
    const iron = await tabTo(page, 'Iron', (x) => x.testid === 'crew-element' && /^Iron/.test(x.name));
    expect(iron.name).toMatch(/Not yet/);
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('crew-summary')).toHaveText('Your crew: Plain, Ember and Plain');
    await tabTo(page, 'Pick a route', byName(/^Pick a route$/));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: /^Raiding / })).toBeFocused();
    await expect(page.locator('[data-testid="raid-stage"] button[data-col]')).toHaveCount(28, { timeout: 60_000 });
    await expect(page.getByTestId('route-crew')).toContainText('Plain, Ember and Plain');

    // ---- Pick 7 lanes with arrows + Enter (a zig-zag: down on even forks).
    const first = await tabTo(page, 'the route grid', (x) => x.col !== null);
    expect([first.col, first.lane]).toEqual(['0', '0']);
    for (let col = 0; col < 7; col++) {
      if (col > 0) await page.keyboard.press('ArrowRight');
      if (col % 2 === 1) await page.keyboard.press('ArrowDown');
      await expectRing(page, `route cell F${col + 1}`);
      await page.keyboard.press('Enter');
    }
    await expect(page.getByText('7 of 7 picked')).toBeVisible();
    await expect(page.locator('[data-testid="raid-stage"] button[aria-pressed="true"]')).toHaveCount(7);

    // ---- Launch: focus follows to the stepper, then to the replay stage.
    await tabTo(page, 'Launch', byName(/^Launch raid · 1 energy$/));
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('raid-stepper')).toBeFocused();
    const stage = page.getByTestId('raid-stage');
    await expect(stage).toHaveAttribute('data-mode', 'replay', { timeout: 30_000 });
    await expect(stage).toBeFocused({ timeout: 10_000 });
    await expectRing(page, 'replay stage');

    // Space pauses (and resumes) while the stage has focus.
    const controls = page.getByRole('group', { name: 'Replay controls' });
    await expect(controls.getByRole('button', { name: 'Pause' })).toBeVisible();
    await page.keyboard.press('Space');
    await expect(controls.getByRole('button', { name: 'Play' })).toBeVisible();
    // Paused for real: the progress bar holds still.
    const progress = controls.getByRole('progressbar', { name: 'Replay progress' });
    const at = await progress.getAttribute('aria-valuenow');
    await page.waitForTimeout(600);
    await expect(progress).toHaveAttribute('aria-valuenow', at!);
    await page.screenshot({ path: shot('M7-a11y-focus-stage') });
    await page.keyboard.press('Space');
    await expect(controls.getByRole('button', { name: 'Pause' })).toBeVisible();

    // ---- Skip → result (focus lands on it) → Find another target.
    await tabTo(page, 'Skip', byName(/^Skip$/));
    await page.keyboard.press('Enter');
    const result = page.getByTestId('result-card');
    await expect(result).toBeVisible({ timeout: 20_000 });
    await expect(result).toBeFocused();
    await tabTo(page, 'Find another target', byName(/^Find another target$/));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Pick a target' })).toBeFocused();

    // ---- Upgrades: start one; focus lands on the builder card.
    // The h1 sits in the top bar's title plate, before the quick nav: Tab forward to it.
    await tabTo(page, 'Upgrades in the nav', byName(/^Upgrades$/));
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/upgrades$/);
    await tabTo(page, 'an Upgrade button', byName(/^Upgrade$/));
    await page.keyboard.press('Enter');
    const builder = page.getByTestId('builder');
    await expect(builder).toContainText(/Building/);
    await expect(builder).toBeFocused();

    // ---- Settings: open with Enter, close with Escape, focus returns to the button.
    const settings = page.getByRole('button', { name: 'Settings' });
    await tabTo(page, 'Settings', byName(/^Settings$/), { back: true });
    await page.keyboard.press('Enter');
    await expect(settings).toHaveAttribute('aria-expanded', 'true');
    await tabTo(page, 'Reduce motion', byName(/^Reduce motion/));
    await page.keyboard.press('Escape');
    await expect(settings).toHaveAttribute('aria-expanded', 'false');
    await expect(settings).toBeFocused();

    expect(problems, 'console errors/warnings').toEqual([]);
  });
});

test.describe('keyboard only, phone 360 x 740', () => {
  test.use({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });

  test('the More sheet keeps focus inside while open; Escape closes it and returns focus to More', async ({ page }) => {
    const problems = watchConsole(page);
    await page.goto('/upgrades');
    await expect(page.getByTestId('hud-pantry')).not.toHaveText('…');
    const more = page.getByRole('button', { name: 'More' });
    await tabTo(page, 'More', byName(/^More$/));
    await page.keyboard.press('Enter');
    const sheet = page.getByRole('dialog', { name: 'Your burrow' });
    await expect(sheet).toBeVisible();
    await expect(sheet).toBeFocused();
    await expect(sheet).toHaveAttribute('aria-modal', 'true');

    const inSheet = () => page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'));
    const seen = new Set<string>();
    for (let i = 0; i < 14; i++) {
      await page.keyboard.press('Tab');
      expect(await inSheet(), `Tab ${i + 1} left the sheet`).toBe(true);
      seen.add((await expectRing(page, `sheet Tab ${i + 1}`)).name);
    }
    // It cycled: the close button, +1h, Sleep 8h, Settings and the observer switch were all reached.
    for (const name of ['Close', '+1h', 'Sleep 8h', 'Settings', 'Chain observer view']) expect([...seen].join('|')).toContain(name);
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press('Shift+Tab');
      expect(await inSheet(), `Shift+Tab ${i + 1} left the sheet`).toBe(true);
    }

    // Tab order follows the sheet's reading order (top to bottom, then left to right in a row):
    // the observer switch before Settings, as shown (M7 Q2). One full cycle from Close.
    await tabTo(page, 'Close', byName(/^Close$/));
    const stops: { name: string; top: number; left: number }[] = [];
    for (let i = 0; i < 20; i++) {
      const stop = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        const box = (el.tagName === 'INPUT' && el.closest('label') ? el.closest('label')! : el).getBoundingClientRect();
        const label = el instanceof HTMLInputElement ? el.labels?.[0]?.textContent : null;
        return { name: (el.getAttribute('aria-label') ?? label ?? el.textContent ?? '').replace(/\s+/g, ' ').trim(), top: box.top, left: box.left };
      });
      if (i > 0 && stop.name === 'Close') break;
      stops.push(stop);
      await page.keyboard.press('Tab');
    }
    const names = stops.map((x) => x.name);
    expect(names.findIndex((n) => n.includes('Chain observer view')), names.join(' → ')).toBeLessThan(names.indexOf('Settings'));
    for (let i = 2; i < stops.length; i++) {
      // Skip Close (top-right of the header); after it, each stop sits below or right of the last.
      const [a, b] = [stops[i - 1]!, stops[i]!];
      const sameRow = Math.abs(a.top - b.top) < 8;
      expect(sameRow ? b.left > a.left : b.top > a.top, `tab order ${a.name} → ${b.name} runs against the layout; ${names.join(' → ')}`).toBe(true);
    }

    // Settings inside the sheet: Escape closes the panel first, then the sheet.
    await tabTo(page, 'Settings', byName(/^Settings$/));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('checkbox', { name: /Reduce motion/ })).toBeVisible();
    await page.keyboard.press('Tab');
    expect(await inSheet()).toBe(true);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Settings' })).toBeFocused();
    await expect(sheet).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(more).toBeFocused();
    await expectRing(page, 'More after Escape');
    expect(problems, 'console errors/warnings').toEqual([]);
  });
});
