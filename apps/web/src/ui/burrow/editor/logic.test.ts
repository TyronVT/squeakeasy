import { describe, expect, it } from 'vitest';
import { budgetFor, manifestOf, PLACED_KINDS, unlockedKinds, type Layout } from '@squeakeasy/rules/v2';
import { rng } from '@/art/rng';
import {
  cellNote,
  cellPressed,
  defaultTool,
  EDITOR_TOOLS,
  guardFarLane,
  guardWraps,
  layoutCost,
  pendingCost,
  placeAt,
  randomDraft,
  sealProblem,
  toolHint,
  toolName,
  validTool,
  withArticle,
  wrapNotes,
  editSound,
  type RigLimits,
} from './logic';

const bare = (): Layout => ({ forks: Array.from({ length: 6 }, () => ({ kind: 'empty', lane: 0 })), vault: 0 });
const ALL: RigLimits = { unlocked: unlockedKinds(3), budget: 12 };
const L0: RigLimits = { unlocked: unlockedKinds(0), budget: 12 };

function place(l: Layout, col: number, lane: number, tool: Parameters<typeof placeAt>[3], limits = ALL): Layout {
  const r = placeAt(l, col, lane, tool, limits);
  if (!r.ok) throw new Error(r.message);
  return r.layout;
}

describe('placeAt', () => {
  it('puts the picked piece on the tapped lane, one piece per fork', () => {
    let l = place(bare(), 2, 3, 'grate');
    expect(l.forks[2]).toEqual({ kind: 'grate', lane: 3 });
    l = place(l, 2, 1, 'axe');
    expect(l.forks[2]).toEqual({ kind: 'axe', lane: 1 });
    expect(l.forks.filter((f) => f.kind !== 'empty')).toHaveLength(1);
  });

  it('never mutates the draft it is given', () => {
    const l = bare();
    const snapshot = JSON.stringify(l);
    place(l, 0, 2, 'spike');
    place(l, 6, 3, 'spike');
    expect(JSON.stringify(l)).toBe(snapshot);
  });

  it('moves the vault on the back door, whatever the tool', () => {
    const r = placeAt(bare(), 6, 2, 'guardFrost', ALL);
    expect(r).toMatchObject({ ok: true, changed: true });
    expect(r.ok && r.layout.vault).toBe(2);
    expect(r.ok && r.layout.forks.every((f) => f.kind === 'empty')).toBe(true);
    expect(placeAt(bare(), 6, 0, 'empty', ALL)).toMatchObject({ ok: true, changed: false });
  });

  it('the empty tag clears a fork to lane 0', () => {
    const l = place(place(bare(), 4, 3, 'vent'), 4, 1, 'empty');
    expect(l.forks[4]).toEqual({ kind: 'empty', lane: 0 });
    expect(placeAt(l, 4, 2, 'empty', ALL)).toMatchObject({ ok: true, changed: false });
  });

  it('tapping the same piece on the same lane changes nothing', () => {
    const l = place(bare(), 1, 2, 'spike');
    const r = placeAt(l, 1, 2, 'spike', ALL);
    expect(r).toMatchObject({ ok: true, changed: false });
    expect(r.ok && r.layout).toBe(l);
  });

  it('refuses a locked piece', () => {
    const r = placeAt(bare(), 0, 0, 'guardIron', L0);
    expect(r).toMatchObject({ ok: false, reason: 'locked' });
    expect(!r.ok && r.message).toBe('Iron guard is still locked.');
  });

  it('refuses a piece that would go over the budget, with the room left at that fork', () => {
    // 3 guards = 9 points; a 4th (3) would make 12, fine; then a grate (2) on a bare fork is 14.
    let l = bare();
    for (const col of [0, 1, 2, 3]) l = place(l, col, 0, 'guardEmber');
    expect(layoutCost(l)).toBe(12);
    const r = placeAt(l, 4, 0, 'grate', ALL);
    expect(r).toMatchObject({ ok: false, reason: 'budget' });
    expect(!r.ok && r.message).toBe('Over budget: an Ember grate costs 2, and only 0 points are free there.');
    // Swapping a guard (3) for a grate (2) spends less: always fine.
    expect(placeAt(l, 0, 1, 'grate', ALL)).toMatchObject({ ok: true, changed: true });
  });

  it('allows an edit that spends less even on a draft already over budget', () => {
    let l = bare();
    for (const col of [0, 1, 2, 3, 4]) l = place(l, col, 0, 'guardIron', { unlocked: ALL.unlocked, budget: 99 });
    expect(layoutCost(l)).toBe(15);
    expect(placeAt(l, 0, 0, 'spike', ALL)).toMatchObject({ ok: true, changed: true });
    expect(placeAt(l, 5, 0, 'spike', ALL)).toMatchObject({ ok: false, reason: 'budget' });
  });

  it('rejects cells outside the board', () => {
    expect(() => placeAt(bare(), 7, 0, 'spike', ALL)).toThrow(RangeError);
    expect(() => placeAt(bare(), 0, 4, 'spike', ALL)).toThrow(RangeError);
  });
});

describe('budget preview', () => {
  it('shows the full cost with no fork in view, and nothing for the empty tag', () => {
    expect(pendingCost(bare(), 'guardFrost')).toBe(3);
    expect(pendingCost(bare(), 'spike', 6)).toBe(1);
    expect(pendingCost(bare(), 'empty', 0)).toBe(0);
    expect(pendingCost(bare(), null, 0)).toBe(0);
  });

  it('over a fork, subtracts what it already holds', () => {
    const l = place(place(bare(), 0, 1, 'grate'), 1, 1, 'guardEmber');
    expect(pendingCost(l, 'guardIron', 0)).toBe(1);
    expect(pendingCost(l, 'spike', 1)).toBe(0);
    expect(pendingCost(l, 'grate', 0)).toBe(0);
    expect(pendingCost(l, 'axe', 2)).toBe(2);
  });

  it('counts the layout with the rules', () => {
    const l = place(place(place(bare(), 0, 0, 'spike'), 1, 0, 'axe'), 2, 3, 'guardFrost');
    expect(layoutCost(l)).toBe(6);
    expect(manifestOf(l)).toMatchObject({ spike: 1, axe: 1, guardFrost: 1 });
  });
});

describe('sealProblem', () => {
  it('is null for a valid draft and the rules reason otherwise', () => {
    const ok = place(bare(), 0, 0, 'grate', L0);
    expect(sealProblem(ok, { kinds: 0, budget: 0 })).toBeNull();
    const guard = place(bare(), 0, 0, 'guardEmber');
    expect(sealProblem(guard, { kinds: 0, budget: 0 })).toBe('That piece is still locked.');
    let big = bare();
    for (const col of [0, 1, 2, 3, 4]) big = place(big, col, 0, 'guardIron', { unlocked: ALL.unlocked, budget: 99 });
    expect(sealProblem(big, { kinds: 3, budget: 0 })).toBe('Over the rig budget.');
    expect(sealProblem(big, { kinds: 3, budget: 3 })).toBeNull(); // 12 + 3 = 15 points
  });
});

describe('cell words', () => {
  it('names the piece on its lane and the vault on the back door', () => {
    const l = { ...place(bare(), 0, 2, 'axe'), vault: 3 as const };
    expect(cellNote(l, 0, 2)).toBe('Swinging axe here');
    expect(cellNote(l, 0, 1)).toBeNull();
    expect(cellNote(l, 6, 3)).toBe('vault here');
    expect(cellNote(l, 6, 0)).toBeNull();
    expect(cellPressed(l, 0, 2)).toBe(true);
    expect(cellPressed(l, 6, 3)).toBe(true);
    expect(cellPressed(l, 1, 0)).toBe(false);
  });

  it('a guard says both of its lanes, and wraps from lane 4 to lane 1', () => {
    let l = place(bare(), 1, 1, 'guardEmber');
    expect(cellNote(l, 1, 1)).toBe('Ember guard here, also guards lane 3');
    expect(cellNote(l, 1, 2)).toBe('Ember guard from lane 2 guards here');
    expect(cellNote(l, 1, 3)).toBeNull();
    expect(cellPressed(l, 1, 2)).toBe(false);
    expect(guardWraps(l, 1)).toBe(false);
    l = place(l, 1, 3, 'guardFrost');
    expect(guardWraps(l, 1)).toBe(true);
    expect(cellNote(l, 1, 3)).toBe('Frost guard here, also guards lane 1');
    expect(cellNote(l, 1, 0)).toBe('Frost guard from lane 4 guards here');
    expect(guardFarLane(3)).toBe(0);
    expect(guardFarLane(0)).toBe(1);
  });

  it('a hazard on lane 4 never wraps', () => {
    expect(guardWraps(place(bare(), 0, 3, 'vent'), 0)).toBe(false);
    expect(guardWraps(bare(), 0)).toBe(false);
  });
});

describe('tools', () => {
  it('lists every piece then the empty tag', () => {
    expect(EDITOR_TOOLS).toEqual([...PLACED_KINDS, 'empty']);
    expect(toolName('empty')).toBe('Clear fork');
    expect(toolName('vent')).toBe('Frost vent');
  });

  it('starts on the first unlocked piece and drops a locked pick', () => {
    expect(defaultTool(unlockedKinds(0))).toBe('spike');
    expect(defaultTool([])).toBe('empty');
    expect(validTool('guardIron', unlockedKinds(0))).toBe('spike');
    expect(validTool('empty', unlockedKinds(0))).toBe('empty');
    expect(validTool('axe', unlockedKinds(1))).toBe('axe');
  });

  it('hints say the cost and the guard rule, short', () => {
    expect(toolHint('spike')).toMatch(/1 point\)/);
    expect(toolHint('guardIron')).toMatch(/3 points.*lane 4 wraps to lane 1/);
    expect(toolHint('empty')).toMatch(/clear/);
    for (const t of EDITOR_TOOLS) expect(toolHint(t)).not.toMatch(/token|money|coin/i);
  });

  it('uses the right article', () => {
    expect(withArticle('Ember grate')).toBe('an Ember grate');
    expect(withArticle('Spike')).toBe('a Spike');
    expect(withArticle('Iron guard')).toBe('an Iron guard');
  });
});

describe('randomDraft', () => {
  it('is valid at the levels and differs from the current draft', () => {
    const rand = rng(42);
    for (const levels of [
      { kinds: 0, budget: 0 },
      { kinds: 3, budget: 2 },
    ]) {
      let prev: Layout | null = null;
      for (let i = 0; i < 30; i++) {
        const { layout, manifest } = randomDraft(rand, levels, prev);
        expect(manifest).toEqual(manifestOf(layout));
        expect(sealProblem(layout, levels)).toBeNull();
        expect(layoutCost(layout)).toBeLessThanOrEqual(budgetFor(levels.budget));
        if (prev) expect(JSON.stringify(layout)).not.toBe(JSON.stringify(prev));
        prev = layout;
      }
    }
  });
});

describe('wrap notes and sounds', () => {
  it('names every guard that wraps from lane 4, and only those', () => {
    const l = place(place(place(bare(), 2, 3, 'guardFrost'), 4, 1, 'guardEmber'), 5, 3, 'vent');
    expect(wrapNotes(l)).toEqual(['F3: the Frost guard on lane 4 also guards lane 1.']);
    expect(wrapNotes(bare())).toEqual([]);
  });

  it('squeaks for guards, clicks for hazards, puffs for a clear', () => {
    expect(editSound(0, 'guardIron')).toBe('guardSqueak');
    expect(editSound(0, 'axe')).toBe('trapClick');
    expect(editSound(0, 'empty')).toBe('poof');
    expect(editSound(6, 'axe')).toBe('uiClick');
  });
});
