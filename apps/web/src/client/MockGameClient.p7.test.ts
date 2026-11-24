// The owner's P7 calls on the mock client: no camp sniffs (Q7), no sniffs through shutters (Q8), only the
// newest revenge token per rival (Q9), and rivals' sniffs on you shown on /burrow (Q11).
import { describe, expect, it } from 'vitest';
import { SHIELD_MIN } from '@squeakeasy/rules';
import { WHISKERS_MAX, type Lane, type RevengeToken, type SniffQuestion } from '@squeakeasy/rules/v2';
import { MockGameClient, STORAGE_KEY, type MockWorld } from './MockGameClient';
import { NO_CAMP_SNIFF, PLAIN_CREW, REVENGE_SUPERSEDED, SHUTTERED_SNIFF, SNIFFED_KEEP_MIN } from './GameClient';

function memStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    m,
  };
}
const mk = (storage = memStorage(), seed = 42) => new MockGameClient({ storage, delay: async () => {}, seed });
const ROUTE = [0, 1, 2, 3, 0, 1, 2] as Lane[];
const SCOUT: SniffQuestion = { family: 'scout', lane: 1, from: 0 };

/** Rewrite the persisted world, then open a new client on it. */
function patched(storage: ReturnType<typeof memStorage>, fn: (w: MockWorld) => void, seed = 42): MockGameClient {
  const w = JSON.parse(storage.getItem(STORAGE_KEY)!) as MockWorld;
  fn(w);
  storage.setItem(STORAGE_KEY, JSON.stringify(w));
  return mk(storage, seed);
}

describe('camps keep no seal to sniff (P7 Q7)', () => {
  it('lists camps as not sniffable and refuses a sniff, spending nothing', async () => {
    const c = mk();
    const camps = (await c.listTargets()).filter((t) => t.kind === 'camp');
    expect(camps).toHaveLength(3);
    for (const camp of camps) {
      expect(camp).toMatchObject({ sniffable: false, sniffsLeft: 0 });
      await expect(c.sniff(camp.id, SCOUT)).rejects.toThrow(NO_CAMP_SNIFF);
      expect(await c.getSniffs(camp.id)).toEqual([]);
    }
    expect((await c.getState()).whiskers).toBe(WHISKERS_MAX);
    expect((await c.getLog()).some((e) => e.call.startsWith('sniff('))).toBe(false);
  });
});

describe('shutters stop sniffs (P7 Q8)', () => {
  it('refuses a sniff while the rival’s shutters are down, even holding a revenge, and allows it once they lift', async () => {
    const c = mk();
    const tok = (await c.simulateIncomingRaid())!.revenge!;
    await c.raid(tok.rivalId, ROUTE, PLAIN_CREW); // their shutters drop
    const before = await c.getState();
    await expect(c.sniff(tok.rivalId, SCOUT)).rejects.toThrow(SHUTTERED_SNIFF);
    const after = await c.getState();
    expect(after.whiskers).toBe(before.whiskers);
    expect(after.revenge[0]!.status).toBe('ready'); // the revenge raid itself still goes through shutters
    expect(await c.getSniffs(tok.rivalId)).toEqual([]);
    await c.advanceTime(SHIELD_MIN);
    await expect(c.sniff(tok.rivalId, SCOUT)).resolves.toMatchObject({ question: SCOUT });
  });

  it('a shuttered target still lists its shutters, so the UI can say why', async () => {
    const c = mk();
    const rival = (await c.listTargets()).find((t) => t.kind === 'rival')!;
    await c.raid(rival.id, ROUTE, PLAIN_CREW);
    const t = (await c.listTargets()).find((x) => x.id === rival.id)!;
    expect(t.shieldUntil).toBeGreaterThan((await c.getState()).now);
  });
});

describe('only the newest revenge token per rival counts (P7 Q9)', () => {
  it('a newer raid by the same rival replaces the older token', async () => {
    const c = mk();
    const first = (await c.simulateIncomingRaid())!;
    const firstTok = first.revenge!;
    // Get raided until that rival comes back (shutters lift between raids).
    let again = null;
    for (let i = 0; i < 40 && !again; i++) {
      await c.advanceTime(SHIELD_MIN);
      const r = (await c.simulateIncomingRaid())!;
      if (r.revenge!.rivalId === firstTok.rivalId) again = r;
    }
    expect(again, 'the same rival raided twice').not.toBeNull();
    const s = await c.getState();
    const fromRival = s.revenge.filter((t) => t.rivalId === firstTok.rivalId);
    expect(fromRival).toHaveLength(1);
    expect(fromRival[0]!.raidId).toBe(again!.revenge!.raidId);
    // Every rival appears once at most.
    expect(new Set(s.revenge.map((t) => t.rivalId)).size).toBe(s.revenge.length);
    // The replaced token is refused with the rules' reason, as the contract does (`RevengeSuperseded`).
    await expect(c.revenge(firstTok.raidId, ROUTE, PLAIN_CREW)).rejects.toThrow(REVENGE_SUPERSEDED);
    await expect(c.revenge(again!.revenge!.raidId, ROUTE, PLAIN_CREW)).resolves.toMatchObject({ revenge: true });
  });

  it('a replaced token stays replaced, not "cold", in the contract’s order, while the newer one works', async () => {
    const storage = memStorage();
    mk(storage);
    const c = patched(storage, (w) => {
      const tok = (raidId: string, issuedAt: number): RevengeToken<string> => ({ raidId, holder: 'you', rival: 'p1', issuedAt, usedAt: null });
      // r1 is long expired as well as replaced; r2 is fresh.
      w.revenge = [tok('r2', w.t - 5), tok('r1', w.t - 1500)];
    });
    await expect(c.revenge('r1', ROUTE, PLAIN_CREW)).rejects.toThrow(REVENGE_SUPERSEDED);
    expect((await c.getState()).revenge.map((t) => t.raidId)).toEqual(['r2']);
    await expect(c.revenge('r2', ROUTE, PLAIN_CREW)).resolves.toMatchObject({ revenge: true });
    // A used token says so first.
    await expect(c.revenge('r2', ROUTE, PLAIN_CREW)).rejects.toThrow('You already took your revenge.');
  });

  it('an older save holding two tokens from one rival keeps only the newest', async () => {
    const storage = memStorage();
    mk(storage);
    const c = patched(storage, (w) => {
      const tok = (raidId: string, issuedAt: number): RevengeToken<string> => ({ raidId, holder: 'you', rival: 'p1', issuedAt, usedAt: null });
      w.revenge = [tok('r2', w.t), tok('r1', w.t - 10)];
    });
    const s = await c.getState();
    expect(s.revenge.map((t) => t.raidId)).toEqual(['r2']);
    expect(REVENGE_SUPERSEDED).toMatch(/newer grudge/);
  });
});

describe('rivals sniff you, and /burrow hears about it (P7 Q11)', () => {
  it('the first raid on you comes after a sniff: question, asker, slot and time, never the answer', async () => {
    const c = mk();
    const slot = (await c.getState()).nextSlot;
    const r = (await c.simulateIncomingRaid())!;
    const s = await c.getState();
    expect(s.sniffsOnYou.length).toBeGreaterThan(0);
    for (const sn of s.sniffsOnYou) {
      expect(Object.keys(sn).sort()).toEqual(['at', 'byId', 'byName', 'question', 'slot']);
      expect(sn).toMatchObject({ byName: r.attacker, slot, at: s.now });
      expect(['scout', 'vaultUpper']).toContain(sn.question.family);
    }
    const lines = (await c.getLog()).filter((e) => e.call.startsWith('sniff(you,'));
    expect(lines).toHaveLength(s.sniffsOnYou.length);
    for (const l of lines) {
      expect(l.call).toMatch(new RegExp(`^sniff\\(you, 0x[0-9a-f]{2}\\) by ${r.attacker.replace('.', '\\.')}$`));
      expect(l.publicData).toContain('the question is public');
      expect(l.whoCanDecrypt).toBe(`${r.attacker} (only the asker)`);
    }
    // The raid's own line is still the newest.
    expect((await c.getLog())[0]!.call).toMatch(/^raid\(you/);
  });

  it('nobody sniffs a shuttered burrow, and old sniffs drop off after a day', async () => {
    const c = mk();
    await c.simulateIncomingRaid();
    const n = (await c.getState()).sniffsOnYou.length;
    expect(await c.simulateIncomingRaid()).toBeNull(); // your shutters are down
    expect((await c.getState()).sniffsOnYou).toHaveLength(n);
    await c.advanceTime(SNIFFED_KEEP_MIN);
    expect((await c.getState()).sniffsOnYou).toEqual([]);
    expect(c.world.sniffedBy).toEqual([]);
  });

  it('sniffs are occasional after the first raid, and leave the main random stream alone', async () => {
    // Same seed, different side stream: the raids, routes and outcomes come out the same.
    const a = memStorage();
    mk(a, 7);
    const b = memStorage();
    mk(b, 7);
    const ca = mk(a, 7);
    const cb = patched(b, (w) => void (w.srng = 12345), 7);
    for (let i = 0; i < 12; i++) {
      const ra = await ca.simulateIncomingRaid();
      const rb = await cb.simulateIncomingRaid();
      expect(rb).toEqual(ra);
      await ca.advanceTime(SHIELD_MIN);
      await cb.advanceTime(SHIELD_MIN);
    }
    // Some raids come with a sniff (the first always does), not every one.
    const log = await ca.getLog();
    const raids = log.filter((e) => e.call.startsWith('raid(you')).length;
    const askedBeforeRaid = new Set(log.filter((e) => e.call.startsWith('sniff(you')).map((e) => e.at)).size;
    expect(raids).toBe(12);
    expect(askedBeforeRaid).toBeGreaterThan(1);
    expect(askedBeforeRaid).toBeLessThan(raids);
  });

  it('a P5 save without the side stream or sniffs on you is migrated', async () => {
    const storage = memStorage();
    mk(storage);
    const c = patched(storage, (w) => {
      const o = w as unknown as Record<string, unknown>;
      delete o.srng;
      delete o.sniffedBy;
    });
    expect((await c.getState()).sniffsOnYou).toEqual([]);
    expect(typeof c.world.srng).toBe('number');
    await expect(c.simulateIncomingRaid()).resolves.toBeTruthy();
  });
});
