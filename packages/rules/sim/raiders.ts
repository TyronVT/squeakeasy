// Raider bots (PIVOT §5) and the decisions they make. Decisions that depend only on public
// information (manifest, sniff answers) are cached per key, with seeds derived from the key.
import {
  COLUMNS,
  ELEMENTS,
  FORKS,
  HAZARD_ELEMENTS,
  LANES,
  manifestOf,
  resolveRaid,
  type Crew,
  type Element,
  type Lane,
  type Layout,
  type Manifest,
  type RaidOutcome,
  type Route,
  type RulesConfig,
} from '../src/v2';
import { Belief } from './belief';
import { answer, qKey, type SimQuestion } from './questions';
import { manifestKey, type DefenderBot } from './defenders';
import {
  allCrews,
  bestPlan,
  evalCrewRandomRoutes,
  evalCtx,
  quickValue,
  randomRoutes,
  subset,
  toParticles,
  type EvalCtx,
  type Plan,
  type Stakes,
} from './plan';
import { hashSeed, pick, randInt, rng, type Rand } from './rng';

export type SniffVariant = 'A2' | 'A3' | 'A6' | 'B' | 'A3+B' | 'A6+B' | 'C' | 'C+B';
/** PIVOT §2.5 families. */
export const SNIFF_VARIANTS: SniffVariant[] = ['A2', 'A3', 'A6', 'B', 'A3+B', 'A6+B'];
/** Exploratory lane family, reported separately and never chosen by the gates. */
export const EXPLORATORY_VARIANTS: SniffVariant[] = ['C', 'C+B'];

export function questionPool(v: SniffVariant): SimQuestion[] {
  const span = v.startsWith('A2') ? 2 : v.startsWith('A3') ? 3 : v.startsWith('A6') ? 6 : 0;
  const qs: SimQuestion[] = [];
  if (v.startsWith('C')) {
    for (let fork = 0; fork < FORKS; fork++) for (let lane = 0; lane < LANES; lane++) qs.push({ family: 'cell', fork, lane: lane as Lane });
  }
  for (const element of HAZARD_ELEMENTS) {
    for (let from = 0; from < FORKS; from++) {
      for (let to = from; to < FORKS && to - from + 1 <= span; to++) qs.push({ family: 'element', element, from, to });
    }
  }
  if (v.includes('B')) qs.push({ family: 'vaultUpper' });
  return qs;
}


/** Particles used per cached decision and per repeat-raid decision. */
const K_CREW = 1000;
const K_QUESTION = 400;
const K_PLAN = 400;
const K_REPEAT = 160;
const QUESTION_CREWS = 8;

export interface ManifestDecision {
  best: Crew;
  worst: Crew;
  /** Crews ranked best first by expected loot with a random route. */
  ranked: Crew[];
}

export class Brain {
  readonly ctx: EvalCtx;
  readonly crews: Crew[];
  private readonly manifestCache = new Map<string, ManifestDecision>();
  private readonly questionCache = new Map<string, SimQuestion | null>();
  private readonly planCache = new Map<string, Plan>();

  constructor(
    readonly cfg: RulesConfig,
    readonly stakes: Stakes,
    readonly elements: readonly Element[] = ELEMENTS,
  ) {
    this.ctx = evalCtx(cfg, stakes);
    this.crews = allCrews(elements);
  }

  /** Best (and worst) crew for a published manifest, assuming a random route. */
  manifestDecision(m: Manifest, key: string): ManifestDecision {
    let d = this.manifestCache.get(key);
    if (!d) {
      const rand = rng(hashSeed(`crew|${key}`));
      const P = toParticles(new Belief(m).sample(rand, K_CREW));
      const routes = randomRoutes(rand, K_CREW);
      const scored = this.crews.map((crew) => ({ crew, v: evalCrewRandomRoutes(this.ctx, P, crew, routes) }));
      scored.sort((a, b) => b.v - a.v);
      d = {
        best: (scored[0] as { crew: Crew }).crew,
        worst: (scored[scored.length - 1] as { crew: Crew }).crew,
        ranked: scored.map((s) => s.crew),
      };
      this.manifestCache.set(key, d);
    }
    return d;
  }

  private beliefFor(m: Manifest, history: readonly { q: SimQuestion; a: boolean }[]): Belief {
    const b = new Belief(m);
    for (const h of history) b.observeSniff(h.q, h.a);
    return b;
  }

  /** The question with the highest expected loot after hearing its answer, or null if none helps. */
  private chooseQuestion(m: Manifest, key: string, v: SniffVariant, history: { q: SimQuestion; a: boolean }[]): SimQuestion | null {
    const ck = `${v}|${key}|${history.map((h) => qKey(h.q) + (h.a ? 'y' : 'n')).join(',')}`;
    if (this.questionCache.has(ck)) return this.questionCache.get(ck) ?? null;
    const rand = rng(hashSeed(`q|${ck}`));
    const layouts = this.beliefFor(m, history).sample(rand, K_QUESTION);
    const P = toParticles(layouts);
    const crews = this.manifestDecision(m, key).ranked.slice(0, QUESTION_CREWS);
    let best: SimQuestion | null = null;
    let bestV = quickValue(this.ctx, P, crews) + 1e-6;
    for (const q of questionPool(v)) {
      const yes: number[] = [];
      const no: number[] = [];
      layouts.forEach((l, i) => (answer(l, q) ? yes : no).push(i));
      if (yes.length === 0 || no.length === 0) continue;
      const val =
        (yes.length * quickValue(this.ctx, subset(P, yes), crews) + no.length * quickValue(this.ctx, subset(P, no), crews)) /
        layouts.length;
      if (val > bestV) {
        bestV = val;
        best = q;
      }
    }
    this.questionCache.set(ck, best);
    return best;
  }

  /** Manifest, then up to `n` sniffs, then the best crew order and route for what it now believes. */
  sniffPlan(layout: Layout, v: SniffVariant, n: number): { plan: Plan; asked: number } {
    const m = manifestOf(layout);
    const key = manifestKey(layout);
    const history: { q: SimQuestion; a: boolean }[] = [];
    for (let s = 0; s < n; s++) {
      const q = this.chooseQuestion(m, key, v, history);
      if (!q) break;
      history.push({ q, a: answer(layout, q) });
    }
    const pk = `${key}|${history.map((h) => qKey(h.q) + (h.a ? 'y' : 'n')).join(',')}`;
    let plan = this.planCache.get(pk);
    if (!plan) {
      const rand = rng(hashSeed(`plan|${pk}`));
      plan = bestPlan(this.ctx, toParticles(this.beliefFor(m, history).sample(rand, K_PLAN)), this.crews);
      this.planCache.set(pk, plan);
    }
    return { plan, asked: history.length };
  }

  /** Plan for a second raid on a layout believed unchanged since `first`. */
  repeatPlan(rand: Rand, m: Manifest, first: { route: Route; crew: Crew; outcome: RaidOutcome }): Plan {
    const b = new Belief(m);
    b.observeRaid(first.route, first.crew, first.outcome, this.cfg);
    return bestPlan(this.ctx, toParticles(b.sample(rand, K_REPEAT)), this.crews);
  }

  perfectPlan(layout: Layout): Plan {
    return bestPlan(this.ctx, toParticles([layout]), this.crews, 1);
  }

  randomCrew(rand: Rand): Crew {
    return [pick(rand, this.elements), pick(rand, this.elements), pick(rand, this.elements)];
  }
}

export function randomRoute(rand: Rand): Route {
  return Array.from({ length: COLUMNS }, () => randInt(rand, LANES) as Lane);
}

export interface RaidSample {
  loot: number;
  storeLoot: number;
  vaulted: boolean;
  stars: number;
  survived: boolean;
}

export function sample(o: RaidOutcome): RaidSample {
  return {
    loot: o.storeLoot + o.vaultLoot,
    storeLoot: o.storeLoot,
    vaulted: o.vaulted,
    stars: o.stars,
    survived: (o.hpAfter[FORKS - 1] ?? 0) > 0,
  };
}

export interface RaiderBot {
  name: string;
  about: string;
  /** One raid (or for `repeat`, the second raid; the first is reported in `first`). */
  raid(ctx: RaidCtx): { main: RaidSample; first?: RaidSample; worstCrew?: RaidSample };
}

export interface RaidCtx {
  rand: Rand;
  brain: Brain;
  cfg: RulesConfig;
  stakes: Stakes;
  layout: Layout;
  defender: DefenderBot;
}

const go = (c: RaidCtx, route: Route, crew: Crew, layout = c.layout): RaidOutcome =>
  resolveRaid(route, crew, layout, c.stakes.store, c.stakes.vault, 'rival', c.cfg);

export const blind: RaiderBot = {
  name: 'blind',
  about: 'Random crew, random route (today’s game).',
  raid: (c) => ({ main: sample(go(c, randomRoute(c.rand), c.brain.randomCrew(c.rand))) }),
};

export const manifestBot: RaiderBot = {
  name: 'manifest',
  about: 'Best crew for the published manifest, random route.',
  raid(c) {
    const d = c.brain.manifestDecision(manifestOf(c.layout), manifestKey(c.layout));
    const route = randomRoute(c.rand);
    return { main: sample(go(c, route, d.best)), worstCrew: sample(go(c, route, d.worst)) };
  },
};

export const sniffBot = (v: SniffVariant, n: number): RaiderBot => ({
  name: `sniff${n}-${v}`,
  about: `Manifest, then ${n} sniff${n > 1 ? 's' : ''} (${v}), each the question worth the most expected loot; then best crew order and route.`,
  raid(c) {
    const { plan } = c.brain.sniffPlan(c.layout, v, n);
    return { main: sample(go(c, plan.route, plan.crew)) };
  },
});

export const repeatBot: RaiderBot = {
  name: 'repeat',
  about: 'Raids once as `manifest`, then again planning on that raid’s result as if the layout were unchanged.',
  raid(c) {
    const m = manifestOf(c.layout);
    const crew = c.brain.manifestDecision(m, manifestKey(c.layout)).best;
    const route = randomRoute(c.rand);
    const o1 = go(c, route, crew);
    const second = c.defender.rerig ? c.defender.rerig(c.rand, c.cfg, c.layout, route, crew) : c.layout;
    const plan = c.brain.repeatPlan(c.rand, m, { route, crew, outcome: o1 });
    return { main: sample(go(c, plan.route, plan.crew, second)), first: sample(o1) };
  },
};

export const perfectBot: RaiderBot = {
  name: 'perfect',
  about: 'Sees the layout. The ceiling.',
  raid(c) {
    const plan = c.brain.perfectPlan(c.layout);
    return { main: sample(go(c, plan.route, plan.crew)) };
  },
};
