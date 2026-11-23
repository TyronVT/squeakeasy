// Fast expected-loot evaluation of a (crew, route) against a set of layouts, and a planner that
// picks crew order and route. Semantics match `resolveRaid` (checked in test/v2/sim.test.ts).
import {
  COLUMNS as COLUMNS_,
  ELEMENTS as ELEMENTS_,
  FORKS as FORKS_,
  GATE as GATE_,
  LANES as LANES_,
  PIECE_KINDS as PIECE_KINDS_,
  STORE_SLICE_DIV as STORE_SLICE_DIV_,
  VAULT_LOOT_DIV as VAULT_LOOT_DIV_,
  covers,
  forkResult,
  type Crew,
  type Element,
  type Lane,
  type Layout,
  type Route,
  type RulesConfig,
} from '../src/v2';

// Local copies: imported bindings are getters under tsx, far too slow in the hot loops.
const COLUMNS = COLUMNS_;
const ELEMENTS = ELEMENTS_;
const FORKS = FORKS_;
const GATE = GATE_;
const LANES = LANES_;
const PIECE_KINDS = PIECE_KINDS_;
const STORE_SLICE_DIV = STORE_SLICE_DIV_;
const VAULT_LOOT_DIV = VAULT_LOOT_DIV_;
import { randInt, type Rand } from './rng';

export interface Stakes {
  store: number;
  vault: number;
}

/** Layouts flattened for speed: cov[p * 24 + j * 4 + lane] = kind index covering that cell, or -1. */
export interface Particles {
  n: number;
  cov: Int8Array;
  vault: Uint8Array;
}

export function toParticles(layouts: readonly Layout[]): Particles {
  const n = layouts.length;
  const cov = new Int8Array(n * FORKS * LANES).fill(-1);
  const vault = new Uint8Array(n);
  layouts.forEach((l, p) => {
    vault[p] = l.vault;
    l.forks.forEach((f, j) => {
      for (let lane = 0; lane < LANES; lane++) {
        if (covers(f, lane as Lane)) cov[p * 24 + j * LANES + lane] = PIECE_KINDS.indexOf(f.kind);
      }
    });
  });
  return { n, cov, vault };
}

export function subset(P: Particles, idx: readonly number[]): Particles {
  const cov = new Int8Array(idx.length * 24);
  const vault = new Uint8Array(idx.length);
  idx.forEach((p, i) => {
    cov.set(P.cov.subarray(p * 24, p * 24 + 24), i * 24);
    vault[i] = P.vault[p] ?? 0;
  });
  return { n: idx.length, cov, vault };
}

/** Everything the evaluator needs from the rules config and stakes. */
export interface EvalCtx {
  hp: number;
  /** dmg[elementIdx * 8 + kindIdx]: damage of that kind against that lead, when it covers the walked lane. */
  dmg: Int32Array;
  slice: number;
  vaultLoot: number;
  /** A hit costs that fork's slice (RulesConfig.hitDropsSlice). */
  hitDrops: boolean;
}

export function evalCtx(cfg: RulesConfig, stakes: Stakes): EvalCtx {
  const dmg = new Int32Array(ELEMENTS.length * PIECE_KINDS.length);
  ELEMENTS.forEach((e, ei) =>
    PIECE_KINDS.forEach((k, ki) => {
      dmg[ei * PIECE_KINDS.length + ki] = forkResult({ kind: k, lane: 0 }, 0, e, cfg).damage;
    }),
  );
  return {
    hp: cfg.crewHp,
    dmg,
    slice: Math.floor(stakes.store / STORE_SLICE_DIV),
    vaultLoot: Math.floor(stakes.vault / VAULT_LOOT_DIV),
    hitDrops: cfg.hitDropsSlice,
  };
}

const crewIdx = (crew: Crew): number[] => crew.map((e) => ELEMENTS.indexOf(e));

function lootOne(ctx: EvalCtx, P: Particles, p: number, lead: number[], route: ArrayLike<number>, ro: number): number {
  let hp = ctx.hp;
  let loot = 0;
  const base = p * 24;
  for (let j = 0; j < FORKS; j++) {
    const k = P.cov[base + j * LANES + (route[ro + j] ?? 0)] ?? -1;
    if (k >= 0) {
      const d = ctx.dmg[(lead[j % 3] ?? 0) * 8 + k] ?? 0;
      if (d > 0) {
        hp -= d;
        if (hp <= 0) return loot;
        if (ctx.hitDrops) continue;
      }
    }
    loot += ctx.slice;
  }
  if (P.vault[p] === route[ro + GATE]) loot += ctx.vaultLoot;
  return loot;
}

/** Mean loot of one plan over all particles. */
export function evalPlan(ctx: EvalCtx, P: Particles, crew: Crew, route: Route): number {
  const lead = crewIdx(crew);
  let t = 0;
  for (let p = 0; p < P.n; p++) t += lootOne(ctx, P, p, lead, route, 0);
  return t / P.n;
}

/** Mean loot of a crew when particle p is walked by routes[p * 7 ..] (a random route per particle). */
export function evalCrewRandomRoutes(ctx: EvalCtx, P: Particles, crew: Crew, routes: Uint8Array): number {
  const lead = crewIdx(crew);
  let t = 0;
  for (let p = 0; p < P.n; p++) t += lootOne(ctx, P, p, lead, routes, p * COLUMNS);
  return t / P.n;
}

export function randomRoutes(rand: Rand, n: number): Uint8Array {
  const r = new Uint8Array(n * COLUMNS);
  for (let i = 0; i < r.length; i++) r[i] = randInt(rand, LANES);
  return r;
}

export function allCrews(elements: readonly Element[]): Crew[] {
  const out: Crew[] = [];
  for (const a of elements) for (const b of elements) for (const c of elements) out.push([a, b, c]);
  return out;
}

/** Route that, fork by fork, walks the lane with the least expected damage for that fork's lead; vault by vote. */
function greedyRoute(ctx: EvalCtx, P: Particles, crew: Crew): Route {
  const lead = crewIdx(crew);
  const route: Lane[] = [];
  for (let j = 0; j < FORKS; j++) {
    let best = 0;
    let bestD = Infinity;
    for (let lane = 0; lane < LANES; lane++) {
      let d = 0;
      for (let p = 0; p < P.n; p++) {
        const k = P.cov[p * 24 + j * LANES + lane] ?? -1;
        if (k >= 0) d += ctx.dmg[(lead[j % 3] ?? 0) * 8 + k] ?? 0;
      }
      if (d < bestD) {
        bestD = d;
        best = lane;
      }
    }
    route.push(best as Lane);
  }
  const votes = [0, 0, 0, 0];
  for (let p = 0; p < P.n; p++) votes[P.vault[p] ?? 0] = (votes[P.vault[p] ?? 0] ?? 0) + 1;
  route.push(votes.indexOf(Math.max(...votes)) as Lane);
  return route;
}

/** Coordinate ascent on the route, one column at a time. */
function polish(ctx: EvalCtx, P: Particles, crew: Crew, start: Route, startValue: number): { route: Route; value: number } {
  const route = start.slice();
  let value = startValue;
  for (let pass = 0; pass < 3; pass++) {
    let improved = false;
    for (let j = 0; j < COLUMNS; j++) {
      const keep = route[j] as Lane;
      for (let lane = 0; lane < LANES; lane++) {
        if (lane === keep) continue;
        route[j] = lane as Lane;
        const v = evalPlan(ctx, P, crew, route);
        if (v > value + 1e-9) {
          value = v;
          improved = true;
        } else {
          route[j] = keep;
        }
      }
    }
    if (!improved) break;
  }
  return { route, value };
}

export interface Plan {
  crew: Crew;
  route: Route;
  value: number;
}

/** Best (crew, route) against the particles: greedy route for every crew, then polish the top few. */
export function bestPlan(ctx: EvalCtx, P: Particles, crews: readonly Crew[], polishTop = 4): Plan {
  const scored = crews.map((crew) => {
    const route = greedyRoute(ctx, P, crew);
    return { crew, route, value: evalPlan(ctx, P, crew, route) };
  });
  scored.sort((a, b) => b.value - a.value);
  let best = scored[0] as Plan;
  for (const s of scored.slice(0, polishTop)) {
    const p = polish(ctx, P, s.crew, s.route, s.value);
    if (p.value > best.value) best = { crew: s.crew, ...p };
  }
  return best;
}

/** Quick value of the best plan (greedy routes, no polish): used to rank sniff questions. */
export function quickValue(ctx: EvalCtx, P: Particles, crews: readonly Crew[]): number {
  if (P.n === 0) return 0;
  let best = 0;
  for (const crew of crews) best = Math.max(best, evalPlan(ctx, P, crew, greedyRoute(ctx, P, crew)));
  return best;
}
