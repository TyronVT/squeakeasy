import { describe, expect, it } from 'vitest';
import { RIG_BUDGET, WHISKERS_MAX } from '@squeakeasy/rules/v2';
import { DEMO_ELEMENT_CYCLE, getDemo, INITIAL_DEMO, reducers, subscribeDemo, updateDemo, type KitDemoState } from './galleryStore';

describe('gallery demo reducers', () => {
  it('fills the budget without passing it, previews a guard, clears', () => {
    let s = INITIAL_DEMO;
    for (let i = 0; i < 10; i++) s = reducers.addPiece(s);
    expect(s.budgetUsed).toBe(RIG_BUDGET);
    s = reducers.togglePreview(s);
    expect(s.budgetPending).toBe(3);
    s = reducers.togglePreview(s);
    expect(s.budgetPending).toBe(0);
    s = reducers.clearBudget(reducers.togglePreview(s));
    expect(s).toMatchObject({ budgetUsed: 0, budgetPending: 0 });
  });

  it('spends whiskers only when there are enough', () => {
    let s = reducers.toggleVault(INITIAL_DEMO);
    expect(s.whiskerSpend).toBe(2);
    s = reducers.spendWhiskers(s);
    expect(s.whiskers).toBe(WHISKERS_MAX - 2);
    expect(reducers.spendWhiskers(s)).toBe(s);
    expect(reducers.refill(s).whiskers).toBe(WHISKERS_MAX);
  });

  it('cycles a slot through every element and back to empty', () => {
    let s: KitDemoState = { ...INITIAL_DEMO, slot: 1 };
    const seen: unknown[] = [];
    for (let i = 0; i < DEMO_ELEMENT_CYCLE.length; i++) {
      s = reducers.nextElement(s);
      seen.push(s.crew[1]);
    }
    expect(new Set(seen)).toEqual(new Set(DEMO_ELEMENT_CYCLE));
    expect(s.crew[0]).toBe(INITIAL_DEMO.crew[0]);
  });

  it('toggles picks', () => {
    const vent = reducers.pickPiece(INITIAL_DEMO, 'vent');
    expect(vent.pick).toBe('vent');
    expect(reducers.pickPiece(vent, 'vent').pick).toBeNull();
    const scout = reducers.pickScout(INITIAL_DEMO, 2, 3);
    expect(scout.scout).toEqual({ lane: 2, from: 3 });
    expect(reducers.pickScout(scout, 2, 3).scout).toBeNull();
    expect(reducers.pickSlot(reducers.pickSlot(INITIAL_DEMO, 2), 2).slot).toBeNull();
  });
});

describe('gallery demo store', () => {
  it('notifies on change only', () => {
    let calls = 0;
    const off = subscribeDemo(() => calls++);
    updateDemo((s) => s);
    expect(calls).toBe(0);
    updateDemo(reducers.replay);
    expect(calls).toBe(1);
    expect(getDemo().nonce).toBe(1);
    off();
    updateDemo(reducers.replay);
    expect(calls).toBe(1);
  });
});
