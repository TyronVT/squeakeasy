import { describe, expect, it } from 'vitest';
import { callKind } from './callKind';

describe('callKind', () => {
  it('splits raids by direction', () => {
    expect(callKind('raid(Bandit camp A, encRoute, proof)')).toBe('raid');
    expect(callKind('raid(you, encRoute) by kaito.eth')).toBe('defend');
    expect(callKind('raid(you) reverted')).toBe('defend');
  });
  it('puts sniffs and revenge raids in your raid lane (P5)', () => {
    expect(callKind('sniff(nyx.eth, 0x06)')).toBe('raid');
    expect(callKind('revenge(r1, encRoute, proof)')).toBe('raid');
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
