import { describe, expect, it } from 'vitest';
import {
  budgetOf,
  COLUMNS,
  FORKS,
  GATE,
  LANES,
  manifestOf,
  manifestProblem,
  matchup,
  PIECES,
  revealedCells,
  scoutBlocked,
  type Crew,
  type Lane,
  type Layout,
  type PlacedKind,
} from '@squeakeasy/rules/v2';
import { CHAPTERS, STEPS, chapterIndex, nextStep, stageViewFor, stepDef } from './script';
import {
  completeDraft,
  counterRaid,
  counterRoute,
  COUNTER_CREW,
  CREW_ELEMENTS,
  crewCounters,
  draftCost,
  draftProblem,
  EMPTY_DRAFT,
  fillForks,
  LEVELS,
  nextEmpty,
  NYX_CREW,
  placeInDraft,
  raidNyx,
  RIG_POINTS,
  RIVAL,
  RIVAL_MANIFEST,
  RIVAL_TARGET,
  SCOUT,
  scoutNyx,
  START,
  START_CREW,
  suggestedLane,
  TUTORIAL_UPGRADE,
  UNLOCKED_KINDS,
  WHISKERS,
  type Draft,
} from './sandbox';
import { ONBOARDED as E2E_ONBOARDED } from '../../e2e/onboarded';
import { ONBOARDED_KEY, ONBOARDED_VERSION, ONBOARDING_GATE_SCRIPT, safeNext } from './onboarded';

/** Every way to rig all six forks from a new player's pieces (spikes and ember grates), with a spread of lanes and vaults. */
const fullRigs = function* (): Generator<Layout> {
  const kinds = UNLOCKED_KINDS;
  for (let k = 0; k < kinds.length ** FORKS; k++) {
    for (let n = k % 7; n < LANES ** COLUMNS; n += 211) {
      let kx = k;
      let lx = n;
      const forks = Array.from({ length: FORKS }, () => {
        const kind = kinds[kx % kinds.length] as PlacedKind;
        kx = Math.floor(kx / kinds.length);
        const lane = (lx % LANES) as Lane;
        lx = Math.floor(lx / LANES);
        return { kind, lane };
      });
      yield { forks, vault: (lx % LANES) as Lane };
    }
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

  it('chapter 1 reads the manifest, picks a crew and scouts before the route', () => {
    const raid = STEPS.filter((s) => s.chapter === 'raid').map((s) => s.id);
    expect(raid.slice(0, 5)).toEqual(['hello', 'manifest', 'crew', 'sniff', 'pick']);
    expect(stepDef('crew').kind).toBe('do');
    expect(stepDef('sniff').kind).toBe('do');
  });

  it('the raid replay owns the stage only after the route is sent', () => {
    for (const id of ['hello', 'manifest', 'crew', 'sniff', 'pick'] as const) expect(stageViewFor(id)).toBe('route');
    expect(stageViewFor('replay')).toBe('raidReplay');
    expect(stageViewFor('rig')).toBe('edit');
    expect(stageViewFor('defense')).toBe('defenseReplay');
  });
});

describe('tutorial sandbox: raiding Nyx', () => {
  it("Nyx's sealed layout is a legal seal that matches the public manifest", () => {
    expect(manifestOf(RIVAL.layout)).toEqual(RIVAL_MANIFEST);
    expect(RIVAL_TARGET.manifest).toBe(RIVAL_MANIFEST);
    // Nyx is a veteran: frost vents need Trap kinds level 3 (index 2); the budget is the base one.
    expect(manifestProblem(RIVAL_MANIFEST, { kinds: 2, budget: 0 })).toBeNull();
    expect(RIVAL_MANIFEST.vent).toBeGreaterThanOrEqual(4);
  });

  it('a new player can field the counter crew, and nothing else counters frost', () => {
    expect(COUNTER_CREW.every((e) => CREW_ELEMENTS.includes(e))).toBe(true);
    expect(crewCounters(COUNTER_CREW)).toBe(true);
    expect(crewCounters(START_CREW)).toBe(false);
    expect(crewCounters(['ember', 'plain', 'ember'])).toBe(false);
    expect(matchup('ember', PIECES.vent.element)).toBe('counter');
    for (const e of CREW_ELEMENTS) if (e !== 'ember') expect(matchup(e, PIECES.vent.element)).not.toBe('counter');
  });

  it('the scout answer comes from the rules on the sealed layout, and costs one of a new player’s whiskers', () => {
    const rec = scoutNyx();
    expect(rec.question).toEqual(SCOUT);
    expect(WHISKERS).toBeGreaterThanOrEqual(1);
    // Nyx's layout puts frost on lane 2 at F1 and F3: the scout comes back blocked there, F2 clear.
    expect(scoutBlocked(SCOUT.from, rec.answer)).toEqual([0, 2]);
    for (const col of scoutBlocked(SCOUT.from, rec.answer)) expect(RIVAL.layout.forks[col]!.kind).toBe('vent');
  });

  it('with the counter crew, any route survives to the back door (only the one spike can hurt)', () => {
    for (let n = 0; n < LANES ** COLUMNS; n += 13) {
      const route: Lane[] = [];
      let x = n;
      for (let c = 0; c < COLUMNS; c++) {
        route.push((x % LANES) as Lane);
        x = Math.floor(x / LANES);
      }
      const r = raidNyx(route, COUNTER_CREW);
      expect(r.outcome.hpAfter[FORKS - 1]).toBeGreaterThan(0);
      expect(r.outcome.forkEvents).not.toContain('weak');
      for (const cell of revealedCells(r.outcome, route)) expect(cell.lane).toBe(route[cell.col]);
    }
  });

  it("following the coach's paw through the scout's forks plays a counter beat", () => {
    const route = Array.from({ length: COLUMNS }, (_, c) => suggestedLane(c) ?? 0) as Lane[];
    const r = raidNyx(route, COUNTER_CREW);
    expect(r.outcome.forkEvents[0]).toBe('countered');
    expect(r.crew).toEqual(COUNTER_CREW);
    expect(r.toStore).toBe(r.outcome.storeLoot + r.outcome.vaultLoot);
  });

  it('a perfect route cracks the vault', () => {
    const route = [...RIVAL.layout.forks.map((f) => ((f.lane + 1) % LANES) as Lane), RIVAL.layout.vault];
    const r = raidNyx(route, COUNTER_CREW);
    expect(r.outcome.vaulted).toBe(true);
    expect(r.outcome.stars).toBe(3);
  });
});

describe('tutorial sandbox: rigging your burrow', () => {
  it('a new player has spikes and ember grates, and 12 points that six grates use exactly', () => {
    expect(LEVELS).toEqual({ kinds: 0, crew: 0, budget: 0, nose: 0 });
    expect([...UNLOCKED_KINDS].sort()).toEqual(['grate', 'spike']);
    expect(RIG_POINTS).toBe(12);
  });

  it('placing goes through the editor rules: locked pieces are refused, the back door hides the vault', () => {
    let d: Draft = EMPTY_DRAFT;
    const r1 = placeInDraft(d, 0, 2, 'grate');
    expect(r1.ok).toBe(true);
    if (r1.ok) d = r1.draft;
    expect(draftCost(d)).toBe(2);
    expect(placeInDraft(d, 1, 0, 'axe')).toMatchObject({ ok: false });
    expect(nextEmpty(d)).toBe(1);
    const r2 = placeInDraft(d, GATE, 3, 'grate');
    expect(r2.ok && r2.draft.vault).toBe(3);
    expect(EMPTY_DRAFT.vault).toBeNull();
  });

  it('spikes for the rest keep placed pieces, always fit the budget, and leave the vault to the player', () => {
    let d: Draft = EMPTY_DRAFT;
    for (let col = 0; col < 5; col++) {
      const r = placeInDraft(d, col, col % LANES, 'grate');
      if (r.ok) d = r.draft;
    }
    const f = fillForks(d, () => 0.5);
    expect(f.forks.slice(0, 5).every((p) => p.kind === 'grate')).toBe(true);
    expect(f.forks[5]!.kind).toBe('spike');
    expect(draftCost(f)).toBeLessThanOrEqual(RIG_POINTS);
    expect(f.vault).toBeNull();
    expect(nextEmpty(f)).toBe(GATE);
    expect(completeDraft(f)).toBeNull();
    expect(draftProblem(f)).toMatch(/vault/i);
    const sealed = { ...f, vault: 0 as Lane };
    expect(draftProblem(sealed)).toBeNull();
    expect(completeDraft(sealed)?.forks).toHaveLength(FORKS);
    expect(nextEmpty(sealed)).toBeNull();
  });

  it('a bare fork blocks the seal', () => {
    const r = placeInDraft({ ...EMPTY_DRAFT, vault: 1 }, 0, 0, 'spike');
    expect(r.ok && draftProblem(r.draft)).toMatch(/bare/);
  });
});

describe('tutorial sandbox: Nyx strikes back', () => {
  it("Nyx's crew is mostly frost, so ember grates hit it twice as hard", () => {
    expect(NYX_CREW.filter((e) => e === 'frost').length).toBe(2);
    expect(matchup('frost', PIECES.grate.element)).toBe('weak');
  });

  it('on every full rig, Nyx walks into your pieces, goes down by F3, misses the vault and earns you a revenge token', () => {
    let rigs = 0;
    for (const layout of fullRigs()) {
      rigs++;
      expect(budgetOf(manifestOf(layout))).toBeLessThanOrEqual(RIG_POINTS);
      const route = counterRoute(layout);
      expect(route[GATE]).not.toBe(layout.vault);
      const rep = counterRaid(layout, 0, 1000, 133);
      const fell = rep.outcome.hpAfter.findIndex((h) => h === 0);
      expect(fell).toBeGreaterThanOrEqual(0);
      expect(fell).toBeLessThanOrEqual(2);
      // Every fork it reached was one of your pieces: a hit, a weak hit or the iron mouse's counter.
      expect(rep.outcome.forkEvents.slice(0, fell + 1).every((e) => e !== 'clear')).toBe(true);
      expect(rep.outcome.stars).toBe(0);
      expect(rep.outcome.vaulted).toBe(false);
      expect(rep.outcome.vaultLoot).toBe(0);
      expect(rep.trophyDelta).toBeGreaterThan(0);
      expect(rep.crew).toEqual(NYX_CREW satisfies Crew);
      expect(rep.manifest).toEqual(manifestOf(layout));
      expect(rep.revenge).toMatchObject({ rivalId: RIVAL.id, rivalName: RIVAL.name, status: 'ready', issuedAt: 133, usedAt: null });
      expect(rep.revenge!.minutesLeft).toBe(rep.revenge!.expiresAt - 133);
    }
    expect(rigs).toBeGreaterThan(100);
  });

  it('with the pantry banked, Nyx takes no gold', () => {
    const layout: Layout = { forks: Array.from({ length: FORKS }, () => ({ kind: 'spike' as const, lane: 0 as Lane })), vault: 1 };
    const rep = counterRaid(layout, 0, 2000, 0);
    expect(rep.outcome.storeLoot + rep.outcome.vaultLoot).toBe(0);
  });
});

describe('tutorial sandbox: growing', () => {
  it('buys Trap kinds level 1 → 2, which brings the swinging axe, from the starting gold alone', () => {
    expect(TUTORIAL_UPGRADE.key).toBe('kinds');
    expect(TUTORIAL_UPGRADE.unlocks).toEqual(['axe']);
    expect(UNLOCKED_KINDS).not.toContain('axe');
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

  /** Run the head script against a fake location and storage; returns where it sent the player, or null. */
  const gate = (path: string, flag: string | null): string | null => {
    let to: string | null = null;
    const location = { pathname: path, search: '', hash: '', replace: (u: string) => void (to = u) };
    const localStorage = { getItem: (k: string) => (k === ONBOARDED_KEY ? flag : null) };
    new Function('location', 'localStorage', ONBOARDING_GATE_SCRIPT)(location, localStorage);
    return to;
  };

  it('sends v1-tutorial finishers through the new tutorial once (P7 open question 21)', () => {
    expect(ONBOARDED_VERSION).toBe('2');
    expect(gate('/raid', '1')).toBe('/tutorial?next=%2Fraid');
    expect(gate('/raid', null)).toBe('/tutorial?next=%2Fraid');
    expect(gate('/raid', ONBOARDED_VERSION)).toBeNull();
    expect(gate('/tutorial', '1')).toBeNull();
    expect(gate('/dev/gallery', null)).toBeNull();
  });

  it('the e2e configs seed the current flag (e2e/onboarded.ts)', () => {
    expect(E2E_ONBOARDED).toEqual({ name: ONBOARDED_KEY, value: ONBOARDED_VERSION });
  });
});
