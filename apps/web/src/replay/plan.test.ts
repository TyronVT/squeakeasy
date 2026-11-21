import { describe, expect, it } from 'vitest';
import { SQUAD_HP, TRAP_DMG, reached, resolveRaid, type Lane } from '@squeakeasy/rules';
import { narrate } from './a11yLog';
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
  const lanes = () => Array.from({ length: 7 }, () => Math.floor(rand() * 4) as Lane);
  const route = lanes();
  const layout = lanes();
  const hp = SQUAD_HP[Math.floor(rand() * SQUAD_HP.length)]!;
  const dmg = TRAP_DMG[Math.floor(rand() * TRAP_DMG.length)]!;
  return {
    perspective,
    route,
    layout: perspective === 'defender' ? layout : undefined,
    outcome: resolveRaid(route, layout, hp, dmg, Math.floor(rand() * 9000), Math.floor(rand() * 9000)),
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
    const plan = planReplay(input('vault-found')); // hits at F1 and F3, HP 100 → 60 → 20
    const resolves = plan.beats.filter((b) => b.kind === 'resolve');
    expect(resolves.map((b) => b.duration)).toEqual([0.9, 0.6, 0.9, 0.6, 0.6, 0.6]);
    const pauses = plan.beats.filter((b) => b.kind === 'forkPause');
    // HP before forks: 100, 60, 60, 20, 20, 20 with 40 damage → last three are lethal range.
    expect(pauses.map((b) => b.duration)).toEqual([0.8, 0.8, 0.8, 1.2, 1.2, 1.2]);
  });

  it('loot adds up to the outcome', () => {
    for (const s of SCENARIOS) {
      const plan = planReplay(s.input);
      const o = s.input.outcome;
      expect(plan.totalLoot).toBe(o.storeLoot + o.vaultLoot);
      expect(plan.beats.reduce((a, b) => a + b.loot, 0)).toBe(plan.totalLoot);
    }
  });

  it('defender perspective has the same timing as the raider', () => {
    const raider = planReplay(input('vault-found'));
    const defender = planReplay(input('defender'));
    expect(defender.beats.map((b) => [b.kind, b.start])).toEqual(raider.beats.map((b) => [b.kind, b.start]));
  });
});

describe('planReplay: duration', () => {
  it(`full runs last ${FULL_RUN_RANGE[0]}–${FULL_RUN_RANGE[1]} s at 1x`, () => {
    for (const id of ['full-run', 'vault-found', 'empty-chamber', 'defender']) {
      const d = planReplay(input(id)).duration;
      expect(d).toBeGreaterThanOrEqual(FULL_RUN_RANGE[0]);
      expect(d).toBeLessThanOrEqual(FULL_RUN_RANGE[1]);
    }
  });

  it('every possible full run (gate reached) stays in range across all HP/damage levels', () => {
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
    expect(lines).toContain('Fork 1, lane 1: trap. Crew HP 60 of 100.');
    expect(lines).toContain('Fork 2, lane 1: clear. +200 gold.');
    expect(lines).toContain('Gate: vault found, 450 gold.');
    expect(lines.at(-1)).toBe('Raid over: 3 stars, 1,650 gold nicked.');
  });

  it('defender lines name the attacker', () => {
    const plan = planReplay(input('defender'));
    const lines = plan.beats.map((b) => narrate(b, plan)).filter(Boolean);
    expect(lines[0]).toBe('pip.eth is sneaking into your burrow.');
    expect(lines).toContain('pip.eth walked lane 1 at fork 1: trap. Crew HP 60 of 100.');
  });

  it('never mentions gold as anything but gold', () => {
    for (const s of SCENARIOS) {
      const plan = planReplay(s.input);
      for (const b of plan.beats) expect(narrate(b, plan) ?? '').not.toMatch(/token|cUSDT|\$/i);
    }
  });
});
