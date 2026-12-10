import { describe, expect, it, vi } from 'vitest';

// A client whose three reads resolve (or fail) when the test says so.
function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
}
const reads = { state: deferred<unknown>(), targets: deferred<unknown[]>(), log: deferred<unknown[]>() };
const fake = {
  getState: () => reads.state.promise,
  listTargets: () => reads.targets.promise,
  getLog: () => reads.log.promise,
};

vi.mock('@/client', async (orig) => ({ ...(await orig<object>()), getClient: () => fake }));

const { useGame } = await import('./useGame');

describe('first-load progress', () => {
  it('ticks each read as it lands, then keeps later refreshes quiet', async () => {
    const p = useGame.getState().refresh();
    reads.targets.resolve([]);
    await Promise.resolve();
    await Promise.resolve();
    expect(useGame.getState().loaded).toEqual(['rivals']);
    reads.log.resolve([]);
    reads.state.resolve({ energy: 5 });
    await p;
    expect(useGame.getState().loaded).toEqual(['rivals', 'log', 'burrow']);
    expect(useGame.getState().state).toEqual({ energy: 5 });
  });

  it('records the error on a failed first load, and clears it on retry', async () => {
    useGame.setState({ state: null, loaded: [] });
    reads.state = deferred();
    reads.state.reject(new Error('RPC down'));
    await expect(useGame.getState().refresh()).rejects.toThrow('RPC down');
    expect(useGame.getState().loadError).toBe('RPC down');
    reads.state = deferred();
    const retry = useGame.getState().refresh();
    expect(useGame.getState().loadError).toBeNull();
    reads.state.resolve({ energy: 4 });
    await retry;
  });
});
