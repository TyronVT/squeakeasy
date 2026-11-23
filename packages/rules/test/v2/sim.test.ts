// The simulator's fast evaluator and belief must agree with the rules package.
import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, manifestOf, resolveRaid, type Layout } from '../../src/v2';
import { Belief } from '../../sim/belief';
import { DEFENDERS } from '../../sim/defenders';
import { evalCtx, evalPlan, toParticles } from '../../sim/plan';
import { answer } from '../../sim/questions';
import { questionPool } from '../../sim/raiders';
import { rng } from '../rng';
import { randomCrew, randomLayout, randomRoute } from './helpers';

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
});
