// Pure helpers of the chain client (no chain needed). The full loop on a local node is in
// FhevmGameClient.it.test.ts (CHAIN_IT=1).
import { describe, expect, it } from 'vitest';
import { budgetFor, budgetOf, manifestProblem, pieceCount, REVENGE_TTL_MIN, UPGRADE_KEYS } from '@squeakeasy/rules/v2';
import { BlockNotFoundError, InvalidParamsRpcError, RpcRequestError } from 'viem';
import { CAMP_MANIFESTS, isHeadLagError, retryHeadLag, revengeClock, settledDeckSize, settledLevels, v2Levels } from './FhevmGameClient';

describe('v2Levels', () => {
  it('reads the contract levels in rules v2 UPGRADE_KEYS order', () => {
    expect(v2Levels([1, 2, 0, 3, 2, 1, 2])).toEqual({ cap: 1, prod: 2, slot: 0, kinds: 3, crew: 2, budget: 1, nose: 2 });
    expect(Object.keys(v2Levels([]))).toEqual(UPGRADE_KEYS);
    expect(Object.values(v2Levels([]))).toEqual(UPGRADE_KEYS.map(() => 0));
  });
});

describe('settledLevels', () => {
  const zero = [0, 0, 0, 0, 0, 0, 0];
  const kinds = UPGRADE_KEYS.indexOf('kinds');
  it('counts a build past its finish time, the way rig, raid and sniff will apply it', () => {
    const building = { levels: zero, builderState: 2, builderKey: kinds, builderDone: 1000n };
    expect(settledLevels(building, 999)).toEqual({ levels: v2Levels(zero), finished: null });
    expect(settledLevels(building, 1000)).toEqual({ levels: { ...v2Levels(zero), kinds: 1 }, finished: 'kinds' });
  });
  it('ignores an idle builder or one still waiting for its paid bit', () => {
    for (const builderState of [0, 1]) {
      expect(settledLevels({ levels: zero, builderState, builderKey: kinds, builderDone: 0n }, 5000).finished).toBeNull();
    }
  });
  it('never goes past the track maximum', () => {
    const maxed = [0, 0, 0, 3, 0, 0, 0];
    expect(settledLevels({ levels: maxed, builderState: 2, builderKey: kinds, builderDone: 10n }, 20).levels.kinds).toBe(3);
  });
});

describe('settledDeckSize', () => {
  it('opens layout 4 as soon as a slot build is due, before the contract applies it', () => {
    const zero = [0, 0, 0, 0, 0, 0, 0];
    const slot = UPGRADE_KEYS.indexOf('slot');
    const due = settledLevels({ levels: zero, builderState: 2, builderKey: slot, builderDone: 10n }, 10).levels;
    expect(settledDeckSize(3, due, 4)).toBe(4);
    expect(settledDeckSize(3, v2Levels(zero), 4)).toBe(3);
  });
  it('trusts the contract when it already counts the slot, and never reads past the view', () => {
    expect(settledDeckSize(4, { slot: 1 }, 4)).toBe(4);
    expect(settledDeckSize(3, { slot: 5 }, 4)).toBe(4);
  });
});

describe('revengeClock', () => {
  const spm = 6;
  const at = 1_000_000;
  it('counts down in whole game minutes, like the contract', () => {
    expect(revengeClock(at, at, spm, false)).toEqual({ status: 'ready', minutesLeft: REVENGE_TTL_MIN });
    expect(revengeClock(at, at + 5, spm, false)).toEqual({ status: 'ready', minutesLeft: REVENGE_TTL_MIN });
    expect(revengeClock(at, at + 6, spm, false)).toEqual({ status: 'ready', minutesLeft: REVENGE_TTL_MIN - 1 });
  });
  it('works at minute 1439 and expires at 1440 (the contract refuses `_minutes(at) >= REVENGE_TTL_MIN`)', () => {
    expect(revengeClock(at, at + (REVENGE_TTL_MIN - 1) * spm, spm, false)).toEqual({ status: 'ready', minutesLeft: 1 });
    expect(revengeClock(at, at + REVENGE_TTL_MIN * spm - 1, spm, false)).toEqual({ status: 'ready', minutesLeft: 1 });
    expect(revengeClock(at, at + REVENGE_TTL_MIN * spm, spm, false)).toEqual({ status: 'expired', minutesLeft: 0 });
  });
  it('a used token is used whatever the time', () => {
    expect(revengeClock(at, at, spm, true)).toEqual({ status: 'used', minutesLeft: 0 });
    expect(revengeClock(at, at + 10 * REVENGE_TTL_MIN * spm, spm, true)).toEqual({ status: 'used', minutesLeft: 0 });
  });
});

describe('CAMP_MANIFESTS', () => {
  it('are three legal manifests that get harder', () => {
    expect(CAMP_MANIFESTS).toHaveLength(3);
    const budgets = CAMP_MANIFESTS.map((m) => budgetOf(m));
    expect(budgets).toEqual([6, 8, 10]);
    for (const m of CAMP_MANIFESTS) {
      expect(pieceCount(m)).toBeLessThanOrEqual(6);
      // Camps may hold any kind (they are contract-run), but stay within the top rig budget.
      expect(manifestProblem(m, { kinds: 3, budget: 3 })).toBeNull();
      expect(budgetOf(m)).toBeLessThanOrEqual(budgetFor(3));
    }
  });
});

describe('retryHeadLag', () => {
  // The exact answer publicnode gave when getLogs reached past a lagging node's head.
  const lag = () =>
    new InvalidParamsRpcError(
      new RpcRequestError({
        body: {},
        url: 'https://ethereum-sepolia-rpc.publicnode.com',
        error: { code: -32602, message: 'block range extends beyond current head block: requested 12205879, head 12205878' },
      }),
    );

  it('spots a lagging node, and nothing else', () => {
    expect(isHeadLagError(lag())).toBe(true);
    expect(isHeadLagError(new BlockNotFoundError({ blockNumber: 5n }))).toBe(true);
    expect(isHeadLagError(new Error('execution reverted'))).toBe(false);
    expect(isHeadLagError('beyond current head')).toBe(false);
  });

  it('retries while the node catches up', async () => {
    let calls = 0;
    const out = await retryHeadLag(async () => {
      if (++calls < 3) throw lag();
      return 'logs';
    }, 6, 0);
    expect(out).toBe('logs');
    expect(calls).toBe(3);
  });

  it('gives up after the last try, and never retries other errors', async () => {
    let calls = 0;
    await expect(retryHeadLag(async () => {
      calls++;
      throw lag();
    }, 3, 0)).rejects.toThrow(/beyond current head/);
    expect(calls).toBe(3);
    calls = 0;
    await expect(retryHeadLag(async () => {
      calls++;
      throw new Error('execution reverted');
    }, 3, 0)).rejects.toThrow('execution reverted');
    expect(calls).toBe(1);
  });
});
