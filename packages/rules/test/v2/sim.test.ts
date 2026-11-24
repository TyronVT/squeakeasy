// The simulator's fast evaluator and belief must agree with the rules package.
import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, answerSniff, covers, manifestOf, resolveRaid, type Lane, type Layout } from '../../src/v2';
import { Belief } from '../../sim/belief';
import { DEFENDERS } from '../../sim/defenders';
import { evalCtx, evalPlan, toParticles } from '../../sim/plan';
import { answer, qKey } from '../../sim/questions';
import { questionPool } from '../../sim/raiders';
import { rng } from '../rng';
import { P, lay, randomCrew, randomLayout, randomRoute } from './helpers';

const stakes = { store: 1600, vault: 1600 };

describe('simulator', () => {
  it.each([false, true])('fast evaluator matches resolveRaid loot (hitDropsSlice %s)', (hitDropsSlice) => {
    const rand = rng(0x51);
    const cfg = { ...DEFAULT_RULES, hitDropsSlice };
    const ctx = evalCtx(cfg, stakes);
    for (let i = 0; i < 3000; i++) {
      const layout = randomLayout(rand);
      const route = randomRoute(rand);
      const crew = randomCrew(rand);
      const o = resolveRaid(route, crew, layout, stakes.store, stakes.vault, 'rival', cfg);
      expect(evalPlan(ctx, toParticles([layout]), crew, route)).toBe(o.storeLoot + o.vaultLoot);
    }
  });

  it('defender bots stay within budget and the belief always admits the true layout', () => {
    const rand = rng(0x52);
    for (const d of DEFENDERS) {
      for (let i = 0; i < 60; i++) {
        const layout = d.make(rand, DEFAULT_RULES);
        const m = manifestOf(layout);
        const spent = Object.entries(m).reduce((s, [k, n]) => s + n * DEFAULT_RULES.cost[k as keyof typeof m], 0);
        expect(spent).toBeLessThanOrEqual(DEFAULT_RULES.baseBudget);

        const b = new Belief(m);
        const pool = [...questionPool('A6+B'), ...questionPool('C'), ...questionPool('S')];
        const q = pool[Math.floor(rand() * pool.length)] ?? { family: 'vaultUpper' as const };
        b.observeSniff(q, answer(layout, q));
        const route = randomRoute(rand);
        const crew = randomCrew(rand);
        b.observeRaid(route, crew, resolveRaid(route, crew, layout, 0, 0), DEFAULT_RULES);
        // Every sampled layout explains the observations exactly as the true one does.
        for (const s of b.sample(rand, 20) as Layout[]) {
          expect(manifestOf(s)).toEqual(m);
          expect(answer(s, q)).toBe(answer(layout, q));
          expect(resolveRaid(route, crew, s, 0, 0)).toEqual(resolveRaid(route, crew, layout, 0, 0));
        }
      }
    }
  });

  it('adaptive keeps its manifest when it re-rigs', () => {
    const rand = rng(0x53);
    const adaptive = DEFENDERS.find((d) => d.rerig);
    for (let i = 0; i < 200; i++) {
      const layout = adaptive?.make(rand, DEFAULT_RULES) as Layout;
      const route = randomRoute(rand);
      const next = adaptive?.rerig?.(rand, DEFAULT_RULES, layout, route, randomCrew(rand)) as Layout;
      expect(manifestOf(next)).toEqual(manifestOf(layout));
      expect(next.vault).not.toBe(route[6]);
    }
  });

  it('keeps the dropped element family for the report: hazards and guards of that element in the range', () => {
    const rigged = lay([P('spike', 0), P('grate', 1), P('grate', 2), P('guardFrost', 3), P('empty'), P('axe', 0)], 2);
    const el = (element: 'ember' | 'iron' | 'frost', from: number, to: number) => answer(rigged, { family: 'element', element, from, to });
    expect(el('ember', 0, 1)).toBe(1);
    expect(el('ember', 3, 5)).toBe(0);
    expect(el('frost', 3, 3)).toBe(1);
    expect(el('iron', 0, 4)).toBe(0);
    expect(el('iron', 5, 5)).toBe(1);
  });

  it('asks the scout and the vault question through the rules, with the same answers it always gave', () => {
    const rand = rng(0x54);
    const pool = questionPool('S+B');
    expect(pool.map(qKey)).toEqual(['s00', 's01', 's02', 's03', 's30', 's31', 's32', 's33', 'V']);
    for (let i = 0; i < 2000; i++) {
      const layout = randomLayout(rand);
      for (const q of pool) {
        if (q.family !== 'scout' && q.family !== 'vaultUpper') throw new Error('unexpected family');
        expect(answer(layout, q)).toBe(answerSniff(layout, q));
        if (q.family === 'scout') {
          // The simulator's original scout: bit i when fork from+i covers the lane.
          let mask = 0;
          for (let k = 0; k < 3; k++) if (covers(layout.forks[q.from + k] ?? P('empty'), q.lane as Lane)) mask |= 1 << k;
          expect(answer(layout, q)).toBe(mask);
        } else {
          expect(answer(layout, q)).toBe(layout.vault < 2 ? 1 : 0);
        }
      }
    }
  });
});
