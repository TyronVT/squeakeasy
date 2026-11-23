// Defender bots (PIVOT §5). Each builds a layout within the rig budget; `rerig` (adaptive only)
// rebuilds it after a raid, seeing the raider's route and crew in the defense report.
import {
  FORKS,
  HAZARD_ELEMENTS,
  LANES,
  PIECES,
  PIECE_KINDS,
  PLACED_KINDS,
  budgetFor,
  forkResult,
  leadAt,
  type Crew,
  type ForkPiece,
  type HazardElement,
  type Lane,
  type Layout,
  type PieceKind,
  type PlacedKind,
  type Route,
  type RulesConfig,
} from '../src/v2';
import { pick, randInt, shuffle, type Rand } from './rng';

export interface DefenderBot {
  name: string;
  about: string;
  make(rand: Rand, cfg: RulesConfig): Layout;
  /** Adaptive bots re-rig after being raided. Others keep the layout. */
  rerig?(rand: Rand, cfg: RulesConfig, layout: Layout, route: Route, crew: Crew): Layout;
}

const GUARD_OF: Record<HazardElement, PlacedKind> = { ember: 'guardEmber', iron: 'guardIron', frost: 'guardFrost' };
const HAZARD_OF: Record<HazardElement, PlacedKind> = { ember: 'grate', iron: 'axe', frost: 'vent' };

/** Scatter pieces over random forks and lanes; the rest of the forks stay empty. */
function scatter(rand: Rand, pieces: PlacedKind[]): Layout {
  const kinds: PieceKind[] = pieces.slice(0, FORKS);
  while (kinds.length < FORKS) kinds.push('empty');
  shuffle(rand, kinds);
  return {
    forks: kinds.map((kind) => ({ kind, lane: (kind === 'empty' ? 0 : randInt(rand, LANES)) as Lane })),
    vault: randInt(rand, LANES) as Lane,
  };
}

/** Add `kind` while it fits the budget and a fork is free. */
function fill(pieces: PlacedKind[], kind: PlacedKind, cfg: RulesConfig, budget: number, max = FORKS): void {
  let spent = pieces.reduce((s, k) => s + cfg.cost[k], 0);
  let added = 0;
  while (pieces.length < FORKS && added < max && spent + cfg.cost[kind] <= budget) {
    pieces.push(kind);
    spent += cfg.cost[kind];
    added++;
  }
}

const random: DefenderBot = {
  name: 'random',
  about: 'Each fork in random order gets a uniformly random affordable piece (or stays empty); random lanes and vault.',
  make(rand, cfg) {
    let left = budgetFor(0, cfg);
    const pieces: PlacedKind[] = [];
    for (let j = 0; j < FORKS; j++) {
      const options = PIECE_KINDS.filter((k) => k === 'empty' || cfg.cost[k] <= left);
      const k = pick(rand, options);
      if (k !== 'empty') {
        pieces.push(k);
        left -= cfg.cost[k];
      }
    }
    return scatter(rand, pieces);
  },
};

const stacker = (e: HazardElement): DefenderBot => ({
  name: `stacker-${e}`,
  about: `All ${e}: one ${e} guard, then ${e} hazards, spikes with what is left.`,
  make(rand, cfg) {
    const budget = budgetFor(0, cfg);
    const pieces: PlacedKind[] = [];
    fill(pieces, GUARD_OF[e], cfg, budget, 1);
    fill(pieces, HAZARD_OF[e], cfg, budget);
    fill(pieces, 'spike', cfg, budget);
    return scatter(rand, pieces);
  },
});

const spreader: DefenderBot = {
  name: 'spreader',
  about: 'One hazard of each element, then either spikes, or a random guard plus spikes.',
  make(rand, cfg) {
    const budget = budgetFor(0, cfg);
    const pieces: PlacedKind[] = ['grate', 'axe', 'vent'];
    if (rand() < 0.5) fill(pieces, GUARD_OF[pick(rand, HAZARD_ELEMENTS)], cfg, budget, 1);
    fill(pieces, 'spike', cfg, budget);
    return scatter(rand, pieces);
  },
};

const guardHeavy: DefenderBot = {
  name: 'guard-heavy',
  about: 'As many guards (random elements) as fit, spikes with what is left.',
  make(rand, cfg) {
    const budget = budgetFor(0, cfg);
    const pieces: PlacedKind[] = [];
    for (let i = 0; i < FORKS; i++) fill(pieces, GUARD_OF[pick(rand, HAZARD_ELEMENTS)], cfg, budget, 1);
    fill(pieces, 'spike', cfg, budget);
    return scatter(rand, pieces);
  },
};

/**
 * Keeps the same pieces (so the manifest does not change) but moves them onto the lanes the last
 * raider walked, each at the fork where it hurts that raider's lead most; the vault moves off their back door.
 */
function rerigAgainst(rand: Rand, cfg: RulesConfig, layout: Layout, route: Route, crew: Crew): Layout {
  const pieces = layout.forks.map((f) => f.kind).filter((k): k is PlacedKind => k !== 'empty');
  const hurt = (kind: PlacedKind, j: number): number =>
    forkResult({ kind, lane: route[j] as Lane }, route[j] as Lane, leadAt(crew, j), cfg).damage;
  // Strongest pieces first, each to the free fork where it hurts most (ties: earliest fork).
  pieces.sort((a, b) => Math.max(...range().map((j) => hurt(b, j))) - Math.max(...range().map((j) => hurt(a, j))));
  const forks: (ForkPiece | null)[] = Array.from({ length: FORKS }, () => null);
  for (const kind of pieces) {
    let best = -1;
    for (let j = 0; j < FORKS; j++) if (forks[j] === null && (best < 0 || hurt(kind, j) > hurt(kind, best))) best = j;
    const walked = route[best] as Lane;
    // A guard covers its lane and the next, so it can stand on the walked lane or the one before.
    const lane = PIECES[kind].guard && rand() < 0.5 ? (((walked + LANES - 1) % LANES) as Lane) : walked;
    forks[best] = { kind, lane };
  }
  let vault = randInt(rand, LANES) as Lane;
  while (vault === route[6]) vault = randInt(rand, LANES) as Lane;
  return { forks: forks.map((f) => f ?? { kind: 'empty', lane: 0 }), vault };
}

const range = (): number[] => Array.from({ length: FORKS }, (_, j) => j);

const adaptive: DefenderBot = {
  name: 'adaptive',
  about: 'Builds like `random`; after each raid keeps its pieces but moves them onto the raider’s walked lanes, matched against their crew, and moves the vault.',
  make: random.make,
  rerig: rerigAgainst,
};

export const DEFENDERS: DefenderBot[] = [
  random,
  stacker('ember'),
  stacker('iron'),
  stacker('frost'),
  spreader,
  guardHeavy,
  adaptive,
];

export function manifestKey(layout: Layout): string {
  const counts = PLACED_KINDS.map((k) => layout.forks.filter((f) => f.kind === k).length);
  return counts.join('');
}
