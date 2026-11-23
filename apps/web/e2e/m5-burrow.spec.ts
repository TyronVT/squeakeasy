import { expect, test, type Page } from '@playwright/test';
import { isConsoleProblem } from './console';
import { fileURLToPath } from 'node:url';

/**
 * /burrow (SPEC §6): rig, seal, re-rig fee, bank, incoming raid → defender replay, observer, phone.
 * Since P4 the hook's `draft` is the v2 layout's 7 lanes (`lanesOf`: 0 for a bare fork) and `layout`
 * is the whole v2 draft; the piece editor itself is covered by p4-burrow.spec.ts.
 */
const MILESTONE = 'M5';
// The scene now draws v2 hazards and guard mice (P4): give slow machines room.
test.describe.configure({ timeout: 240_000 });
const shot = (name: string) => fileURLToPath(new URL(`../../../docs/shots/${name}.png`, import.meta.url));

function watchConsole(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (isConsoleProblem(m)) problems.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  return problems;
}

/** Fresh mock world each test. */
async function open(page: Page): Promise<void> {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('burrow-e2e')) return;
    sessionStorage.setItem('burrow-e2e', '1');
    localStorage.clear();
    localStorage.setItem('squeakeasy.onboarded', '1'); // e2e/onboarded.ts
  });
  await page.goto('/burrow');
  await page.waitForFunction(() => window.__squeakeasyBurrow?.ready === true, null, { timeout: 60_000 });
}

const hook = (page: Page) =>
  page.evaluate(() => {
    const h = window.__squeakeasyBurrow!;
    return {
      ready: h.ready,
      view: h.view,
      slot: h.slot,
      draft: h.draft,
      packed: h.packed,
      dirty: h.dirty,
      sealed: h.sealed,
      sealing: h.sealing,
      chipLanded: h.chipLanded,
      observer: h.observer,
      hasController: h.controller !== null,
      replayDone: h.replayDone,
    };
  });

const num = async (page: Page, testId: string) => Number(((await page.getByTestId(testId).textContent()) ?? '').replace(/[^0-9]/g, ''));

const cell = (page: Page, col: number, lane: number) => page.locator(`[data-col="${col}"][data-lane="${lane}"]`);

async function sealAndLand(page: Page): Promise<void> {
  await page.getByTestId('encrypt-seal').click();
  await page.waitForFunction(
    () => {
      const h = window.__squeakeasyBurrow;
      return !!h && h.sealed && h.chipLanded && !h.sealing && !h.dirty;
    },
    null,
    { timeout: 45_000 }, // the seal runs on rAF: slow on a loaded software-GL box
  );
}

/** The chip sits inside the packed-bits panel. */
async function expectChipInPanel(page: Page): Promise<void> {
  const chip = await page.getByTestId('handle-chip').boundingBox();
  const panel = await page.getByTestId('packed-panel').boundingBox();
  expect(chip).not.toBeNull();
  expect(panel).not.toBeNull();
  expect(chip!.x).toBeGreaterThanOrEqual(panel!.x);
  expect(chip!.y).toBeGreaterThanOrEqual(panel!.y);
  expect(chip!.x + chip!.width).toBeLessThanOrEqual(panel!.x + panel!.width);
  expect(chip!.y + chip!.height).toBeLessThanOrEqual(panel!.y + panel!.height);
  await expect(page.getByTestId('handle-chip')).toHaveText(/0x[0-9a-f]{4}…[0-9a-f]{2}$/);
}

async function setObserver(page: Page, on: boolean): Promise<void> {
  const box = page.getByRole('checkbox', { name: 'Chain observer view' });
  if ((await box.count()) > 0) await box.setChecked(on, { force: true });
  else await page.evaluate((v) => window.__squeakeasyBurrow!.setObserver(v), on);
  await expect.poll(async () => (await hook(page)).observer).toBe(on);
}

test.describe('/burrow on desktop', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('rig by keyboard and click, seal, re-rig fee, bank, incoming raid and its replay', async ({ page }) => {
    test.setTimeout(240_000);
    const problems = watchConsole(page);
    await open(page);
    await expect(page).toHaveTitle('Squeakeasy · My burrow');
    await expect(page.getByRole('heading', { name: 'My burrow', level: 1 })).toBeVisible();
    await expect(page.getByTestId('slot-0')).toContainText('Empty: auto-fills');
    await expect(page.getByTestId('slot-0')).toContainText('defends next');
    await expect(page.getByTestId('slot-3')).toContainText('Unlock in upgrades');

    const start = await hook(page);
    expect(start.draft).toHaveLength(7);
    // An empty slot is dirty from the start: it can be sealed straight away, and there is no fee.
    await expect(page.getByTestId('encrypt-seal')).toBeEnabled();
    await expect(page.getByTestId('encrypt-seal')).not.toContainText('gold');

    // Keyboard: focus F1/lane 1, arrow to F2, then down to a lane that is not the current trap.
    const f2 = start.draft![1]!;
    const target = (f2 + 2) % 4;
    await cell(page, 0, 0).focus();
    await page.keyboard.press('ArrowRight');
    for (let i = 0; i < target; i++) await page.keyboard.press('ArrowDown');
    await expect(cell(page, 1, target)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await hook(page)).draft?.[1]).toBe(target);
    await expect(cell(page, 1, target)).toHaveAttribute('aria-pressed', 'true');
    // The rig kit starts on the spike (P4): Enter sets a spike on that lane.
    await expect(cell(page, 1, target)).toHaveAttribute('aria-label', /^Fork 2, lane \d: Spike here$/);

    // Click: move the vault behind another back door.
    const door = ((start.draft![6]! + 1) % 4) as number;
    await cell(page, 6, door).click();
    await expect.poll(async () => (await hook(page)).draft?.[6]).toBe(door);
    await expect(cell(page, 6, door)).toHaveAttribute('aria-label', /Back door, lane \d: vault here/);
    await page.mouse.move(10, 10);
    await page.waitForTimeout(300);
    await page.screenshot({ path: shot(`${MILESTONE}-burrow`), fullPage: true });

    // Encrypt & seal: toast, slot shows Sealed, the chip lands in the panel.
    await sealAndLand(page);
    await expect(page.getByTestId('toast')).toContainText('Layout 1 encrypted and sealed');
    await expect(page.getByTestId('slot-0')).toContainText('Sealed');
    await expectChipInPanel(page);
    await expect(page.getByRole('heading', { name: 'Burrow sealed' })).toBeVisible();
    await expect(page.getByTestId('encrypt-seal')).toBeDisabled();
    await page.waitForTimeout(300);
    await page.screenshot({ path: shot(`${MILESTONE}-burrow-sealed`), fullPage: true });

    // Re-rig a sealed slot outside the shutters: 50 gold. Discard brings the sealed look back.
    const draft = (await hook(page)).draft!;
    await cell(page, 3, (draft[3]! + 1) % 4).click();
    await expect.poll(async () => (await hook(page)).sealed).toBe(false);
    await expect(page.getByTestId('encrypt-seal')).toContainText('· 50 gold');
    await page.getByRole('button', { name: 'Discard changes' }).click();
    await expect.poll(async () => (await hook(page)).sealed).toBe(true);
    await expect(page.getByRole('button', { name: 'Discard changes' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Randomize' }).click();
    await expect.poll(async () => (await hook(page)).dirty).toBe(true);
    const pantry0 = await num(page, 'bank-pantry');
    await sealAndLand(page);
    await expect.poll(() => num(page, 'bank-pantry')).toBe(pantry0 - 50);

    // Bank both ways.
    const vault0 = await num(page, 'bank-vault');
    const pantry1 = await num(page, 'bank-pantry');
    await page.getByRole('button', { name: 'Pantry → vault' }).click();
    await expect.poll(() => num(page, 'bank-vault')).toBeGreaterThan(vault0);
    expect(await num(page, 'bank-pantry')).toBeLessThan(pantry1);
    const vault1 = await num(page, 'bank-vault');
    await page.getByRole('button', { name: 'Vault → pantry' }).click();
    await expect.poll(() => num(page, 'bank-vault')).toBeLessThan(vault1);

    // An incoming raid: the report appears and its replay plays on the same scene.
    await expect(page.getByTestId('report-card')).toHaveCount(0);
    await page.getByRole('button', { name: 'Simulate an incoming raid' }).click();
    await expect(page.getByTestId('report-card')).toBeVisible();
    await expect(page.getByTestId('report-card')).toContainText('raided you');
    await expect(page.getByRole('button', { name: 'Shuttered' })).toBeDisabled();
    await page.getByRole('button', { name: 'Watch the replay' }).click();
    await page.waitForFunction(() => window.__squeakeasyBurrow?.view === 'replay' && window.__squeakeasyBurrow.controller !== null, null, {
      timeout: 15_000,
    });
    await expect(page.getByRole('button', { name: /Pause|Play/ }).first()).toBeVisible();
    await page.waitForTimeout(3500);
    await page.screenshot({ path: shot(`${MILESTONE}-burrow-report`), fullPage: true });
    await page.getByRole('button', { name: 'Skip' }).click();
    await page.waitForFunction(() => window.__squeakeasyBurrow?.replayDone === true, null, { timeout: 20_000 });
    await expect(page.getByTestId('result-card')).toBeVisible();

    // Back to the editor: the board comes back sealed with the same layout.
    await page.getByRole('button', { name: 'Back to the editor' }).click();
    await page.waitForFunction(() => window.__squeakeasyBurrow?.view === 'edit' && window.__squeakeasyBurrow.ready, null, {
      timeout: 15_000,
    });
    const back = await hook(page);
    expect(back.sealed).toBe(true);
    expect(back.hasController).toBe(false);
    await expect(cell(page, 0, 0)).toBeVisible();
    // Shutters are down after the raid: re-rigging is free.
    await cell(page, 2, (back.draft![2]! + 1) % 4).click();
    await expect(page.getByTestId('encrypt-seal')).not.toContainText('gold');
    await expect(page.getByTestId('rerig-note')).toContainText('Shutters down');

    expect(problems, 'console errors/warnings').toEqual([]);
  });

  test('chain observer view hides the traps and the bits, and blocks editing', async ({ page }) => {
    const problems = watchConsole(page);
    await open(page);
    await sealAndLand(page);
    const packed = (await hook(page)).packed!;
    await setObserver(page, true);
    await expect(page.getByRole('heading', { name: 'What rivals see' })).toBeVisible();
    await expect(page.getByTestId('packed-value')).not.toContainText(String(packed));
    await expect(page.getByTestId('handle-chip')).toBeVisible();
    await expect(page.getByTestId('bank-pantry').locator('[data-handle]')).toBeVisible();
    await expect(cell(page, 0, 0)).toHaveAttribute('aria-label', /: sealed$/);
    await expect(page.locator('[data-col][aria-pressed="true"]')).toHaveCount(0);

    const before = (await hook(page)).draft;
    await cell(page, 0, ((before![0]! + 1) % 4) as number).click();
    await expect(page.getByTestId('toast')).toContainText('Observer view: the layout is sealed. Turn it off to edit.');
    expect((await hook(page)).draft).toEqual(before);

    await setObserver(page, false);
    await expect(page.getByRole('heading', { name: 'Burrow sealed' })).toBeVisible();
    expect(problems, 'console errors/warnings').toEqual([]);
  });
});

test.describe('/burrow on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });

  test('stacks with no horizontal overflow, controls ≥ 44 px', async ({ page }) => {
    const problems = watchConsole(page);
    await open(page);
    const sizes = () =>
      page.evaluate(() => {
        const doc = document.documentElement;
        const small = [...document.querySelectorAll('main button, main a, main input')]
          .map((el) => {
            const r = el.getBoundingClientRect();
            return { text: (el.textContent ?? el.getAttribute('aria-label') ?? '').trim(), w: r.width, h: r.height };
          })
          .filter((s) => s.h < 44 || s.w < 44);
        return { overflow: doc.scrollWidth - doc.clientWidth, small };
      });
    const first = await sizes();
    expect(first.overflow).toBeLessThanOrEqual(0);
    expect(first.small).toEqual([]);

    await cell(page, 0, ((((await hook(page)).draft![0] ?? 0) + 1) % 4) as number).tap();
    await sealAndLand(page);
    await expectChipInPanel(page);
    const sealed = await sizes();
    expect(sealed.overflow).toBeLessThanOrEqual(0);
    await page.waitForTimeout(300);
    await page.screenshot({ path: shot(`${MILESTONE}-burrow-phone`), fullPage: true });
    expect(problems, 'console errors/warnings').toEqual([]);
  });
});
