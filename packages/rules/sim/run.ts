// P1 balance simulation (PIVOT §5). `pnpm --filter @squeakeasy/rules sim [--raids N] [--rounds a,b]`.
// Writes docs/balance/report.md and docs/balance/results.json.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ELEMENTS, unlockedElements, type Element, type RulesConfig } from '../src/v2';
import { DEFENDERS, type DefenderBot } from './defenders';
import { allCrews, evalCrewRandomRoutes, evalCtx, randomRoutes, toParticles, type Stakes } from './plan';
import {
  Brain,
  EXPLORATORY_VARIANTS,
  SNIFF_VARIANTS,
  blind,
  manifestBot,
  perfectBot,
  repeatBot,
  repeatDeckBot,
  sniffBot,
  type RaidSample,
  type RaiderBot,
  type SniffVariant,
} from './raiders';
import { writeReport } from './report';
import { ROUNDS, type Round } from './rounds';
import { hashSeed, rng } from './rng';

export const STAKES: Stakes = { store: 1600, vault: 1600 };

export interface Stat {
  n: number;
  loot: number;
  storeLoot: number;
  vaultRate: number;
  stars: number;
  survival: number;
}

class Acc {
  n = 0;
  loot = 0;
  storeLoot = 0;
  vaulted = 0;
  stars = 0;
  survived = 0;
  add(s: RaidSample): void {
    this.n++;
    this.loot += s.loot;
    this.storeLoot += s.storeLoot;
    this.vaulted += s.vaulted ? 1 : 0;
    this.stars += s.stars;
    this.survived += s.survived ? 1 : 0;
  }
  stat(): Stat {
    const n = this.n || 1;
    return {
      n: this.n,
      loot: this.loot / n,
      storeLoot: this.storeLoot / n,
      vaultRate: this.vaulted / n,
      stars: this.stars / n,
      survival: this.survived / n,
    };
  }
}

export interface PairResult {
  raider: string;
  defender: string;
  main: Stat;
  first?: Stat;
  worstCrew?: Stat;
  /** `repeat-deck` only: the second raid scored as a fresh `manifest` raid on the new slot. */
  fresh?: Stat;
}

export interface RoundResult {
  round: string;
  why: string;
  cfg: RulesConfig;
  /** Whiskers the vault question costs (absent in results saved before rounds 3–4: 1). */
  vaultCost?: number;
  /** Gate-eligible and exploratory sniff variants this round ran (absent in older results: derived from pairs). */
  variants?: SniffVariant[];
  exploratory?: SniffVariant[];
  raids: number;
  pairs: PairResult[];
  /** Mean loot of each crew composition (fixed, random route) per defender: G3. */
  crewTable: { defender: string; crews: { crew: string; loot: number }[] }[];
  /** Manifest bot with only L0 crew elements (plain, ember), per defender. */
  l0: PairResult[];
  seconds: number;
}

export function runPair(round: Round, raider: RaiderBot, defender: DefenderBot, brain: Brain, raids: number): PairResult {
  const rand = rng(hashSeed(`${round.name}|${raider.name}|${defender.name}`));
  const main = new Acc();
  const first = new Acc();
  const worst = new Acc();
  const fresh = new Acc();
  for (let i = 0; i < raids; i++) {
    const layout = defender.make(rand, round.cfg);
    const r = raider.raid({ rand, brain, cfg: round.cfg, stakes: STAKES, layout, defender });
    main.add(r.main);
    if (r.first) first.add(r.first);
    if (r.worstCrew) worst.add(r.worstCrew);
    if (r.fresh) fresh.add(r.fresh);
  }
  const out: PairResult = { raider: raider.name, defender: defender.name, main: main.stat() };
  if (first.n) out.first = first.stat();
  if (worst.n) out.worstCrew = worst.stat();
  if (fresh.n) out.fresh = fresh.stat();
  return out;
}

const crewName = (c: readonly Element[]): string => c.map((e) => e[0]?.toUpperCase()).join('');

function crewTable(round: Round, raids: number): RoundResult['crewTable'] {
  const ctx = evalCtx(round.cfg, STAKES);
  // Compositions: order does not matter against positions the raider cannot see.
  const comps = allCrews(ELEMENTS).filter((c) => ELEMENTS.indexOf(c[0]) <= ELEMENTS.indexOf(c[1]) && ELEMENTS.indexOf(c[1]) <= ELEMENTS.indexOf(c[2]));
  return DEFENDERS.filter((d) => !d.rerig).map((d) => {
    const rand = rng(hashSeed(`${round.name}|crews|${d.name}`));
    const P = toParticles(Array.from({ length: raids }, () => d.make(rand, round.cfg)));
    const routes = randomRoutes(rand, raids);
    const crews = comps
      .map((crew) => ({ crew: crewName(crew), loot: evalCrewRandomRoutes(ctx, P, crew, routes) }))
      .sort((a, b) => b.loot - a.loot);
    return { defender: d.name, crews };
  });
}

function raidersFor(): RaiderBot[] {
  const bots: RaiderBot[] = [blind, manifestBot];
  for (const v of [...SNIFF_VARIANTS, ...EXPLORATORY_VARIANTS]) bots.push(sniffBot(v, 1), sniffBot(v, 2));
  bots.push(repeatBot, repeatDeckBot, perfectBot);
  return bots;
}

function runRound(round: Round, raids: number, log: (s: string) => void): RoundResult {
  const t0 = performance.now();
  const brain = new Brain(round.cfg, STAKES, ELEMENTS, round.vaultCost);
  const pairs: PairResult[] = [];
  for (const raider of raidersFor()) {
    const t = performance.now();
    for (const d of DEFENDERS) pairs.push(runPair(round, raider, d, brain, raids));
    log(`  ${raider.name.padEnd(12)} ${((performance.now() - t) / 1000).toFixed(1)} s`);
  }
  const l0Brain = new Brain(round.cfg, STAKES, unlockedElements(0), round.vaultCost);
  const l0 = DEFENDERS.map((d) => runPair(round, { ...manifestBot, name: 'manifest-L0' }, d, l0Brain, raids));
  return {
    round: round.name,
    why: round.why,
    cfg: round.cfg,
    vaultCost: round.vaultCost,
    variants: SNIFF_VARIANTS,
    exploratory: EXPLORATORY_VARIANTS,
    raids,
    pairs,
    crewTable: crewTable(round, raids),
    l0,
    seconds: (performance.now() - t0) / 1000,
  };
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function main(): void {
  const raids = Number(arg('raids') ?? 20_000);
  const only = arg('rounds')?.split(',');
  const rounds = ROUNDS.filter((r) => !only || only.includes(r.name));
  const here = dirname(fileURLToPath(import.meta.url));
  const outDir = resolve(here, arg('out') ?? '../../../docs/balance');
  // `--save f.json` runs and saves rounds without a report; `--from a.json,b.json` reports saved rounds.
  // Together they let rounds run in parallel processes.
  const from = arg('from')?.split(',');
  const results: RoundResult[] = from ? from.flatMap((f) => JSON.parse(readFileSync(f, 'utf8')) as RoundResult[]) : [];
  if (!from) {
    for (const r of rounds) {
      console.log(`${r.name}: ${raids} raids per pair`);
      results.push(runRound(r, raids, console.log));
    }
  }
  const save = arg('save');
  if (save) {
    writeFileSync(save, JSON.stringify(results));
    return;
  }
  mkdirSync(outDir, { recursive: true });
  writeFileSync(resolve(outDir, 'results.json'), JSON.stringify({ stakes: STAKES, rounds: results }, null, 1) + '\n');
  writeFileSync(resolve(outDir, 'report.md'), writeReport(results, STAKES));
  console.log(`wrote ${outDir}/report.md`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
