import { describe, expect, it } from 'vitest';
import { callKind } from './callKind';

describe('callKind', () => {
  it('splits raids by direction', () => {
    expect(callKind('raid(Bandit camp A, encRoute, proof)')).toBe('raid');
    expect(callKind('raid(you, encRoute) by kaito.eth')).toBe('defend');
    expect(callKind('raid(you) reverted')).toBe('defend');
  });
  it('groups the builder calls', () => {
    expect(callKind('startUpgrade(trap)')).toBe('build');
    expect(callKind('finishUpgrade(cap)')).toBe('build');
  });
  it('puts everything else in the burrow lane', () => {
    for (const c of ['createBurrow()', 'rig(0, encLayout, proof)', 'toVault(encAmount, proof)', 'toStore(encAmount, proof)', 'refreshCamps()']) {
      expect(callKind(c)).toBe('burrow');
    }
  });
});
