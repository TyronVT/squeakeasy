// P5 (docs/PIVOT.md §2.5, §2.6, §2.9): sniffs, whiskers and revenge raids on the mock client.
import { describe, expect, it } from 'vitest';
import {
  answerSniff,
  effectiveLayout,
  manifestOf,
  REVENGE_TTL_MIN,
  SNIFFS_PER_SEAL,
  WHISKER_REGEN_MIN,
  WHISKERS_MAX,
  whiskerCap,
  whiskersAt,
  type Lane,
  type SniffQuestion,
  type WhiskerState,
} from '@squeakeasy/rules/v2';
import { FAULT_KEY, MockGameClient, RAID_FAULT_MESSAGE, STORAGE_KEY, type MockWorld } from './MockGameClient';
import { PLAIN_CREW } from './GameClient';
import { randomRig } from './layouts';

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
const ROUTE = [0, 1, 2, 3, 0, 1, 2] as Lane[];
const scout = (lane: number, from: 0 | 3 = 0): SniffQuestion => ({ family: 'scout', lane: lane as Lane, from });
const VAULT: SniffQuestion = { family: 'vaultUpper' };

/** mulberry32, for the property test's layouts. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function rival(c: MockGameClient, name = 'nyx.eth') {
  return (await c.listTargets()).find((t) => t.name === name)!;
}

describe('MockGameClient sniffs and whiskers (P5)', () => {
  it('starts with a full set of whiskers and two sniffs per target', async () => {
    const c = mk();
    const s = await c.getState();
    expect(s).toMatchObject({ whiskers: WHISKERS_MAX, whiskersMax: WHISKERS_MAX, whiskersNextIn: null, revenge: [], sniffsOnYou: [] });
    for (const t of await c.listTargets()) {
      // Camps keep no seal to sniff (P7 open question 7).
      if (t.kind === 'camp') expect(t).toMatchObject({ sniffsLeft: 0, sniffable: false });
      else expect(t.sniffsLeft).toBe(SNIFFS_PER_SEAL);
    }
    expect(await c.getSniffs((await rival(c)).id)).toEqual([]);
  });

  it('answers from the layout that defends next, and only the asker gets the answer', async () => {
    const c = mk();
    const t = await rival(c);
    const w = c.world;
    const rt = w.targets.find((x) => x.id === t.id)!;
    const rig = rt.deck[rt.next]!;
    const q = scout(2, 3);
    const r = await c.sniff(t.id, q);
    expect(r.answer).toBe(answerSniff(effectiveLayout(rig.layout, rig.manifest), q));
    expect(r).toMatchObject({ question: q, whiskers: WHISKERS_MAX - 1, sniffsLeft: SNIFFS_PER_SEAL - 1, at: w.t });
    expect(await c.getSniffs(t.id)).toEqual([{ question: q, answer: r.answer, at: w.t }]);
    expect((await rival(c)).sniffsLeft).toBe(SNIFFS_PER_SEAL - 1);
    const log = (await c.getLog())[0]!;
    expect(log.call).toMatch(/^sniff\(nyx\.eth, 0x[0-9a-f]{2}\)$/);
    expect(log.publicData).toContain('Scout lane 3 through F4–F6?');
    expect(log.whoCanDecrypt).toMatch(/only the asker/);
    expect(log.encrypted).toContain(r.handle);
  });

  it('the vault question costs two whiskers and both of the seal’s sniffs', async () => {
    const c = mk();
    const t = await rival(c);
    const r = await c.sniff(t.id, VAULT);
    expect(r.answer === 0 || r.answer === 1).toBe(true);
    expect(r).toMatchObject({ whiskers: WHISKERS_MAX - 2, sniffsLeft: 0 });
    await expect(c.sniff(t.id, scout(0))).rejects.toThrow(/sniffed this burrow enough/);
    expect((await c.getState()).whiskers).toBe(WHISKERS_MAX - 2);
  });

  it('refuses past the seal’s limit and when whiskers run out, spending nothing', async () => {
    const c = mk();
    const a = await rival(c);
    const b = await rival(c, 'tala.base');
    await c.sniff(a.id, scout(0));
    await expect(c.sniff(a.id, VAULT)).rejects.toThrow(/Not enough sniffs left/);
    await c.sniff(a.id, scout(1, 3));
    await expect(c.sniff(a.id, scout(2))).rejects.toThrow(/sniffed this burrow enough/);
    expect((await c.getState()).whiskers).toBe(1);
    await expect(c.sniff(b.id, VAULT)).rejects.toThrow(/takes 2 whiskers/);
    await c.sniff(b.id, scout(3));
    await expect(c.sniff(b.id, scout(0, 3))).rejects.toThrow(/Out of whiskers/);
    const s = await c.getState();
    expect(s.whiskers).toBe(0);
    expect(s.whiskersNextIn).toBe(WHISKER_REGEN_MIN);
    await expect(c.sniff(b.id, { family: 'scout', lane: 7, from: 1 } as never)).rejects.toThrow(/nowhere to go/);
  });

  it('whiskers grow back one per regen period in game time, up to the cap', async () => {
    const c = mk();
    const t = await rival(c);
    await c.sniff(t.id, VAULT); // 3 → 1, regen clock starts now
    await c.advanceTime(WHISKER_REGEN_MIN - 1);
    let s = await c.getState();
    expect([s.whiskers, s.whiskersNextIn]).toEqual([1, 1]);
    await c.advanceTime(1);
    s = await c.getState();
    expect([s.whiskers, s.whiskersNextIn]).toEqual([2, WHISKER_REGEN_MIN]);
    await c.advanceTime(10 * WHISKER_REGEN_MIN);
    s = await c.getState();
    expect([s.whiskers, s.whiskersNextIn]).toEqual([WHISKERS_MAX, null]);
  });

  it('the nose upgrade raises the cap, and the extra whisker grows in', async () => {
    const c = mk();
    await c.advanceTime(600); // gold for the upgrade
    expect((await c.startUpgrade('nose')).ok).toBe(true);
    await c.advanceTime(60);
    const s = await c.getState();
    expect(s.whiskersMax).toBe(WHISKERS_MAX + 1);
    // Full since the start, so the clock (kept in phase, like the contract's) has already grown the extra one.
    expect([s.whiskers, s.whiskersNextIn]).toEqual([WHISKERS_MAX + 1, null]);
  });

  it('after a nose upgrade whiskers follow rules v2 whiskersAt from the last spend, like the contract', async () => {
    const c = mk();
    const t = await rival(c);
    const t0 = c.world.t;
    await c.sniff(t.id, scout(0)); // 3 → 2 from full: the regen clock starts at t0
    // The contract never settles whiskers when an upgrade finishes; its count at the new cap runs from t0.
    const model: WhiskerState = { whiskers: WHISKERS_MAX - 1, since: t0 };
    await c.advanceTime(250); // whiskers back to the old cap
    expect((await c.startUpgrade('nose')).ok).toBe(true);
    for (const step of [60, 100, WHISKER_REGEN_MIN, WHISKER_REGEN_MIN]) {
      await c.advanceTime(step);
      const s = await c.getState();
      const now = c.world.t;
      const want = whiskersAt(model, now, whiskerCap(1));
      expect([s.whiskers, s.whiskersNextIn], `at +${now - t0}`).toEqual([want.whiskers, want.nextAt === null ? null : want.nextAt - now]);
    }
    expect((await c.getState()).whiskers).toBe(WHISKERS_MAX + 1);
  });

  it('a different seal has its own limit: deck rotation and a rival re-rig reset it', async () => {
    const c = mk();
    const t = await rival(c);
    await c.sniff(t.id, scout(0));
    await c.sniff(t.id, scout(1));
    expect((await rival(c)).sniffsLeft).toBe(0);
    // Raiding rotates their deck: the next layout is another seal, with nothing asked yet.
    let w = c.world;
    let rt = w.targets.find((x) => x.id === t.id)!;
    let slot = rt.next;
    let sealBefore = rt.deck[slot]!.seal;
    await c.raid(t.id, ROUTE, PLAIN_CREW);
    expect((await rival(c)).sniffsLeft).toBe(SNIFFS_PER_SEAL);
    expect(await c.getSniffs(t.id)).toEqual([]);
    // Keep raiding (time lifts their shutters and refills energy) until they re-rig a layout we sniffed.
    let rerigged = false;
    for (let i = 0; i < 30 && !rerigged; i++) {
      if (c.world.targets.find((x) => x.id === t.id)!.deck[slot]!.seal !== sealBefore) {
        rerigged = true;
        break;
      }
      await c.advanceTime(4 * WHISKER_REGEN_MIN);
      if ((await rival(c)).sniffsLeft > 0) await c.sniff(t.id, scout(2));
      w = c.world;
      rt = w.targets.find((x) => x.id === t.id)!;
      slot = rt.next;
      sealBefore = rt.deck[slot]!.seal;
      await c.raid(t.id, ROUTE, PLAIN_CREW);
    }
    expect(rerigged).toBe(true);
    // The re-rigged seal's sniffs are gone; once it defends again, the limit starts over.
    expect(Object.keys(c.world.sniffs)).not.toContain(`${t.id}#${sealBefore}`);
    const rt2 = c.world.targets.find((x) => x.id === t.id)!;
    const fresh = rt2.deck[slot]!.seal;
    expect(fresh).not.toBe(sealBefore);
    expect(Object.keys(c.world.sniffs)).not.toContain(`${t.id}#${fresh}`);
  });

  it('privacy: the receipt and the log depend on the layout only through the answer', async () => {
    const rand = seeded(7);
    const q = scout(1, 0);
    let compared = 0;
    for (let i = 0; i < 400 && compared < 25; i++) {
      const a = randomRig(rand, { kinds: 3, budget: 3 }, 'random');
      const b = randomRig(rand, { kinds: 3, budget: 3 }, 'random');
      if (answerSniff(a.layout, q) !== answerSniff(b.layout, q)) continue;
      const ask = async (layout: typeof a.layout) => {
        const storage = memStorage();
        const base = mk(storage);
        const w = JSON.parse(storage.getItem(STORAGE_KEY)!) as MockWorld;
        const t = w.targets.find((x) => x.name === 'nyx.eth')!;
        t.deck[t.next] = { ...t.deck[t.next]!, layout, manifest: manifestOf(layout) };
        storage.setItem(STORAGE_KEY, JSON.stringify(w));
        void base;
        const c = mk(storage);
        const receipt = await c.sniff(t.id, q);
        return { receipt, log: (await c.getLog())[0], sniffs: await c.getSniffs(t.id) };
      };
      expect(await ask(a.layout)).toEqual(await ask(b.layout));
      compared++;
    }
    expect(compared).toBe(25);
  });

  it('privacy: the log line and the answer handle do not depend on the answer at all', async () => {
    const rand = seeded(11);
    const q = scout(2, 3);
    let compared = 0;
    for (let i = 0; i < 400 && compared < 10; i++) {
      const a = randomRig(rand, { kinds: 3, budget: 3 }, 'random');
      const b = randomRig(rand, { kinds: 3, budget: 3 }, 'random');
      if (answerSniff(a.layout, q) === answerSniff(b.layout, q)) continue;
      const ask = async (layout: typeof a.layout) => {
        const storage = memStorage();
        mk(storage);
        const w = JSON.parse(storage.getItem(STORAGE_KEY)!) as MockWorld;
        const t = w.targets.find((x) => x.name === 'nyx.eth')!;
        t.deck[t.next] = { ...t.deck[t.next]!, layout, manifest: manifestOf(layout) };
        storage.setItem(STORAGE_KEY, JSON.stringify(w));
        const c = mk(storage);
        const receipt = await c.sniff(t.id, q);
        return { handle: receipt.handle, log: (await c.getLog())[0] };
      };
      expect(await ask(a.layout)).toEqual(await ask(b.layout));
      compared++;
    }
    expect(compared).toBe(10);
  });

  it('a layout that does not match its manifest defends nothing, and sniffs read it as empty', async () => {
    const storage = memStorage();
    mk(storage);
    const w = JSON.parse(storage.getItem(STORAGE_KEY)!) as MockWorld;
    const t = w.targets.find((x) => x.name === 'nyx.eth')!;
    const rig = t.deck[t.next]!;
    // Every fork holds something on lane 0, but the manifest claims one piece fewer.
    rig.layout = { forks: Array.from({ length: 6 }, () => ({ kind: 'spike' as const, lane: 0 as Lane })), vault: 0 };
    rig.manifest = { ...manifestOf(rig.layout), spike: 5 };
    storage.setItem(STORAGE_KEY, JSON.stringify(w));
    const c = mk(storage);
    expect((await c.sniff(t.id, scout(0))).answer).toBe(0);
  });
});

describe('MockGameClient revenge raids (P5)', () => {
  it('a rival raid on you issues one token against that rival, valid for a day', async () => {
    const c = mk();
    const r = (await c.simulateIncomingRaid())!;
    const targets = await c.listTargets();
    const attacker = targets.find((t) => t.name === r.attacker)!;
    expect(attacker.kind).toBe('rival');
    expect(r.revenge).toMatchObject({ rivalId: attacker.id, rivalName: r.attacker, status: 'ready', minutesLeft: REVENGE_TTL_MIN, usedAt: null });
    const s = await c.getState();
    expect(s.revenge).toHaveLength(1);
    expect(s.report!.revenge).toEqual(s.revenge[0]);
    expect((await c.getLog())[0]!.publicData).toContain('revenge token');
  });

  it('costs no energy, ignores shutters, and is single use', async () => {
    const c = mk();
    const r = (await c.simulateIncomingRaid())!;
    const tok = r.revenge!;
    // Raid them first so their shutters are down: a normal raid is refused now.
    await c.raid(tok.rivalId, ROUTE, PLAIN_CREW);
    await expect(c.raid(tok.rivalId, ROUTE, PLAIN_CREW)).rejects.toThrow(/shutters/);
    const before = await c.getState();
    const res = await c.revenge(tok.raidId, ROUTE, ['ember', 'plain', 'plain']);
    expect(res.revenge).toBe(true);
    expect(res.crew).toEqual(['ember', 'plain', 'plain']);
    const after = await c.getState();
    expect(after.energy).toBe(before.energy);
    expect(after.revenge[0]).toMatchObject({ raidId: tok.raidId, status: 'used', usedAt: after.now, minutesLeft: 0 });
    expect(after.report!.revenge!.status).toBe('used');
    expect((await c.getLog())[0]!.call).toBe(`revenge(${tok.raidId}, encRoute, proof)`);
    await expect(c.revenge(tok.raidId, ROUTE, PLAIN_CREW)).rejects.toThrow(/already took your revenge/);
  });

  it('works with no energy left', async () => {
    const c = mk();
    const r = (await c.simulateIncomingRaid())!;
    const targets = await c.listTargets();
    for (const t of targets.filter((x) => x.kind === 'camp')) await c.raid(t.id, ROUTE, PLAIN_CREW);
    for (const t of targets.filter((x) => x.kind === 'rival' && x.id !== r.revenge!.rivalId)) await c.raid(t.id, ROUTE, PLAIN_CREW);
    expect((await c.getState()).energy).toBe(0);
    await expect(c.revenge(r.revenge!.raidId, ROUTE, PLAIN_CREW)).resolves.toMatchObject({ revenge: true });
  });

  it('expires after a day of game time', async () => {
    const c = mk();
    const tok = (await c.simulateIncomingRaid())!.revenge!;
    await c.advanceTime(REVENGE_TTL_MIN - 1);
    expect((await c.getState()).revenge[0]).toMatchObject({ status: 'ready', minutesLeft: 1 });
    await c.advanceTime(1);
    expect((await c.getState()).revenge[0]).toMatchObject({ status: 'expired', minutesLeft: 0 });
    const before = await c.getState();
    await expect(c.revenge(tok.raidId, ROUTE, PLAIN_CREW)).rejects.toThrow(/gone cold/);
    expect((await c.getState()).energy).toBe(before.energy);
  });

  it('a reverted revenge raid keeps the token', async () => {
    const storage = memStorage();
    const c = mk(storage);
    const tok = (await c.simulateIncomingRaid())!.revenge!;
    storage.setItem(FAULT_KEY, 'raid');
    await expect(c.revenge(tok.raidId, ROUTE, PLAIN_CREW)).rejects.toThrow(RAID_FAULT_MESSAGE);
    expect((await c.getState()).revenge[0]!.status).toBe('ready');
    await expect(c.revenge(tok.raidId, ROUTE, PLAIN_CREW)).resolves.toMatchObject({ revenge: true });
  });

  it('refuses an unknown raid id and a locked crew element', async () => {
    const c = mk();
    await expect(c.revenge('r99', ROUTE, PLAIN_CREW)).rejects.toThrow(/No revenge/);
    const tok = (await c.simulateIncomingRaid())!.revenge!;
    await expect(c.revenge(tok.raidId, ROUTE, ['frost', 'plain', 'plain'])).rejects.toThrow(/locked/);
    expect((await c.getState()).revenge[0]!.status).toBe('ready');
  });

  it('old tokens drop off a day after they stop working', async () => {
    const c = mk();
    await c.simulateIncomingRaid();
    await c.advanceTime(REVENGE_TTL_MIN + 24 * 60 + 1);
    // The latest report's token stays (the report still shows it), even when cold.
    expect((await c.getState()).revenge).toHaveLength(1);
    await c.simulateIncomingRaid();
    const s = await c.getState();
    expect(s.revenge).toHaveLength(1);
    expect(s.revenge[0]!.status).toBe('ready');
  });

  it('a P4 save (no whiskers, sniffs or revenge yet) is migrated, not dropped', async () => {
    const storage = memStorage();
    mk(storage);
    const w = JSON.parse(storage.getItem(STORAGE_KEY)!) as Record<string, unknown> & { targets: { deck: Record<string, unknown>[] }[] };
    for (const k of ['whisk', 'sniffs', 'revenge', 'reportRaidId', 'raidSeq', 'sealSeq']) delete w[k];
    for (const t of w.targets) for (const r of t.deck) delete r.seal;
    w.store = 777;
    storage.setItem(STORAGE_KEY, JSON.stringify(w));
    const c = mk(storage);
    const s = await c.getState();
    expect(s.store).toBe(777);
    expect([s.whiskers, s.revenge]).toEqual([WHISKERS_MAX, []]);
    const seals = c.world.targets.flatMap((t) => t.deck.map((r) => r.seal));
    expect(new Set(seals).size).toBe(seals.length);
    await expect(c.sniff((await rival(c)).id, scout(0))).resolves.toBeTruthy();
  });
});
