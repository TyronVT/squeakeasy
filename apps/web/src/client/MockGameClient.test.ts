import { describe, expect, it } from 'vitest';
import { RERIG_FEE, SHIELD_MIN, STORE_CAP } from '@squeakeasy/rules';
import {
  budgetOf,
  emptyManifest,
  layoutMatches,
  manifestOf,
  manifestProblem,
  PLACED_KINDS,
  RIG_BUDGET,
  type Crew,
  type Lane,
  type Layout,
} from '@squeakeasy/rules/v2';
import { clockLabel, durationLabel, FAULT_KEY, MockGameClient, RAID_FAULT_MESSAGE, STORAGE_KEY } from './MockGameClient';
import { PLAIN_CREW, type RaidStage } from './GameClient';
import { layoutFromLanes } from './layouts';

function memStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    m,
  };
}
const mk = (storage = memStorage()) => new MockGameClient({ storage, delay: async () => {}, seed: 42 });
/** A route, or (via `S`) a layout of spikes on these lanes. */
const L = (...l: number[]) => l as Lane[];
const S = (...l: number[]): Layout => layoutFromLanes(l as Lane[]);
/** Seal a layout with its honest manifest. */
const seal = (c: MockGameClient, slot: number, layout: Layout) => c.sealLayout(slot, layout, manifestOf(layout));

describe('MockGameClient', () => {
  it('starts like the prototype', async () => {
    const c = mk();
    const s = await c.getState();
    expect(s).toMatchObject({ now: 480, store: 600, vault: 400, energy: 5, trophies: 120, league: 'Bronze league', storeCap: 2000 });
    expect(s.deck).toHaveLength(3);
    expect(s.deck.every((d) => !d.saved)).toBe(true);
    expect(s).toMatchObject({ rigBudget: RIG_BUDGET, unlockedKinds: ['spike', 'grate'], crewElements: ['plain', 'ember'] });
    const targets = await c.listTargets();
    expect(targets.filter((t) => t.kind === 'rival').map((t) => t.name)).toEqual(['nyx.eth', 'tala.base', '0xmarites']);
    expect(targets.filter((t) => t.kind === 'camp')).toHaveLength(3);
    expect(clockLabel(s.now)).toBe('Day 1 · 08:00');
  });

  it('persists and resets', async () => {
    const storage = memStorage();
    const a = mk(storage);
    await seal(a, 0, S(0, 1, 2, 3, 0, 1, 2));
    const b = mk(storage);
    expect((await b.getState()).deck[0]!.saved).toBe(true);
    await b.reset();
    expect((await b.getState()).deck[0]!.saved).toBe(false);
    expect(storage.m.has(STORAGE_KEY)).toBe(true);
  });

  it('drops a v1 save and starts a fresh v2 world', async () => {
    const storage = memStorage();
    storage.setItem('squeakeasy.mock.v1', JSON.stringify({ v: 1, store: 1 }));
    storage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, store: 1 }));
    const c = mk(storage);
    expect((await c.getState()).store).toBe(600);
    expect(storage.m.has('squeakeasy.mock.v1')).toBe(false);
    expect(JSON.parse(storage.getItem(STORAGE_KEY)!).v).toBe(2);
  });

  it('every layout in the world is valid for its owner and matches its manifest', async () => {
    const c = mk();
    const w = c.world;
    for (const sl of w.deck) {
      expect(layoutMatches(sl.layout, sl.manifest)).toBe(true);
      expect(manifestProblem(sl.manifest, { kinds: 0, budget: 0 })).toBeNull();
    }
    const kinds = new Set<string>();
    for (const t of w.targets) {
      for (const r of t.deck) {
        expect(layoutMatches(r.layout, r.manifest)).toBe(true);
        expect(manifestProblem(r.manifest, t.levels)).toBeNull();
        expect(budgetOf(r.manifest)).toBeLessThanOrEqual(t.budget);
        for (const k of PLACED_KINDS) if (r.manifest[k] > 0) kinds.add(k);
      }
    }
    // Variety: guards among the rivals, and more than spikes overall.
    expect([...kinds].some((k) => k.startsWith('guard'))).toBe(true);
    expect(kinds.size).toBeGreaterThanOrEqual(4);
    // Target cards show the manifest of the layout that defends next.
    for (const t of await c.listTargets()) {
      const mt = w.targets.find((x) => x.id === t.id)!;
      expect(t.manifest).toEqual(mt.deck[mt.next]!.manifest);
    }
  });

  it('sealing checks the manifest: locked pieces and over-budget fail; a mismatch defends nothing', async () => {
    const c = mk();
    const axe: Layout = { forks: [{ kind: 'axe', lane: 0 }, ...S(0, 0, 0, 0, 0, 0, 0).forks.slice(1)], vault: 0 };
    expect((await seal(c, 0, axe)).error).toMatch(/locked/);
    const big = { ...emptyManifest(), grate: 6 }; // 12 points: fits exactly
    const grates: Layout = { forks: Array.from({ length: 6 }, () => ({ kind: 'grate' as const, lane: 1 as Lane })), vault: 0 };
    expect((await c.sealLayout(0, grates, big)).ok).toBe(true);
    const over = { ...emptyManifest(), grate: 6, spike: 1 };
    expect((await c.sealLayout(1, grates, over)).error).toMatch(/budget|forks/i);
    // A layout that lies about its manifest is accepted (the contract checks it under encryption)…
    const lie = S(0, 0, 0, 0, 0, 0, 0);
    expect((await c.sealLayout(1, lie, { ...emptyManifest(), spike: 1 })).ok).toBe(true);
    expect((await c.getLog())[0]!.publicData).toMatch(/manifest 1 spike/);
  });

  it('survives broken storage', async () => {
    const bad = { getItem: () => '{nope', setItem: () => { throw new Error('full'); }, removeItem: () => {} };
    const c = new MockGameClient({ storage: bad, delay: async () => {} });
    expect((await c.getState()).store).toBe(600);
    expect((await c.bank('toVault', 100)).ok).toBe(true);
  });

  it('sealing is free first, then costs the re-rig fee outside the shutters', async () => {
    const c = mk();
    expect((await seal(c, 0, S(0, 0, 0, 0, 0, 0, 0))).ok).toBe(true);
    expect((await c.getState()).store).toBe(600);
    await seal(c, 0, S(1, 0, 0, 0, 0, 0, 0));
    expect((await c.getState()).store).toBe(600 - RERIG_FEE);
    expect((await seal(c, 3, S(0, 0, 0, 0, 0, 0, 0))).ok).toBe(false); // slot 4 locked
    expect((await c.sealLayout(0, { forks: [], vault: 0 }, emptyManifest())).ok).toBe(false);
    expect((await c.getState()).checklist.rig).toBe(true);
  });

  it('banks with clamping (FHE.select) and the pantry cap', async () => {
    const c = mk();
    await c.bank('toVault', 10_000);
    let s = await c.getState();
    expect([s.store, s.vault]).toEqual([0, 1000]);
    expect(s.checklist.vault).toBe(true);
    expect((await c.bank('toVault', 50)).ok).toBe(false);
    await c.bank('toStore', 300);
    s = await c.getState();
    expect([s.store, s.vault]).toEqual([300, 700]);
  });

  it('time: production to the cap, energy every 120 min, a daily camp refresh', async () => {
    const c = mk();
    const camps0 = (await c.listTargets()).filter((t) => t.kind === 'camp').map((t) => t.id);
    await c.advanceTime(60);
    expect((await c.getState()).store).toBe(720);
    await c.advanceTime(24 * 60);
    const s = await c.getState();
    expect(s.store).toBe(STORE_CAP[0]);
    const camps1 = (await c.listTargets()).filter((t) => t.kind === 'camp').map((t) => t.id);
    expect(camps1).not.toEqual(camps0);
    expect(durationLabel(200)).toBe('3h 20m');
  });

  it('raid: stages in order, energy spent, loot settled, intel only on walked lanes', async () => {
    const c = mk();
    const before = await c.getState();
    const target = (await c.listTargets()).find((t) => t.kind === 'camp')!;
    const stages: RaidStage[] = [];
    const route = L(0, 1, 2, 3, 0, 1, 2);
    const crew: Crew = ['ember', 'plain', 'ember'];
    const r = await c.raid(target.id, route, crew, (s) => stages.push(s));
    expect(stages).toEqual(['encrypting', 'submitted', 'computing', 'decrypting', 'done']);
    expect(r.crew).toEqual(crew);
    expect(r.outcome.forkEvents).toHaveLength(6);
    const s = await c.getState();
    expect(s.energy).toBe(before.energy - 1);
    const loot = r.outcome.storeLoot + r.outcome.vaultLoot;
    expect(s.store + s.vault).toBe(before.store + before.vault + loot);
    expect(r.toStore + r.toVault).toBe(loot);
    const intel = await c.getIntel(target.id);
    for (const d of intel) expect(d.lane).toBe(route[d.col]);
    for (const d of intel) if (d.col < 6) expect(d.kind).toBe(r.outcome.forkEvents[d.col]);
    expect((await c.listTargets()).find((t) => t.id === target.id)!.cleared).toBe(true);
    await expect(c.raid(target.id, route, PLAIN_CREW)).rejects.toThrow(/cleared/);
    expect(s.checklist.raid).toBe(true);
    expect((await c.getLog())[0]!.call).toMatch(/^raid\(Bandit camp/);
  });

  it('the raid fault switch fails one raid mid-transaction and changes nothing', async () => {
    const storage = memStorage();
    const c = mk(storage);
    const before = await c.getState();
    const target = (await c.listTargets()).find((t) => t.kind === 'camp')!;
    const route = L(0, 1, 2, 3, 0, 1, 2);
    storage.setItem(FAULT_KEY, 'raid'); // flipped after load: read live
    const stages: RaidStage[] = [];
    await expect(c.raid(target.id, route, PLAIN_CREW, (s) => stages.push(s))).rejects.toThrow(RAID_FAULT_MESSAGE);
    expect(stages).toEqual(['encrypting', 'submitted']);
    expect(storage.getItem(FAULT_KEY)).toBeNull(); // one-shot
    const after = await c.getState();
    expect([after.energy, after.store, after.vault, after.trophies]).toEqual([before.energy, before.store, before.vault, before.trophies]);
    expect((await c.listTargets()).find((t) => t.id === target.id)!.cleared).toBe(false);
    await expect(c.raid(target.id, route, PLAIN_CREW)).resolves.toBeTruthy(); // the next one goes through
  });

  it('a crew element above your crew level is refused before anything is spent', async () => {
    const c = mk();
    const target = (await c.listTargets()).find((t) => t.kind === 'camp')!;
    await expect(c.raid(target.id, L(0, 0, 0, 0, 0, 0, 0), ['frost', 'plain', 'plain'])).rejects.toThrow(/locked/);
    expect((await c.getState()).energy).toBe(5);
  });

  it('raids need energy', async () => {
    const c = mk();
    const rivals = (await c.listTargets()).filter((t) => t.kind === 'rival');
    const camps = (await c.listTargets()).filter((t) => t.kind === 'camp');
    for (const t of [...rivals, ...camps.slice(0, 2)]) await c.raid(t.id, L(0, 0, 0, 0, 0, 0, 0), PLAIN_CREW);
    expect((await c.getState()).energy).toBe(0);
    await expect(c.raid(camps[2]!.id, L(0, 0, 0, 0, 0, 0, 0), PLAIN_CREW)).rejects.toThrow(/energy/);
  });

  it('incoming raids: report, shutters, deck rotation; blocked while shuttered', async () => {
    const c = mk();
    const r = await c.simulateIncomingRaid();
    expect(r).not.toBeNull();
    expect(r!.autoFilled).toBe(true);
    expect(r!.crew).toHaveLength(3);
    expect(layoutMatches(r!.layout, r!.manifest)).toBe(true);
    expect(manifestProblem(r!.manifest, { kinds: 0, budget: 0 })).toBeNull();
    let s = await c.getState();
    expect(s.shieldUntil).toBe(s.now + SHIELD_MIN);
    expect(s.nextSlot).toBe(1);
    expect(s.reportUnseen).toBe(true);
    expect(s.checklist.raided).toBe(true);
    expect(await c.simulateIncomingRaid()).toBeNull();
    await c.markReportSeen();
    s = await c.getState();
    expect(s.reportUnseen).toBe(false);
    // Shuttered: re-rig is free.
    await seal(c, 0, S(1, 1, 1, 1, 1, 1, 1));
    await seal(c, 0, S(2, 1, 1, 1, 1, 1, 1));
    expect((await c.getState()).store).toBe(s.store);
  });

  it('sleep 8h raids you in the middle and moves the clock 8 hours', async () => {
    const c = mk();
    const r = await c.sleep();
    const s = await c.getState();
    expect(s.now).toBe(480 + 480);
    expect(r?.at).toBe(480 + 180);
  });

  it('upgrades: one builder, cost from pantry then vault, finishes on time', async () => {
    const c = mk();
    expect((await c.startUpgrade('cap')).ok).toBe(true);
    expect((await c.startUpgrade('kinds')).ok).toBe(false); // builder busy
    expect((await c.startUpgrade('hp' as never)).ok).toBe(false); // removed in v2
    let s = await c.getState();
    expect(s.store + s.vault).toBe(1000 - 200);
    await c.advanceTime(89);
    expect((await c.getState()).levels.cap).toBe(0);
    await c.advanceTime(1);
    s = await c.getState();
    expect(s.levels.cap).toBe(1);
    expect(s.storeCap).toBe(STORE_CAP[1]);
    expect(s.checklist.upgrade).toBe(true);
    expect(s.builder).toBeNull();
  });

  it('the slot upgrade unlocks layout 4', async () => {
    const c = mk();
    await c.bank('toStore', 0);
    await c.advanceTime(600); // enough gold for 800
    expect((await c.startUpgrade('slot')).ok).toBe(true);
    await c.advanceTime(180);
    expect((await c.getState()).deck).toHaveLength(4);
    expect((await seal(c, 3, S(0, 0, 0, 0, 0, 0, 0))).ok).toBe(true);
  });

  it('the kinds and crew upgrades unlock pieces and crew elements', async () => {
    const c = mk();
    await c.advanceTime(600);
    expect((await c.startUpgrade('kinds')).ok).toBe(true);
    await c.advanceTime(90);
    expect((await c.getState()).unlockedKinds).toContain('axe');
    const axe: Layout = { forks: [{ kind: 'axe', lane: 2 }, ...S(0, 0, 0, 0, 0, 0, 0).forks.slice(1)], vault: 0 };
    expect((await seal(c, 0, axe)).ok).toBe(true);
    expect((await c.startUpgrade('crew')).ok).toBe(true);
    await c.advanceTime(90);
    expect((await c.getState()).crewElements).toContain('iron');
  });
});
