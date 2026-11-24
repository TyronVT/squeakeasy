import { describe, expect, it } from 'vitest';
import { ELEMENTS, PIECE_KINDS, reached, resolveRaid, type Crew, type Lane } from '@squeakeasy/rules/v2';
import { matchupLine, narrate } from './a11yLog';
import { BEAT, FULL_RUN_RANGE, planReplay } from './plan';
import { SCENARIOS, scenarioById } from './scenarios';
import type { BeatKind, ReplayInput } from './types';

const input = (id: string): ReplayInput => scenarioById(id)!.input;
const FORK_BEATS: BeatKind[] = ['enter', 'forkPause', 'commit', 'step', 'resolve'];

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomInput(rand: () => number, perspective: 'raider' | 'defender' = 'raider'): ReplayInput {
  const lane = () => Math.floor(rand() * 4) as Lane;
  const route = Array.from({ length: 7 }, lane);
  const layout = {
    forks: Array.from({ length: 6 }, () => ({ kind: PIECE_KINDS[Math.floor(rand() * PIECE_KINDS.length)]!, lane: lane() })),
    vault: lane(),
  };
  const crew = [0, 1, 2].map(() => ELEMENTS[Math.floor(rand() * 4)]!) as unknown as Crew;
  return {
    perspective,
    route,
    crew,
    layout: perspective === 'defender' ? layout : undefined,
    outcome: resolveRaid(route, crew, layout, Math.floor(rand() * 9000), Math.floor(rand() * 9000)),
    attackerName: 'a',
    defenderName: 'd',
    trapTypes: ['spike', 'spike', 'spike', 'spike', 'spike', 'spike'],
  };
}

describe('planReplay: beat order and labels', () => {
  it('full run: 5 beats per fork, then the gate sequence, then the outro', () => {
    const plan = planReplay(input('full-run'));
    const kinds = plan.beats.map((b) => b.kind);
    const expected: BeatKind[] = [
      ...Array.from({ length: 6 }, () => FORK_BEATS).flat(),
      'gateEnter',
      'gatePush',
      'gateStep',
      'drumRoll',
      'vaultOpen',
      'outro',
    ];
    expect(kinds).toEqual(expected);
    expect(Object.keys(plan.labels)).toEqual(['col0', 'col1', 'col2', 'col3', 'col4', 'col5', 'gate', 'outro']);
  });

  it('labels sit on the first beat of their section; beats are contiguous', () => {
    for (const s of SCENARIOS) {
      const plan = planReplay(s.input);
      for (let j = 0; j < 6; j++) {
        const label = plan.labels[`col${j}`];
        if (label === undefined) continue;
        expect(plan.beats.find((b) => b.col === j && b.kind === 'enter')!.start).toBe(label);
      }
      if (plan.labels.gate !== undefined) expect(plan.beats.find((b) => b.kind === 'gateEnter')!.start).toBe(plan.labels.gate);
      expect(plan.beats.at(-1)!.kind).toBe('outro');
      expect(plan.beats.at(-1)!.start).toBe(plan.labels.outro);
      plan.beats.forEach((b, i) => {
        const next = plan.beats[i + 1];
        if (next) expect(next.start).toBeCloseTo(b.start + b.duration, 6);
      });
      expect(plan.duration).toBeCloseTo(plan.beats.at(-1)!.start + BEAT.outro, 6);
    }
  });

  it('squad down at F2: no gate, down beat right after the fatal resolve', () => {
    const plan = planReplay(input('down-f2'));
    expect(plan.downAt).toBe(1);
    expect(plan.gateReached).toBe(false);
    expect(plan.labels.gate).toBeUndefined();
    expect(Object.keys(plan.labels)).toEqual(['col0', 'col1', 'outro']);
    expect(plan.beats.slice(-3).map((b) => b.kind)).toEqual(['resolve', 'down', 'outro']);
    expect(plan.beats.at(-3)!.hpAfter).toBe(0);
  });

  it('empty chamber ends the gate with emptyChamber, no loot from the vault', () => {
    const plan = planReplay(input('empty-chamber'));
    expect(plan.beats.at(-2)!.kind).toBe('emptyChamber');
    expect(plan.totalLoot).toBe(plan.input.outcome.storeLoot);
  });

  it('hits take longer to resolve, and a lethal-range fork pauses longer (real HP only)', () => {
    const plan = planReplay(input('vault-found')); // hits at F1 (spike) and F5 (guard), HP 100 → 50 → 15
    const resolves = plan.beats.filter((b) => b.kind === 'resolve');
    expect(resolves.map((b) => b.duration)).toEqual([0.9, 0.6, 0.6, 0.6, 0.9, 0.6]);
    expect(resolves.map((b) => b.event)).toEqual(['hit', 'clear', 'clear', 'clear', 'hit', 'clear']);
    const pauses = plan.beats.filter((b) => b.kind === 'forkPause');
    // HP before forks: 100, 50, 50, 50, 50, 15 with 50 damage → all but the first are lethal range.
    expect(pauses.map((b) => b.duration)).toEqual([0.8, 1.1, 1.1, 1.1, 1.1, 1.1]);
  });

  it('loot adds up to the outcome', () => {
    for (const s of SCENARIOS) {
      const plan = planReplay(s.input);
      const o = s.input.outcome;
      expect(plan.totalLoot).toBe(o.storeLoot + o.vaultLoot);
      expect(plan.beats.reduce((a, b) => a + b.loot, 0)).toBe(plan.totalLoot);
    }
  });

  it('a hit drops the fork slice; clear and countered forks pay it (round 4)', () => {
    const plan = planReplay(input('defender'));
    const resolves = plan.beats.filter((b) => b.kind === 'resolve');
    expect(resolves.map((b) => b.event)).toEqual(['clear', 'countered', 'countered', 'clear', 'clear', 'clear']);
    expect(resolves.every((b) => b.loot === plan.input.outcome.storeSlice)).toBe(true);
    const hit = planReplay(input('vault-found')).beats.filter((b) => b.kind === 'resolve');
    expect(hit[0]!.loot).toBe(0);
  });

  it('resolve beats carry their look: counters short, weak hits and guard fights long', () => {
    const styles = (id: string) => planReplay(input(id)).beats.filter((b) => b.kind === 'resolve').map((b) => [b.look!.style, b.duration]);
    expect(styles('counter')).toEqual([
      ['clear', 0.6],
      ['counter', 0.6],
      ['counter', 0.6],
      ['clear', 0.6],
      ['counter', 0.6],
      ['clear', 0.6],
    ]);
    expect(styles('weak-hit').at(-1)).toEqual(['weak', 0.9]);
    expect(styles('guard-fight')[4]).toEqual(['guard', 0.9]);
    // Only resolve beats carry a look.
    expect(planReplay(input('counter')).beats.filter((b) => b.kind !== 'resolve').every((b) => b.look === undefined)).toBe(true);
  });

  it('raider and defender twins share every beat and time', () => {
    for (const id of ['counter', 'weak-hit', 'guard-fight']) {
      const a = planReplay(input(id));
      const b = planReplay(input(`defender-${id}`));
      expect(b.beats.map((x) => [x.kind, x.start, x.loot])).toEqual(a.beats.map((x) => [x.kind, x.start, x.loot]));
    }
  });

  it('defender perspective has the same timing as the raider', () => {
    // Countered forks resolve like clear ones (P4 foundation): same beats as a clean full run.
    const raider = planReplay(input('full-run'));
    const defender = planReplay(input('defender'));
    expect(defender.beats.map((b) => [b.kind, b.start])).toEqual(raider.beats.map((b) => [b.kind, b.start]));
  });
});

describe('planReplay: duration', () => {
  it(`full runs last ${FULL_RUN_RANGE[0]}–${FULL_RUN_RANGE[1]} s at 1x`, () => {
    for (const id of ['full-run', 'vault-found', 'empty-chamber', 'defender', 'counter', 'guard-fight', 'defender-counter', 'defender-guard-fight']) {
      const d = planReplay(input(id)).duration;
      expect(d).toBeGreaterThanOrEqual(FULL_RUN_RANGE[0]);
      expect(d).toBeLessThanOrEqual(FULL_RUN_RANGE[1]);
    }
  });

  it('every possible full run (gate reached) stays in range across pieces, guards and crews', () => {
    const rand = rng(31337);
    let checked = 0;
    for (let i = 0; i < 5000; i++) {
      const plan = planReplay(randomInput(rand));
      if (!plan.gateReached) {
        expect(plan.duration).toBeLessThan(FULL_RUN_RANGE[1]);
        continue;
      }
      checked++;
      expect(plan.duration).toBeGreaterThanOrEqual(FULL_RUN_RANGE[0]);
      expect(plan.duration).toBeLessThanOrEqual(FULL_RUN_RANGE[1]);
    }
    expect(checked).toBeGreaterThan(100);
  });
});

describe('planReplay: reveals (privacy, SPEC §9.3/§9.4)', () => {
  it('only walked cells in reached columns, at landing time', () => {
    const rand = rng(7);
    for (let i = 0; i < 3000; i++) {
      const inp = randomInput(rand);
      const plan = planReplay(inp);
      for (const r of plan.reveals) {
        expect(r.lane).toBe(inp.route[r.col]);
        expect(reached(inp.outcome, r.col)).toBe(true);
        const landing = plan.beats.find(
          (b) => b.col === r.col && (b.kind === 'resolve' || b.kind === 'vaultOpen' || b.kind === 'emptyChamber'),
        );
        expect(r.at).toBe(landing!.start);
      }
    }
  });
});

describe('narrate', () => {
  it('reads beats in the spec voice', () => {
    const plan = planReplay(input('vault-found'));
    const lines = plan.beats.map((b) => narrate(b, plan)).filter(Boolean);
    expect(lines[0]).toBe("Your crew slips into nyx.eth's burrow.");
    expect(lines).toContain('Fork 1, lane 1: trap. Crew HP 50 of 100.');
    expect(lines).toContain('Fork 2, lane 1: clear. +200 gold.');
    expect(lines).toContain('Gate: vault found, 225 gold.');
    expect(lines.at(-1)).toBe('Raid over: 3 stars, 1,025 gold nicked.');
  });

  it('defender lines name the attacker', () => {
    const plan = planReplay(input('defender'));
    const lines = plan.beats.map((b) => narrate(b, plan)).filter(Boolean);
    expect(lines[0]).toBe('pip.eth is sneaking into your burrow.');
    expect(lines).toContain('pip.eth walked lane 4 at fork 1: clear. +200 gold.');
    expect(lines).toContain('pip.eth walked lane 2 at fork 2: their Iron lead countered your ember grate. +200 gold.');
  });

  it('counter, weak hit and guard fight lines (raider: only what the outcome implies)', () => {
    const lines = (id: string) => {
      const plan = planReplay(input(id));
      return plan.beats.map((b) => narrate(b, plan)).filter(Boolean);
    };
    expect(lines('counter')).toContain('Fork 2, lane 2: countered! Iron beats ember. +200 gold.');
    expect(lines('counter')).toContain('Fork 3, lane 3: countered! Frost beats iron. +200 gold.');
    expect(lines('weak-hit')).toContain('Fork 3, lane 3: weak hit! Iron beats ember, double damage. Crew HP 0 of 100.');
    expect(lines('guard-fight')).toContain('Fork 5, lane 2: an ember guard pounced! Crew HP 65 of 100.');
    // A plain lead cannot tell which guard it was.
    expect(lines('vault-found')).toContain('Fork 5, lane 2: a guard pounced! Crew HP 15 of 100.');
    expect(lines('defender-counter')).toContain('pip.eth walked lane 1 at fork 5: their Iron lead countered your ember guard. +200 gold.');
    expect(lines('defender-weak-hit')).toContain(
      "pip.eth walked lane 3 at fork 3: your swinging axe found their Ember lead's weak side, double damage. Crew HP 0 of 100.",
    );
    expect(lines('defender-guard-fight')).toContain('pip.eth walked lane 2 at fork 5: your ember guard caught them. Crew HP 65 of 100.');
  });

  it('matchup line for the result card: counters, weak hits, guard fights, from both sides', () => {
    const line = (id: string) => matchupLine(planReplay(input(id)));
    expect(line('full-run')).toBeNull();
    expect(line('counter')).toBe('Your crew countered 3 pieces. Right mouse, right fork!');
    expect(line('weak-hit')).toBe('A weak hit stung double.');
    expect(line('guard-fight')).toBe('A guard pounced.');
    expect(line('defender-counter')).toBe('They countered 3 of your pieces.');
    expect(line('defender-weak-hit')).toBe('Your pieces found a weak spot: double damage.');
    expect(line('defender-guard-fight')).toBe('Your guards pounced once.');
  });

  it('never mentions gold as anything but gold', () => {
    for (const s of SCENARIOS) {
      const plan = planReplay(s.input);
      for (const b of plan.beats) expect(narrate(b, plan) ?? '').not.toMatch(/token|cUSDT|\$/i);
      expect(matchupLine(plan) ?? '').not.toMatch(/token|cUSDT|\$/i);
    }
  });
});
