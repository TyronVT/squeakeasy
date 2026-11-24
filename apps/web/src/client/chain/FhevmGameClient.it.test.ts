// Integration: the real FhevmGameClient against SqueakeasyGameV2 on a local Hardhat FHEVM node.
// Run: pnpm --filter @squeakeasy/contracts node   (terminal 1)
//      pnpm --filter @squeakeasy/contracts deploy:local   (a fresh deployment for every run)
//      cd apps/web && CHAIN_IT=1 NEXT_PUBLIC_CHAIN_MODE=fhevm pnpm vitest run src/client/chain/FhevmGameClient.it.test.ts
import { describe, expect, it } from 'vitest';
import type { ZamaSDK } from '@zama-fhe/sdk';
import {
  answerSniff,
  effectiveLayout,
  emptyManifest,
  manifestOf,
  resolveRaid,
  unpackLayout,
  unpackRoute,
  type Crew,
  type Lane,
  type Layout,
  type SniffQuestion,
} from '@squeakeasy/rules/v2';
import { CAMP_MANIFESTS, FhevmGameClient } from './FhevmGameClient';

/** Test-only access to the client's local rivals and raw decryption. */
interface Internals {
  rivals: Map<string, { sdk: ZamaSDK }>;
  decrypt(handles: readonly `0x${string}`[], sdk?: ZamaSDK): Promise<Map<string, bigint | boolean>>;
  rival(index: number): Promise<{ sdk: ZamaSDK; account: { address: `0x${string}` } }>;
  events(): Promise<{ eventName: string; args: Record<string, unknown> }[]>;
}

const ROUTE: Lane[] = [1, 1, 1, 1, 1, 1, 1];

describe.skipIf(!process.env.CHAIN_IT)('FhevmGameClient on a local chain (contract v2)', () => {
  it('plays the loop: register, seal, bank, raid a camp, get raided, sniff, revenge, upgrade, log', async () => {
    const c = new FhevmGameClient();
    const inside = c as unknown as Internals;
    let s = await c.connect('dev');
    // Starting levels, whiskers and the nose upgrade below need a burrow dug on a fresh deployment.
    if (s.status === 'ready') throw new Error('This test needs a fresh SqueakeasyGameV2: run deploy:local again first.');
    expect(s.status).toBe('unregistered');
    const reg = await c.registerPlayer('tester');
    expect(reg.error).toBeUndefined();
    s = c.session();
    expect(s.status).toBe('ready');

    let st = await c.getState();
    expect(st.deck).toHaveLength(3);
    expect(st.storeCap).toBe(2000);
    expect(st.whiskersMax).toBe(3);
    expect(st.whiskers).toBe(3);
    expect(st.unlockedKinds).toEqual(['spike', 'grate']);

    // Seal a layout with its manifest, and read it back (the owner decrypts their own deck).
    const layout: Layout = {
      forks: [
        { kind: 'spike', lane: 0 },
        { kind: 'grate', lane: 1 },
        { kind: 'empty', lane: 0 },
        { kind: 'spike', lane: 2 },
        { kind: 'grate', lane: 3 },
        { kind: 'empty', lane: 0 },
      ],
      vault: 2,
    };
    expect(await c.sealLayout(0, layout, manifestOf(layout))).toMatchObject({ ok: true });
    // A layout that does not match its manifest is sealed, but defends (and reads back) as empty forks.
    const cheat: Layout = { ...layout, forks: layout.forks.map((f) => (f.kind === 'empty' ? { kind: 'spike', lane: 1 } : f)) };
    expect(await c.sealLayout(1, cheat, manifestOf(layout))).toMatchObject({ ok: true });
    // Locked pieces are refused before anything is signed.
    const locked = await c.sealLayout(2, { ...layout, forks: [{ kind: 'axe', lane: 0 }, ...layout.forks.slice(1)] }, { ...emptyManifest(), axe: 1, grate: 2, spike: 1 });
    expect(locked).toMatchObject({ ok: false, error: 'That piece is still locked.' });
    st = await c.getState();
    expect(st.deck[0]).toEqual({ layout, manifest: manifestOf(layout), saved: true });
    expect(st.deck[1]).toEqual({ layout: effectiveLayout(cheat, manifestOf(layout)), manifest: manifestOf(layout), saved: true });
    expect(st.deck[1]!.layout.forks.every((f) => f.kind === 'empty')).toBe(true);
    expect(st.checklist.rig).toBe(true);

    // Bank to the vault.
    const vault0 = st.vault;
    expect((await c.bank('toVault', 100)).ok).toBe(true);
    st = await c.getState();
    expect(st.vault).toBe(vault0 + 100);

    // Raid a bandit camp with an ember mouse (drawn at deploy; its manifest is public).
    let targets = await c.listTargets();
    const campIdx = targets.filter((t) => t.kind === 'camp').findIndex((t) => !t.cleared);
    const camp = targets.filter((t) => t.kind === 'camp')[campIdx]!;
    expect(camp).toBeTruthy();
    expect(camp.manifest).toEqual(CAMP_MANIFESTS[campIdx]);
    expect(camp.sniffsLeft).toBe(0);
    await expect(c.raid(camp.id, ROUTE, ['iron', 'plain', 'plain'])).rejects.toThrow('That crew element is still locked.');
    const crew: Crew = ['plain', 'ember', 'plain'];
    const stages: string[] = [];
    const res = await c.raid(camp.id, ROUTE, crew, (x) => stages.push(x));
    expect(stages).toEqual(['encrypting', 'submitted', 'computing', 'decrypting', 'done']);
    expect(res.crew).toEqual(crew);
    expect(res.revenge).toBeUndefined();
    expect(res.outcome.hpStart).toBe(100);
    expect(res.outcome.hpAfter).toHaveLength(6);
    expect(res.outcome.forkEvents).toHaveLength(6);
    expect(res.outcome.stars).toBeGreaterThanOrEqual(0);
    for (const d of await c.getIntel(camp.id)) expect(d.lane).toBe(1);

    // Sleep 8h: a dev rival raids us; the report decrypts as the defender, crew included, with a revenge token.
    const report = await c.sleep();
    expect(report).not.toBeNull();
    expect(report!.layout.forks).toHaveLength(6);
    expect(report!.crew).toHaveLength(3);
    expect(report!.outcome.forkEvents).toHaveLength(6);
    expect(report!.revenge).toMatchObject({ status: 'ready' });
    // The replay data the defender decrypts is the rival's real raid on the layout that defended.
    st = await c.getState();
    expect(report!.autoFilled).toBe(false);
    expect(report!.layout).toEqual(st.deck[report!.slot]!.layout);
    const replay = resolveRaid(report!.route, report!.crew, report!.layout, 0, 0);
    expect(report!.outcome.hpAfter).toEqual(replay.hpAfter);
    expect(report!.outcome.forkEvents).toEqual(replay.forkEvents);
    expect(report!.outcome.vaulted).toBe(replay.vaulted);
    expect(report!.outcome.stars).toBe(replay.stars);
    expect(st.reportUnseen).toBe(true);
    expect(st.checklist.raided).toBe(true);
    const token = st.revenge[0]!;
    expect(token).toMatchObject({ status: 'ready', raidId: st.report!.revenge!.raidId });
    expect(token.minutesLeft).toBeGreaterThan(1000);
    expect(token.minutesLeft).toBeLessThanOrEqual(1440);
    expect(token.expiresAt - token.issuedAt).toBe(1440);
    const rivalId = token.rivalId;

    // Sniff the rival who raided us. The answer matches rules v2 on the seal that defends them next.
    targets = await c.listTargets();
    const rivalCard = targets.find((t) => t.id === rivalId)!;
    expect(rivalCard.kind).toBe('rival');
    expect(rivalCard.sniffsLeft).toBe(2);
    const rival = inside.rivals.get(rivalId as `0x${string}`) ?? [...inside.rivals.entries()].find(([a]) => a.toLowerCase() === rivalId.toLowerCase())![1];
    const rp = await c.readPlayer(rivalId as `0x${string}`);
    const sealHandle = rp.deck[Number(rp.next)] as `0x${string}`;
    const sealVal = Number((await inside.decrypt([sealHandle], rival.sdk)).get(sealHandle.toLowerCase()) ?? 0n);
    const rivalSeal = unpackLayout(sealVal);

    const scout: SniffQuestion = { family: 'scout', lane: 1, from: 0 };
    const a1 = await c.sniff(rivalId, scout);
    expect(a1.question).toEqual(scout);
    expect(a1.answer).toBe(answerSniff(rivalSeal, scout));
    expect(a1.whiskers).toBe(2);
    expect(a1.whiskersNextIn).toBeGreaterThan(0);
    expect(a1.sniffsLeft).toBe(1);
    expect(await c.getSniffs(rivalId)).toEqual([{ question: scout, answer: a1.answer, at: a1.at }]);
    // Only the asker may decrypt the answer: not the defender.
    const sniffLine = (await c.getLog()).find((e) => e.call.startsWith('sniff('))!;
    expect(sniffLine.whoCanDecrypt).toBe('you (only the asker)');
    // The vault question costs both of a seal's sniffs: refused with one left.
    await expect(c.sniff(rivalId, { family: 'vaultUpper' })).rejects.toThrow('Not enough sniffs left on this seal for that one.');
    const scout2: SniffQuestion = { family: 'scout', lane: 3, from: 3 };
    const a2 = await c.sniff(rivalId, scout2);
    expect(a2.answer).toBe(answerSniff(rivalSeal, scout2));
    expect(a2.sniffsLeft).toBe(0);
    expect(a2.whiskers).toBe(1);
    await expect(c.sniff(rivalId, { family: 'scout', lane: 0, from: 0 })).rejects.toThrow('You have sniffed this burrow enough until it reseals.');
    await expect(c.sniff(camp.id, scout)).rejects.toThrow(/Camps keep no seal/);
    expect(await c.getSniffs(rivalId)).toHaveLength(2);
    // The defender (the rival) sees the question in the event, but the ACL refuses them the answer.
    const sniffEvents = (await inside.events()).filter((e) => e.eventName === 'Sniffed');
    const answer = sniffEvents.at(-1)!.args.answer as `0x${string}`;
    await expect(inside.decrypt([answer], rival.sdk)).rejects.toThrow();

    // Revenge: free (no energy), through their shutters, single use. It rotates their deck: a fresh seal.
    st = await c.getState();
    const energy = st.energy;
    const rstages: string[] = [];
    const rev = await c.revenge(token.raidId, ROUTE, crew, (x) => rstages.push(x));
    expect(rstages).toEqual(['encrypting', 'submitted', 'computing', 'decrypting', 'done']);
    expect(rev.revenge).toBe(true);
    expect(rev.crew).toEqual(crew);
    expect(rev.outcome.forkEvents).toHaveLength(6);
    st = await c.getState();
    expect(st.energy).toBe(energy);
    expect(st.revenge.find((t) => t.raidId === token.raidId)).toMatchObject({ status: 'used', minutesLeft: 0 });
    expect(st.revenge.find((t) => t.raidId === token.raidId)!.usedAt).not.toBeNull();
    expect(st.report!.revenge).toMatchObject({ status: 'used' });
    // The other wallet's side: the rival, now the defender, decrypts the revenge raid's replay data and
    // reads the same route, crew and outcome; a third wallet is refused.
    const taken = (await inside.events()).filter((e) => e.eventName === 'RevengeTaken').at(-1)!;
    expect(String(taken.args.tokenRaidId)).toBe(token.raidId);
    const revRaid = await c.readRaid(taken.args.raidId as bigint);
    const revHandles = [...revRaid.hpAfter, revRaid.forkEvent, revRaid.route] as `0x${string}`[];
    const asRival = await inside.decrypt(revHandles, rival.sdk);
    const num = (h: `0x${string}`) => Number(asRival.get(h.toLowerCase()) ?? 0n);
    expect(unpackRoute(num(revRaid.route as `0x${string}`) & 0xfffff)).toEqual({ route: ROUTE, crew });
    expect([...revRaid.hpAfter].map((h) => num(h as `0x${string}`))).toEqual(rev.outcome.hpAfter);
    const outsider = (await Promise.all([inside.rival(1), inside.rival(2)])).find((r) => r.account.address.toLowerCase() !== rivalId.toLowerCase())!;
    await expect(inside.decrypt([revRaid.route as `0x${string}`], outsider.sdk)).rejects.toThrow();
    await expect(c.revenge(token.raidId, ROUTE, crew)).rejects.toThrow('You already took your revenge.');
    await expect(c.revenge('999999', ROUTE, crew)).rejects.toThrow('No revenge on that raid.');
    expect(await c.getSniffs(rivalId)).toEqual([]);
    expect((await c.listTargets()).find((t) => t.id === rivalId)!.sniffsLeft).toBe(2);
    expect((await c.getIntel(rivalId)).every((d) => d.lane === 1)).toBe(true);

    // Upgrade the nose: two transactions (start + confirm the public "paid" bit), then time passes.
    const up = await c.startUpgrade('nose');
    expect(up.error).toBeUndefined();
    st = await c.getState();
    expect(st.builder?.key).toBe('nose');
    await c.advanceTime(61);
    st = await c.getState();
    expect(st.builder).toBeNull();
    expect(st.levels.nose).toBe(1);
    expect(st.whiskersMax).toBe(4);

    const log = await c.getLog();
    const calls = log.map((e) => e.call).join('\n');
    for (const want of ['rig(0', 'rig(1', 'bank(toVault', 'raidCamp(', 'raid(you', 'sniff(', 'revenge(raid #', 'settle(', 'startUpgrade(nose)', 'confirmUpgrade(']) {
      expect(calls).toContain(want);
    }
  }, 600_000);
});
