import { expect, test, type Page } from '@playwright/test';
import { isConsoleProblem } from './console';
import { fileURLToPath } from 'node:url';

/**
 * SPEC §13 M5 and PIVOT §6 P4: walk the whole loop on MockGameClient (rules v2), as a judge would:
 * rig pieces within the budget and seal → bank → raid (read a target's manifest, pick a crew, pick a
 * route) → replay (a counter or weak-hit beat plays) → result → loot → upgrade; sleep → raided report.
 * Runs on the production build.
 */
const shot = (name: string) => fileURLToPath(new URL(`../../../docs/shots/${name}.png`, import.meta.url));
const STORAGE_KEY = 'squeakeasy.mock.v2';

type Kind = 'empty' | 'spike' | 'grate' | 'axe' | 'vent' | 'guardEmber' | 'guardIron' | 'guardFrost';
interface Fork {
  kind: Kind;
  lane: number;
}
interface MockWorldLite {
  levels: Record<string, number>;
  targets: { id: string; name: string; kind: 'rival' | 'camp'; next: number; deck: { layout: { forks: Fork[]; vault: number }; manifest: Record<Kind, number> }[] }[];
}

/** PIECES names and elements (packages/rules v2 constants), restated so the walk can plan a route. */
const PIECE: Record<Exclude<Kind, 'empty'>, { name: string; element: 'plain' | 'ember' | 'iron' | 'frost'; guard: boolean }> = {
  spike: { name: 'Spike', element: 'plain', guard: false },
  grate: { name: 'Ember grate', element: 'ember', guard: false },
  axe: { name: 'Swinging axe', element: 'iron', guard: false },
  vent: { name: 'Frost vent', element: 'frost', guard: false },
  guardEmber: { name: 'Ember guard', element: 'ember', guard: true },
  guardIron: { name: 'Iron guard', element: 'iron', guard: true },
  guardFrost: { name: 'Frost guard', element: 'frost', guard: true },
};
/** An ember lead counters frost and is weak to iron (BEATS: ember beats frost, iron beats ember). */
const EMBER_MEETS: Partial<Record<string, 'counter' | 'weak'>> = { frost: 'counter', iron: 'weak' };
const covers = (f: Fork, lane: number) => f.kind !== 'empty' && (f.lane === lane || (PIECE[f.kind].guard && (f.lane + 1) % 4 === lane));

function watchConsole(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (isConsoleProblem(m)) problems.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  return problems;
}

const toast = (page: Page) => page.getByTestId('toast');
const burrowHook = (page: Page) =>
  page.evaluate(() => {
    const h = window.__squeakeasyBurrow!;
    return { layout: h.layout, budget: h.budget, tool: h.tool, problem: h.problem };
  });
const chip = (page: Page, name: RegExp) => page.getByTestId('piece-palette').getByRole('button', { name });

async function pickTool(page: Page, name: RegExp, tool: string): Promise<void> {
  await chip(page, name).click();
  await expect(chip(page, name)).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await burrowHook(page)).tool).toBe(tool);
}

/**
 * The raid plan: a bandit camp whose next layout holds a piece an ember lead counters or is weak to,
 * the fork it sits on, and a route that dodges every piece before it and then walks into it. The test
 * plays a perfect scout by reading the mock's hidden layout; the page itself only shows the manifest.
 */
function planRaid(w: MockWorldLite) {
  for (const meet of ['counter', 'weak'] as const) {
    for (const t of w.targets.filter((x) => x.kind === 'camp')) {
      const { layout, manifest } = t.deck[t.next]!;
      const col = layout.forks.findIndex((f) => f.kind !== 'empty' && EMBER_MEETS[PIECE[f.kind].element] === meet);
      if (col < 0) continue;
      const piece = layout.forks[col]!;
      const clear = (f: Fork) => [0, 1, 2, 3].find((l) => !covers(f, l))!;
      const route = layout.forks.map((f, j) => (j === col ? piece.lane : clear(f)));
      route.push(layout.vault);
      return { target: t, manifest, col, piece, meet, route };
    }
  }
  return null;
}

test('the whole loop: rig pieces, seal, bank, raid with a crew, a matchup beat, loot, upgrade, sleep, raided report', async ({ page }) => {
  test.setTimeout(300_000);
  const problems = watchConsole(page);

  // Home: nothing done yet.
  await page.goto('/');
  const checklist = page.getByTestId('checklist');
  await expect(checklist.locator('li')).toHaveCount(5);
  await expect(checklist.locator('li[data-done]')).toHaveCount(0);
  await page.getByRole('link', { name: /Start: rig your burrow/ }).or(page.getByRole('button', { name: /Start: rig your burrow/ })).click();

  // 1. Rig: clear the starter layout, place a spike and an ember grate from the rig kit within the
  //    budget (the manifest preview follows), then Encrypt & seal.
  await expect(page).toHaveURL(/\/burrow$/);
  await page.waitForFunction(() => window.__squeakeasyBurrow?.ready === true, null, { timeout: 60_000 });
  const cell = (col: number, lane: number) => page.getByTestId('burrow-stage').locator(`button[data-col="${col}"][data-lane="${lane}"]`);
  await pickTool(page, /^Clear fork/, 'empty');
  for (const [col, f] of (await burrowHook(page)).layout!.forks.entries()) {
    if (f.kind === 'empty') continue;
    await cell(col, f.lane).click();
    await expect.poll(async () => (await burrowHook(page)).layout?.forks[col]?.kind).toBe('empty');
  }
  const { total } = (await burrowHook(page)).budget;
  expect(total, 'rig budget at level 0').toBe(12);
  await expect(page.getByTestId('manifest-text')).toContainText(`Nothing rigged · 0 of ${total} points`);
  // Swinging axes stay locked until Trap kinds level 2.
  await expect(chip(page, /^Swinging axe/)).toHaveAttribute('aria-disabled', 'true');
  await pickTool(page, /^Spike/, 'spike');
  await cell(0, 1).click();
  await expect.poll(async () => (await burrowHook(page)).layout?.forks[0]).toEqual({ kind: 'spike', lane: 1 });
  await pickTool(page, /^Ember grate/, 'grate');
  await cell(2, 3).click();
  await expect.poll(async () => (await burrowHook(page)).layout?.forks[2]).toEqual({ kind: 'grate', lane: 3 });
  const rigged = await burrowHook(page);
  expect(rigged.budget).toEqual({ used: 3, total });
  expect(rigged.problem).toBeNull();
  await expect(page.getByTestId('manifest-text')).toHaveText(`2 pieces: 1 × Spike, 1 × Ember grate · 3 of ${total} points`);
  await expect(page.getByTestId('encrypt-seal')).toBeEnabled();
  await page.getByTestId('encrypt-seal').click();
  await expect(toast(page)).toContainText(/encrypted and sealed/i, { timeout: 30_000 });
  await expect(page.getByTestId('slot-0')).toContainText('Sealed');

  // 2. Bank: pantry → vault.
  const vaultBefore = await page.getByTestId('hud-vault').innerText();
  await page.getByRole('button', { name: 'Pantry → vault' }).click();
  await expect(toast(page)).toContainText(/vault/i);
  await expect(page.getByTestId('hud-vault')).not.toHaveText(vaultBefore);

  // 3. Raid a bandit camp: read its manifest on the card and in the case file, give the mouse that
  //    leads the planned fork an ember, pick the route; 4. watch the matchup beat play, then skip; 5. loot.
  await page.getByRole('link', { name: /^Raid/ }).click();
  await expect(page).toHaveURL(/\/raid$/);
  await expect(page.getByTestId('target-card').first()).toBeVisible({ timeout: 60_000 });
  const w = await page.evaluate((k) => JSON.parse(window.localStorage.getItem(k) ?? 'null') as MockWorldLite | null, STORAGE_KEY);
  expect(w, 'mock world persisted').not.toBeNull();
  const plan = planRaid(w!);
  expect(plan, 'a camp with a piece an ember lead counters or is weak to').not.toBeNull();
  const { target, manifest, col, piece, meet, route } = plan!;
  const held = (Object.entries(manifest) as [Exclude<Kind, 'empty'>, number][]).filter(([, n]) => n > 0);
  const camp = page.locator(`[data-testid="target-card"][data-target="${target.id}"]`);
  for (const [kind, n] of held) await expect(camp.getByTestId('target-manifest').locator(`[data-kind="${kind}"]`)).toContainText(`×${n}`);
  await expect(camp.getByTestId('target-manifest')).toContainText(PIECE[piece.kind as Exclude<Kind, 'empty'>].name);
  await camp.getByRole('button', { name: 'Raid · 1 energy' }).click();

  await expect(page.getByRole('heading', { name: 'Pick your crew' })).toBeVisible();
  const file = page.getByTestId('crew-manifest');
  await expect(file.getByRole('list', { name: `${target.name}'s pieces` }).getByRole('listitem')).toHaveCount(held.length);
  const lead = (col % 3) + 1;
  await page.getByRole('button', { name: new RegExp(`^Mouse ${lead}\\b`) }).click();
  await page.getByTestId('crew-element').filter({ hasText: /^Ember/ }).click();
  const crew = ['Plain', 'Plain', 'Plain'];
  crew[lead - 1] = 'Ember';
  await expect(page.getByTestId('crew-summary')).toHaveText(`Your crew: ${crew[0]}, ${crew[1]} and ${crew[2]}`);
  await expect(page.locator('[data-testid="crew-slot"]').nth(lead - 1)).toHaveAttribute('data-element', 'ember');
  await page.getByRole('button', { name: 'Pick a route' }).click();

  const stageCells = page.locator('[data-testid="raid-stage"] button[data-col]');
  await expect(stageCells).toHaveCount(28, { timeout: 60_000 });
  await expect(page.getByTestId('route-crew')).toContainText(`${crew[0]}, ${crew[1]} and ${crew[2]}`);
  for (const [c, lane] of route.entries()) await page.locator(`[data-testid="raid-stage"] button[data-col="${c}"][data-lane="${lane}"]`).click();
  await expect(page.getByText('7 of 7 picked')).toBeVisible();
  await expect(page.locator('[data-testid="raid-stage"] button[aria-pressed="true"]')).toHaveCount(7);
  await page.getByRole('button', { name: 'Launch raid · 1 energy' }).click();
  await expect(page.getByTestId('raid-stepper')).toBeVisible();

  // The replay reaches the planned fork and plays the matchup (the log narrates each beat as it starts).
  const skip = page.getByRole('button', { name: 'Skip', exact: true });
  await expect(skip).toBeEnabled({ timeout: 30_000 });
  const guard = PIECE[piece.kind as Exclude<Kind, 'empty'>].guard;
  const said = meet === 'counter' ? 'countered!' : guard ? 'an? \\w+ guard pounced! .*double damage' : 'weak hit!';
  const beat = new RegExp(`^Fork ${col + 1}, lane ${piece.lane + 1}: ${said}`);
  await expect(page.getByTestId('replay-log').getByRole('listitem').filter({ hasText: beat })).toHaveCount(1, { timeout: 120_000 });
  await page.screenshot({ path: shot('M5-smoke-replay') });
  const result = page.getByTestId('result-card');
  await expect
    .poll(
      async () => {
        if (await result.isVisible()) return true;
        if (await skip.isEnabled().catch(() => false)) await skip.press('Enter', { timeout: 3_000 }).catch(() => undefined);
        return result.isVisible();
      },
      { timeout: 60_000, intervals: [1_000] },
    )
    .toBe(true);
  await expect(page.getByTestId('result-matchups')).toContainText(meet === 'counter' ? /Your crew countered/ : /weak hit stung double/i);
  await page.screenshot({ path: shot('M5-smoke-result'), fullPage: true });
  await page.getByRole('button', { name: 'Find another target' }).click();
  await expect(camp.getByRole('button')).toHaveText('Cleared today');

  // 6. Upgrade: start one, skip time until the builder finishes.
  await page.getByRole('link', { name: 'Upgrades' }).click();
  await expect(page).toHaveURL(/\/upgrades$/);
  await page.getByRole('button', { name: 'Upgrade' }).first().click();
  await expect(page.getByTestId('builder')).toContainText(/Building/);
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: '+1h' }).click();
  await expect(page.getByTestId('builder')).not.toContainText(/Building/);

  // 7. Sleep 8h: a rival raids the sealed burrow while you're offline; read the report.
  await page.getByRole('button', { name: 'Sleep 8h' }).click();
  await expect(page.getByTestId('raid-notice')).toBeVisible();
  await page.getByTestId('raid-notice').getByRole('link').click();
  await expect(page).toHaveURL(/\/burrow$/);
  const report = page.getByTestId('report-card');
  await expect(report).toBeVisible();
  // The report names the attacker's crew and the manifest of the layout that defended (the one sealed above).
  await expect(report.getByTestId('report-crew').getByRole('listitem')).toHaveCount(3);
  const defended = report.getByTestId('report-manifest').getByRole('list', { name: 'Layout 1 manifest' });
  await expect(defended.locator('[data-kind="spike"]')).toContainText('×1');
  await expect(defended.locator('[data-kind="grate"]')).toContainText('×1');
  await expect(defended.getByRole('listitem')).toHaveCount(2);

  // Every demo step ticked on the home page, and the log has the calls.
  await page.getByRole('link', { name: 'Squeakeasy home' }).click();
  await expect(checklist.locator('li[data-done]')).toHaveCount(5);
  await page.screenshot({ path: shot('M5-smoke-home-done'), fullPage: true });
  await page.getByRole('link', { name: 'Chain log' }).click();
  const log = page.getByTestId('chain-log');
  for (const call of ['rig(', 'toVault(', 'raid(Bandit camp', 'startUpgrade(', 'finishUpgrade(', 'raid(you, encRoute) by']) {
    await expect(log).toContainText(call);
  }

  expect(problems, 'console errors/warnings').toEqual([]);
});
