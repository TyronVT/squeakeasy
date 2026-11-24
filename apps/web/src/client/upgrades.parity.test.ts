// Upgrade costs and times agree across the rules, the mock and the contract (PIVOT §2.7).
// The rules' `UPGRADES` table is the source: this test walks the mock through every level of every
// track and checks what it charges and how long the builder takes; the contract suite checks
// `upgradeMax` / `upgradeCost` / `upgradeMinutes` and the confirmed build timer against the same
// table (packages/contracts/test/SqueakeasyGameV2.ts, "pure rules" and `levelUp`).
import { describe, expect, it } from 'vitest';
import { STORE_CAP } from '@squeakeasy/rules';
import { budgetFor, unlockedElements, unlockedKinds, UPGRADE_KEYS, UPGRADES, whiskerCap, type UpgradeKey } from '@squeakeasy/rules/v2';
import { MockGameClient, STORAGE_KEY } from './MockGameClient';

function memStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    m,
  };
}

/** A fresh mock with plenty of gold in the vault, so cost is the only thing that moves the balance. */
function rich() {
  const storage = memStorage();
  const world = new MockGameClient({ storage, delay: async () => {}, seed: 7 }).world;
  storage.setItem(STORAGE_KEY, JSON.stringify({ ...world, vault: 1_000_000 }));
  return new MockGameClient({ storage, delay: async () => {}, seed: 7 });
}

describe('upgrade parity: mock = rules (= contract, via the contract suite)', () => {
  for (const key of UPGRADE_KEYS) {
    it(`${key}: every level costs and takes what UPGRADES says, then stops at max`, async () => {
      const c = rich();
      const u = UPGRADES[key];
      for (let l = 0; l < u.max; l++) {
        const before = await c.getState();
        expect(before.levels[key]).toBe(l);
        const r = await c.startUpgrade(key);
        expect(r.ok, `${key} ${l}: ${r.error ?? ''}`).toBe(true);
        const s = await c.getState();
        expect(before.store + before.vault - (s.store + s.vault), `${key} ${l} cost`).toBe(u.cost(l));
        expect(s.builder, `${key} ${l} builder`).toEqual({ key, start: s.now, done: s.now + u.minutes(l) });
        await c.advanceTime(u.minutes(l) - 1);
        expect((await c.getState()).levels[key], `${key} ${l} not done a minute early`).toBe(l);
        await c.advanceTime(1);
        expect((await c.getState()).levels[key], `${key} ${l} done on time`).toBe(l + 1);
      }
      const r = await c.startUpgrade(key);
      expect(r.ok).toBe(false);
      expect(r.error).toBe('Maxed out');
    });
  }

  it('the kinds level that unlocks guards costs the mock 1,500 gold (owner’s call, P7 open question 5)', async () => {
    const c = rich();
    for (let l = 0; l < UPGRADES.kinds.max; l++) {
      const before = await c.getState();
      expect((await c.startUpgrade('kinds')).ok).toBe(true);
      const s = await c.getState();
      expect(before.store + before.vault - (s.store + s.vault)).toBe([300, 600, 1500][l]);
      await c.advanceTime(UPGRADES.kinds.minutes(l));
    }
    expect((await c.getState()).unlockedKinds).toContain('guardFrost');
  });

  it('finishing a level changes what the player can do', async () => {
    const c = rich();
    const buy = async (key: UpgradeKey) => {
      const l = (await c.getState()).levels[key];
      expect((await c.startUpgrade(key)).ok).toBe(true);
      await c.advanceTime(UPGRADES[key].minutes(l));
    };
    let s = await c.getState();
    expect(s.unlockedKinds).toEqual(unlockedKinds(0));
    expect(s.crewElements).toEqual(unlockedElements(0));
    expect(s.rigBudget).toBe(budgetFor(0));
    expect(s.whiskersMax).toBe(whiskerCap(0));
    expect(s.deck).toHaveLength(3);
    for (const k of ['kinds', 'crew', 'budget', 'nose', 'slot', 'cap'] as const) await buy(k);
    s = await c.getState();
    expect(s.unlockedKinds).toEqual(unlockedKinds(1));
    expect(s.unlockedKinds).toContain('axe');
    expect(s.crewElements).toContain('iron');
    expect(s.rigBudget).toBe(budgetFor(1));
    expect(s.whiskersMax).toBe(whiskerCap(1));
    expect(s.deck).toHaveLength(4);
    expect(s.storeCap).toBe(STORE_CAP[1]);
  });
});
