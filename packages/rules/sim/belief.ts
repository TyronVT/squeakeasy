// A raider's belief about a sealed layout: exact over which kind sits at which fork (every distinct
// arrangement of the manifest's pieces), and per fork/kind lane weights, plus vault-lane weights.
// Prior: the defender's positions are uniform (the raider knows the manifest and nothing else).
import {
  FORKS as FORKS_,
  GATE as GATE_,
  LANES as LANES_,
  PIECE_KINDS as PIECE_KINDS_,
  PLACED_KINDS as PLACED_KINDS_,
  covers,
  forkResult,
  leadAt,
  type Crew,
  type Lane,
  type Layout,
  type Manifest,
  type PieceKind,
  type RaidOutcome,
  type Route,
  type RulesConfig,
} from '../src/v2';

// Local copies: imported bindings are getters under tsx, far too slow in the hot loops.
const FORKS = FORKS_;
const GATE = GATE_;
const LANES = LANES_;
const PIECE_KINDS = PIECE_KINDS_;
const PLACED_KINDS = PLACED_KINDS_;
import { SCOUT_SPAN, answerElement, type SimQuestion } from './questions';
import type { Rand } from './rng';

const K = PIECE_KINDS.length;

function permutations(items: PieceKind[]): PieceKind[][] {
  const counts = new Map<PieceKind, number>();
  for (const it of items) counts.set(it, (counts.get(it) ?? 0) + 1);
  const out: PieceKind[][] = [];
  const cur: PieceKind[] = [];
  const rec = (): void => {
    if (cur.length === items.length) {
      out.push(cur.slice());
      return;
    }
    for (const [k, n] of counts) {
      if (n === 0) continue;
      counts.set(k, n - 1);
      cur.push(k);
      rec();
      cur.pop();
      counts.set(k, n);
    }
  };
  rec();
  return out;
}

export class Belief {
  readonly arrangements: PieceKind[][];
  /** Sniff-filter weight per arrangement (0 or 1). */
  readonly armW: Float64Array;
  /** laneW[(j * K + kindIdx) * LANES + lane]. */
  readonly laneW: Float64Array;
  readonly vaultW: Float64Array;

  constructor(readonly manifest: Manifest) {
    const items: PieceKind[] = [];
    for (const k of PLACED_KINDS) for (let i = 0; i < manifest[k]; i++) items.push(k);
    while (items.length < FORKS) items.push('empty');
    this.arrangements = permutations(items);
    this.armW = new Float64Array(this.arrangements.length).fill(1);
    this.laneW = new Float64Array(FORKS * K * LANES).fill(1);
    this.vaultW = new Float64Array(LANES).fill(1);
  }

  private laneSum(j: number, kind: PieceKind): number {
    const base = (j * K + PIECE_KINDS.indexOf(kind)) * LANES;
    let s = 0;
    for (let l = 0; l < LANES; l++) s += this.laneW[base + l] ?? 0;
    return s;
  }

  /** Posterior weight of each arrangement. */
  weights(): Float64Array {
    const sums = new Float64Array(FORKS * K);
    for (let j = 0; j < FORKS; j++) for (let k = 0; k < K; k++) sums[j * K + k] = this.laneSum(j, PIECE_KINDS[k] as PieceKind);
    const w = new Float64Array(this.arrangements.length);
    this.arrangements.forEach((arr, a) => {
      let x = this.armW[a] ?? 0;
      for (let j = 0; j < FORKS && x > 0; j++) x *= sums[j * K + PIECE_KINDS.indexOf(arr[j] as PieceKind)] ?? 0;
      w[a] = x;
    });
    return w;
  }

  /** Keep only pieces at fork j whose cover of `lane` equals `blocked`. */
  private observeCell(j: number, lane: Lane, blocked: boolean): void {
    for (let k = 0; k < K; k++) {
      for (let l = 0; l < LANES; l++) {
        const hit = covers({ kind: PIECE_KINDS[k] as PieceKind, lane: l as Lane }, lane);
        if (hit !== blocked) this.laneW[(j * K + k) * LANES + l] = 0;
      }
    }
  }

  /** Condition on a sniff's answer (0/1, or a scout's bitmask). */
  observeSniff(q: SimQuestion, answer: number): void {
    if (q.family === 'cell') return this.observeCell(q.fork, q.lane, answer === 1);
    if (q.family === 'scout') {
      for (let i = 0; i < SCOUT_SPAN; i++) this.observeCell(q.from + i, q.lane, ((answer >> i) & 1) === 1);
      return;
    }
    if (q.family === 'vaultUpper') {
      for (let l = 0; l < LANES; l++) if ((l < 2) !== (answer === 1)) this.vaultW[l] = 0;
      return;
    }
    const vault = 0 as Lane;
    this.arrangements.forEach((arr, a) => {
      const layout: Layout = { forks: arr.map((kind) => ({ kind, lane: 0 as Lane })), vault };
      if ((answerElement(layout, q) === 1) !== (answer === 1)) this.armW[a] = 0;
    });
  }

  /** Condition on what a raid revealed (forks reached, their events and damage; the gate). */
  observeRaid(route: Route, crew: Crew, o: RaidOutcome, cfg: RulesConfig): void {
    let hp = o.hpStart;
    for (let j = 0; j < FORKS; j++) {
      if (hp <= 0) break;
      const ev = o.forkEvents[j];
      const dmg = hp - (o.hpAfter[j] ?? 0);
      for (let k = 0; k < K; k++) {
        for (let l = 0; l < LANES; l++) {
          const r = forkResult({ kind: PIECE_KINDS[k] as PieceKind, lane: l as Lane }, route[j] as Lane, leadAt(crew, j), cfg);
          if (r.event !== ev || Math.min(hp, r.damage) !== dmg) this.laneW[(j * K + k) * LANES + l] = 0;
        }
      }
      hp = o.hpAfter[j] ?? 0;
    }
    if (hp > 0) {
      const g = route[GATE] as Lane;
      for (let l = 0; l < LANES; l++) if ((l === g) !== o.vaulted) this.vaultW[l] = 0;
    }
  }

  /** Draw layouts from the posterior. */
  sample(rand: Rand, n: number): Layout[] {
    const w = this.weights();
    const cum = new Float64Array(w.length);
    let t = 0;
    w.forEach((x, i) => (cum[i] = t += x));
    if (t <= 0) throw new Error('belief has no consistent layout');
    const vt = this.vaultW.reduce((a, b) => a + b, 0);
    const out: Layout[] = [];
    for (let s = 0; s < n; s++) {
      const u = rand() * t;
      let lo = 0;
      let hi = w.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if ((cum[mid] ?? 0) > u) hi = mid;
        else lo = mid + 1;
      }
      const arr = this.arrangements[lo] as PieceKind[];
      const forks = arr.map((kind, j) => {
        const base = (j * K + PIECE_KINDS.indexOf(kind)) * LANES;
        return { kind, lane: drawLane(rand, this.laneW, base) };
      });
      out.push({ forks, vault: drawLane(rand, this.vaultW, 0, vt) });
    }
    return out;
  }
}

function drawLane(rand: Rand, w: Float64Array, base: number, total?: number): Lane {
  let t = total ?? 0;
  if (total === undefined) for (let l = 0; l < LANES; l++) t += w[base + l] ?? 0;
  let u = rand() * t;
  let last = 0;
  for (let l = 0; l < LANES; l++) {
    const x = w[base + l] ?? 0;
    if (x <= 0) continue;
    last = l;
    u -= x;
    if (u < 0) return l as Lane;
  }
  return last as Lane;
}
