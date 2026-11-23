import { describe, expect, it } from 'vitest';
import { COLUMNS, GATE, LANES, revealedCells, type Lane } from '@squeakeasy/rules/v2';
import { CHAPTERS, STEPS, chapterIndex, nextStep, stageViewFor } from './script';
import {
  counterRaid,
  counterRoute,
  completeDraft,
  EMPTY_DRAFT,
  fillForks,
  nextEmpty,
  raidNyx,
  RIVAL,
  START,
  TUTORIAL_UPGRADE,
} from './sandbox';
import { ONBOARDING_GATE_SCRIPT, safeNext } from './onboarded';

const allLayouts = function* (): Generator<Lane[]> {
  // Every gate lane × a spread of fork layouts (all 4^7 would be 16k; walk a deterministic subset).
  for (let n = 0; n < LANES ** COLUMNS; n += 37) {
    const l: Lane[] = [];
    let x = n;
    for (let c = 0; c < COLUMNS; c++) {
      l.push((x % LANES) as Lane);
      x = Math.floor(x / LANES);
    }
    yield l;
  }
};

describe('tutorial script', () => {
  it('has unique steps and walks every chapter in order', () => {
    const ids = STEPS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    const order = STEPS.map((s) => chapterIndex(s.id));
    for (let i = 1; i < order.length; i++) expect(order[i]!).toBeGreaterThanOrEqual(order[i - 1]!);
    expect(new Set(order).size).toBe(CHAPTERS.length);
  });

  it('nextStep chains from hello to done', () => {
    let id: (typeof STEPS)[number]['id'] | null = 'hello';
    const seen: string[] = [];
    while (id) {
      seen.push(id);
      id = nextStep(id);
    }
    expect(seen).toEqual(STEPS.map((s) => s.id));
    expect(seen.at(-1)).toBe('done');
  });

  it('the raid replay owns the stage only after the route is sent', () => {
    expect(stageViewFor('pick')).toBe('route');
    expect(stageViewFor('replay')).toBe('raidReplay');
    expect(stageViewFor('rig')).toBe('edit');
    expect(stageViewFor('defense')).toBe('defenseReplay');
  });
});

describe('tutorial sandbox', () => {
  it('raiding Nyx uses the real rules and only reveals walked lanes', () => {
    const route = [0, 0, 0, 0, 0, 0, 2] as Lane[];
    const r = raidNyx(route);
    expect(r.outcome.hpStart).toBe(100);
    for (const cell of revealedCells(r.outcome, route)) expect(cell.lane).toBe(route[cell.col]);
    expect(r.toStore).toBe(r.outcome.storeLoot + r.outcome.vaultLoot);
  });

  it('a perfect route cracks the vault', () => {
    const route = RIVAL.lanes.map((l, c) => (c === GATE ? l : (((l + 1) % LANES) as Lane)));
    const r = raidNyx(route);
    expect(r.outcome.vaulted).toBe(true);
    expect(r.outcome.stars).toBe(3);
  });

  it('the counter-raid always walks into your traps, goes down at F2 and misses the vault', () => {
    for (const layout of allLayouts()) {
      const route = counterRoute(layout);
      expect(route[GATE]).not.toBe(layout[GATE]);
      const rep = counterRaid(layout, 1000, 1000, 0);
      expect(rep.outcome.hpAfter.slice(0, 3)).toEqual([50, 0, 0]);
      expect(rep.outcome.forkEvents.slice(0, 2)).toEqual(['hit', 'hit']);
      expect(rep.outcome.stars).toBe(0);
      expect(rep.outcome.vaulted).toBe(false);
      expect(rep.trophyDelta).toBeGreaterThan(0);
      // A hit drops the fork's slice (round 4): Nyx takes nothing; the vault is untouched.
      expect(rep.outcome.storeLoot).toBe(0);
    }
  });

  it('drafts: fillForks keeps placed lanes and leaves the vault to the player', () => {
    const d = [...EMPTY_DRAFT];
    d[1] = 3;
    const f = fillForks(d, () => 0.5);
    expect(f[1]).toBe(3);
    expect(f[GATE]).toBeNull();
    expect(nextEmpty(f)).toBe(GATE);
    expect(completeDraft(f)).toBeNull();
    f[GATE] = 0;
    expect(completeDraft(f)).toHaveLength(COLUMNS);
    expect(nextEmpty(f)).toBeNull();
  });

  it('the upgrade is affordable from the starting gold alone', () => {
    expect(TUTORIAL_UPGRADE.cost).toBeLessThanOrEqual(START.store + START.vault);
  });
});

describe('onboarding gate', () => {
  it('safeNext only follows same-app paths', () => {
    expect(safeNext('/raid')).toBe('/raid');
    expect(safeNext('/burrow?x=1')).toBe('/burrow?x=1');
    expect(safeNext(null)).toBe('/');
    expect(safeNext('https://evil.example')).toBe('/');
    expect(safeNext('//evil.example')).toBe('/');
    expect(safeNext('/\\evil.example')).toBe('/');
    expect(safeNext('/tutorial')).toBe('/');
    expect(safeNext('/tutorial?next=/raid')).toBe('/');
  });

  it('the head script is valid JavaScript', () => {
    expect(() => new Function(ONBOARDING_GATE_SCRIPT)).not.toThrow();
  });
});
