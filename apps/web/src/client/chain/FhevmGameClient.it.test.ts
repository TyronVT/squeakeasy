// Integration: the real FhevmGameClient against a local Hardhat FHEVM node.
// Run: pnpm --filter @squeakeasy/contracts node   (terminal 1)
//      pnpm --filter @squeakeasy/contracts deploy:local
//      CHAIN_IT=1 NEXT_PUBLIC_CHAIN_MODE=fhevm pnpm vitest run src/client/chain/FhevmGameClient.it.test.ts
import { describe, expect, it } from 'vitest';
import { packColumns } from '@squeakeasy/rules';
import { manifestOf, type Lane } from '@squeakeasy/rules/v2';
import { PLAIN_CREW } from '../GameClient';
import { layoutFromLanes } from '../layouts';
import { FhevmGameClient } from './FhevmGameClient';

describe.skipIf(!process.env.CHAIN_IT)('FhevmGameClient on a local chain', () => {
  it('plays the whole loop: register, seal, bank, raid, sleep → raided, upgrade, log', async () => {
    const c = new FhevmGameClient();
    let s = await c.connect('dev');
    expect(['ready', 'unregistered']).toContain(s.status);
    if (s.status === 'unregistered') {
      const r = await c.registerPlayer('tester');
      expect(r.error).toBeUndefined();
      s = c.session();
    }
    expect(s.status).toBe('ready');

    let st = await c.getState();
    expect(st.deck).toHaveLength(3);
    expect(st.storeCap).toBe(2000);

    // Seal a layout and read it back (owner decrypts their own deck).
    // P4 bridge: the v1 contract seals one spike per fork (see CHAIN_V2_PENDING).
    const layout = layoutFromLanes([0, 1, 2, 3, 0, 1, 2] as Lane[]);
    expect((await c.sealLayout(0, layout, manifestOf(layout))).ok).toBe(true);
    st = await c.getState();
    expect(st.deck[0]).toEqual({ layout, manifest: manifestOf(layout), saved: true });
    expect(st.checklist.rig).toBe(true);

    // Bank to the vault.
    const vault0 = st.vault;
    expect((await c.bank('toVault', 100)).ok).toBe(true);
    st = await c.getState();
    expect(st.vault).toBe(vault0 + 100);

    // Raid a bandit camp (draws today's camps first if needed).
    const camp = (await c.listTargets()).find((t) => t.kind === 'camp' && !t.cleared)!;
    expect(camp).toBeTruthy();
    const stages: string[] = [];
    const res = await c.raid(camp.id, [1, 1, 1, 1, 1, 1, 1] as Lane[], PLAIN_CREW, (x) => stages.push(x));
    expect(stages).toEqual(['encrypting', 'submitted', 'computing', 'decrypting', 'done']);
    expect(res.outcome.hpAfter).toHaveLength(6);
    expect(res.outcome.stars).toBeGreaterThanOrEqual(0);
    const intel = await c.getIntel(camp.id);
    for (const d of intel) expect(d.lane).toBe(1);

    // Sleep 8h: a dev rival raids us; the report decrypts as the defender.
    const report = await c.sleep();
    expect(report).not.toBeNull();
    expect(report!.layout.forks).toHaveLength(6);
    expect(packColumns(report!.route)).toBeGreaterThanOrEqual(0);
    st = await c.getState();
    expect(st.reportUnseen).toBe(true);
    expect(st.checklist.raided).toBe(true);

    // Upgrade: two transactions (start + confirm the public "paid" bit), then time passes.
    const up = await c.startUpgrade('cap');
    expect(up.error).toBeUndefined();
    st = await c.getState();
    expect(st.builder?.key).toBe('cap');
    await c.advanceTime(91);
    st = await c.getState();
    expect(st.builder).toBeNull();
    expect(st.levels.cap).toBe(1);

    const log = await c.getLog();
    const calls = log.map((e) => e.call).join('\n');
    for (const want of ['rig(0', 'bank(toVault', 'raidCamp(', 'startUpgrade(cap)', 'confirmUpgrade(']) expect(calls).toContain(want);
  }, 180_000);
});
