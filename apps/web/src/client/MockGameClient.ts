// SPEC §5: the prototype's simulation (docs/prototype.html) behind the GameClient interface.
// Game rules come from @squeakeasy/rules; this file only keeps the world state and its clock.
// Pure TS (no React, no Pixi), so it runs in Vitest with an in-memory storage and no delays.
import {
  BASE_DECK,
  DAY_MIN,
  defenderTrophyDelta,
  ENERGY_MAX,
  ENERGY_REGEN_MIN,
  leagueFor,
  PRODUCTION_PER_HOUR,
  RERIG_FEE,
  RIVAL_PRODUCTION_PER_HOUR,
  RIVAL_RERIG_CHANCE,
  RIVAL_STORE_CAP,
  SHIELD_MIN,
  SLEEP_SPLIT,
  STORE_CAP,
} from '@squeakeasy/rules';
import {
  answerSniff,
  budgetFor,
  crewAllowed,
  DEFAULT_RULES,
  describeSniff,
  effectiveLayout,
  ELEMENTS,
  FORKS,
  fullWhiskers,
  issueRevenge,
  LANES,
  manifestProblem,
  packLayout,
  packRoute,
  packSniff,
  raidEnergyCost,
  resolveRaid,
  revealedCells,
  REVENGE_TTL_MIN,
  revengeExpiresAt,
  revengeMinutesLeft,
  revengeProblem,
  revengeStatus,
  SCOUT_STARTS,
  sealSniffRoom,
  settleWhiskers,
  shuttersBlock,
  sniffCost,
  sniffProblem,
  spendWhiskers,
  unlockedElements,
  unlockedKinds,
  UPGRADE_KEYS,
  UPGRADES,
  // Not a React hook: the rules' "spend a revenge token" (renamed so the hooks lint leaves it alone).
  useRevenge as spendRevenge,
  whiskerCap,
  whiskersAt,
  type Crew,
  type Element,
  type Lane,
  type Layout,
  type Manifest,
  type RevengeToken,
  type Route,
  type SniffQuestion,
  type TargetKind,
  type UpgradeKey,
  type WhiskerState,
} from '@squeakeasy/rules/v2';
import {
  CHECKLIST,
  NO_CAMP_SNIFF,
  STAGE_DELAY_MS,
  type ChainLogEntry,
  type ChecklistKey,
  type DefenseReport,
  type GameClient,
  type GameMinutes,
  type IntelDot,
  type LayoutSlot,
  type LoopPhase,
  type MockLatency,
  type PlayerState,
  type RaidResult,
  type RaidStage,
  type RevengeEntry,
  type SniffOnYou,
  type SniffReceipt,
  type SniffRecord,
  type TargetSummary,
  type TxReceipt,
} from './GameClient';
import { cloneLayout, manifestText, randomRig, type LayoutLevels, type LayoutStyle } from './layouts';
import { newestRevengeFirst, recentSniffs } from './recent';
import { fakeHandle, shortHandle } from './handles';

/** v2 since P4 (rules v2 layouts, manifests and crews). A v1 save is dropped on load. */
export const STORAGE_KEY = 'squeakeasy.mock.v2';
/** Keys of older schemas, removed on first load so they don't linger in storage. */
const OLD_STORAGE_KEYS = ['squeakeasy.mock.v1'] as const;
/**
 * Fault switch for e2e: set this storage key to `raid` and the next raid() fails mid-transaction
 * (after `submitted`), like a chain revert. Read live on each raid, so a test can flip it after
 * the page has loaded. Mock only: the chain client never reads it.
 */
export const FAULT_KEY = 'squeakeasy.mock.fault';
export const RAID_FAULT_MESSAGE = 'The raid transaction reverted. Nothing was spent.';
const PLAYER_NAME = 'you';
/** The player's id in revenge tokens (rivals and camps use their target id). */
const ME = 'you';
const START_MINUTE = 480; // Day 1 · 08:00
/** Used and expired revenge tokens stay listed this long after they stop working, then drop off. */
const REVENGE_KEEP_MIN = DAY_MIN;
/** At most this many revenge tokens are kept. */
const REVENGE_KEEP = 8;
/** Chance that a rival sniffs your burrow before raiding it (always before the first raid on you, for the demo). */
const RIVAL_SNIFF_CHANCE = 0.6;

/** One sealed layout of a mock rival or camp. */
interface MockRig {
  layout: Layout;
  manifest: Manifest;
  /** Unique per seal: a re-rig (or a new camp) gets a new one, which resets the sniff limit. */
  seal: number;
}

/** The player's sniffs on one seal of one target. */
interface MockSniffs {
  /** Whiskers spent on this seal (counts against `SNIFFS_PER_SEAL`). */
  spent: number;
  asked: SniffRecord[];
}

interface MockTarget {
  id: string;
  name: string;
  kind: TargetKind;
  trophies: number;
  /** `kinds` and `budget` upgrade levels: what their layouts may hold. */
  levels: LayoutLevels;
  /** Rig points (camps get less than a player's budget). */
  budget: number;
  /** How they rig (and re-rig) their layouts. */
  style: LayoutStyle;
  deck: MockRig[];
  next: number;
  store: number;
  vault: number;
  shieldUntil: GameMinutes;
  cleared: boolean;
}

/** A rival's sniff on the player's burrow (P7: the defender's side of a sniff). */
interface MockSniffOnYou {
  /** The rival's target id. */
  by: string;
  question: SniffQuestion;
  at: GameMinutes;
  slot: number;
}

/** Everything the mock persists. Bump `v` on breaking changes (old saves are dropped). */
export interface MockWorld {
  v: 2;
  /** RNG state (mulberry32). */
  rng: number;
  t: GameMinutes;
  store: number;
  vault: number;
  energy: number;
  /** Minutes accumulated toward the next energy point. */
  eAcc: number;
  trophies: number;
  levels: Record<UpgradeKey, number>;
  deck: LayoutSlot[];
  next: number;
  shieldUntil: GameMinutes;
  builder: { key: UpgradeKey; start: GameMinutes; done: GameMinutes } | null;
  targets: MockTarget[];
  intel: Record<string, IntelDot[]>;
  log: ChainLogEntry[];
  done: Record<ChecklistKey, boolean>;
  phase: LoopPhase;
  report: DefenseReport | null;
  reportUnseen: boolean;
  /** Counter for unique log handles. */
  seq: number;
  /** The player's whiskers (lazy regen in game time, rules v2 `whiskersAt`). */
  whisk: WhiskerState;
  /** The player's sniffs, by `${targetId}#${seal}`. Pruned when a seal goes away. */
  sniffs: Record<string, MockSniffs>;
  /** Revenge tokens the player holds, newest first (holder `you`, rival = a target id). */
  revenge: RevengeToken<string>[];
  /** Raid id of `report` (its revenge token's id), or null. */
  reportRaidId: string | null;
  /** Counters for raid ids and seal ids. */
  raidSeq: number;
  sealSeq: number;
  /**
   * A second RNG state for rivals' sniffs on you, so adding them left the main stream (layouts, routes,
   * outcomes) exactly as it was.
   */
  srng: number;
  /** Rivals' sniffs on the player, newest first (pruned to `SNIFFED_KEEP_MIN` / `SNIFFED_KEEP`). */
  sniffedBy: MockSniffOnYou[];
}

export interface MockOptions {
  /** Where to persist (default: window.localStorage when available). `null` = memory only. */
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  latency?: MockLatency;
  /** Stage delay hook (tests pass an instant one). */
  delay?: (ms: number) => Promise<void>;
  /** Seed for a fresh world. */
  seed?: number;
}

const sleepMs = (ms: number) => new Promise<void>((res) => setTimeout(res, ms));

function defaultStorage(): MockOptions['storage'] {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** mulberry32 step on a persisted state. */
function nextRandom(w: { rng: number }): number {
  w.rng = (w.rng + 0x6d2b79f5) >>> 0;
  let t = w.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** A step of the side stream (rivals' sniffs on you). */
function nextSideRandom(w: { srng: number }): number {
  const s = { rng: w.srng };
  const r = nextRandom(s);
  w.srng = s.rng;
  return r;
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Give a freshly rigged layout its seal id. */
function sealRig(w: { sealSeq: number }, rig: { layout: Layout; manifest: Manifest }): MockRig {
  w.sealSeq = (w.sealSeq || 0) + 1;
  return { layout: rig.layout, manifest: rig.manifest, seal: w.sealSeq };
}

/**
 * Fill fields added after a v2 save was written (P5: whiskers, sniffs, revenge, seal ids), so a
 * P4 save keeps its burrow instead of being dropped.
 */
function migrate(w: MockWorld): MockWorld {
  const o = w as unknown as Record<string, unknown>;
  if (typeof o.sealSeq !== 'number') w.sealSeq = 0;
  if (typeof o.raidSeq !== 'number') w.raidSeq = 0;
  for (const t of w.targets) {
    for (const r of t.deck) if (typeof (r as Partial<MockRig>).seal !== 'number') r.seal = ++w.sealSeq;
  }
  const wh = o.whisk as Partial<WhiskerState> | undefined;
  if (!wh || typeof wh.whiskers !== 'number' || typeof wh.since !== 'number') w.whisk = fullWhiskers(w.t, whiskerCap(w.levels.nose));
  if (typeof o.sniffs !== 'object' || o.sniffs === null) w.sniffs = {};
  if (!Array.isArray(o.revenge)) w.revenge = [];
  if (o.reportRaidId === undefined) w.reportRaidId = null;
  if (typeof o.srng !== 'number') w.srng = (w.rng ^ 0x51ff1e) >>> 0;
  if (!Array.isArray(o.sniffedBy)) w.sniffedBy = [];
  return w;
}

/** `Day 2 · 14:05` */
export function clockLabel(t: GameMinutes): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `Day ${Math.floor(t / DAY_MIN) + 1} · ${pad(Math.floor((t % DAY_MIN) / 60))}:${pad(t % 60)}`;
}

/** `3h 20m`, `45m` */
export function durationLabel(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  return m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m}m`;
}

export function createWorld(seed = 0x5eed): MockWorld {
  const w = { rng: seed >>> 0 } as MockWorld;
  const rand = () => nextRandom(w);
  const levels = Object.fromEntries(UPGRADE_KEYS.map((k) => [k, 0])) as Record<UpgradeKey, number>;
  const mine: LayoutLevels = { kinds: levels.kinds, budget: levels.budget };
  Object.assign(w, {
    v: 2,
    t: START_MINUTE,
    store: 600,
    vault: 400,
    energy: ENERGY_MAX,
    eAcc: 0,
    trophies: 120,
    levels,
    deck: Array.from({ length: BASE_DECK + 1 }, () => ({ ...randomRig(rand, mine), saved: false })),
    next: 0,
    shieldUntil: 0,
    builder: null,
    targets: [],
    intel: {},
    log: [],
    done: Object.fromEntries(CHECKLIST.map((c) => [c.key, false])) as Record<ChecklistKey, boolean>,
    phase: 'rig',
    report: null,
    reportUnseen: false,
    seq: 0,
    whisk: fullWhiskers(START_MINUTE, whiskerCap(levels.nose)),
    sniffs: {},
    revenge: [],
    reportRaidId: null,
    raidSeq: 0,
    sealSeq: 0,
    srng: (seed ^ 0x51ff1e) >>> 0,
    sniffedBy: [],
  } satisfies Omit<MockWorld, 'rng'>);
  const rival = (
    id: string,
    name: string,
    trophies: number,
    lv: LayoutLevels,
    style: LayoutStyle,
    store: number,
    vault: number,
  ): MockTarget => {
    const budget = budgetFor(lv.budget);
    // Three layouts: their style twice, and one plain random one, so rotation keeps raiders guessing.
    const styles: LayoutStyle[] = [style, 'random', style];
    return {
      id,
      name,
      kind: 'rival',
      trophies,
      levels: lv,
      budget,
      style,
      deck: styles.map((st) => sealRig(w, randomRig(rand, lv, st, budget))),
      next: 0,
      store,
      vault,
      shieldUntil: 0,
      cleared: false,
    };
  };
  w.targets = [
    // Stacks one element (up to frost vents): a crew that counters it walks through.
    rival('p1', 'nyx.eth', 160, { kinds: 2, budget: 1 }, 'stacker', 900, 700),
    // A new player: spikes and ember grates only.
    rival('p2', 'tala.base', 95, { kinds: 0, budget: 0 }, 'random', 650, 500),
    // Guards on every layout, the biggest budget.
    rival('p3', '0xmarites', 230, { kinds: 3, budget: 2 }, 'guards', 1300, 1100),
    ...makeCamps(w),
  ];
  pushLog(w, 'createBurrow()', 'new burrow · 3 empty layout slots', 'pantry and vault initialised as euint32', 'you');
  return w;
}

/** Today's bandit camps: small budgets, few kinds; camp C carries an axe or two. */
const CAMPS: readonly { tag: 'A' | 'B' | 'C'; levels: LayoutLevels; budget: number; style: LayoutStyle }[] = [
  { tag: 'A', levels: { kinds: 0, budget: 0 }, budget: 6, style: 'random' },
  { tag: 'B', levels: { kinds: 0, budget: 0 }, budget: 8, style: 'spreader' },
  { tag: 'C', levels: { kinds: 1, budget: 0 }, budget: 10, style: 'stacker' },
];

function makeCamps(w: MockWorld): MockTarget[] {
  const day = Math.floor(w.t / DAY_MIN) + 1;
  const rand = () => nextRandom(w);
  return CAMPS.map((c) => ({
    id: `c${day}${c.tag}`,
    name: `Bandit camp ${c.tag}`,
    kind: 'camp' as const,
    trophies: 0,
    levels: c.levels,
    budget: c.budget,
    style: c.style,
    deck: [sealRig(w, randomRig(rand, c.levels, c.style, c.budget))],
    next: 0,
    store: 250 + Math.floor(rand() * 450),
    vault: 150 + Math.floor(rand() * 350),
    shieldUntil: 0,
    cleared: false,
  }));
}

function pushLog(w: MockWorld, call: string, publicData: string, encrypted: string, whoCanDecrypt: string): void {
  w.log.unshift({ at: w.t, call, publicData, encrypted, whoCanDecrypt });
  if (w.log.length > 200) w.log.length = 200;
}

/** A short fake handle for the log, unique per call. */
function h(w: MockWorld, kind: string, value: number | string): string {
  w.seq++;
  return shortHandle(fakeHandle(`${value}#${w.seq}`, kind));
}

const fakeTx = (w: MockWorld) => fakeHandle(`tx#${w.seq}#${w.t}`, 'tx');

/** `+12` / `−8` (true minus sign, as the UI shows it). */
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0');

export class MockGameClient implements GameClient {
  private w: MockWorld;
  private readonly storage: MockOptions['storage'];
  private readonly delay: (ms: number) => Promise<void>;
  latency: MockLatency;

  constructor(opts: MockOptions = {}) {
    this.storage = opts.storage === undefined ? defaultStorage() : opts.storage;
    this.delay = opts.delay ?? sleepMs;
    this.latency = opts.latency ?? 'fast';
    this.w = this.load() ?? createWorld(opts.seed);
    this.save();
  }

  /** Snapshot of the whole world (tests, debugging). */
  get world(): Readonly<MockWorld> {
    return clone(this.w);
  }

  // ---------------------------------------------------------------------------
  // Persistence
  // ---------------------------------------------------------------------------

  private load(): MockWorld | null {
    try {
      for (const k of OLD_STORAGE_KEYS) if (this.storage?.getItem(k) != null) this.storage.removeItem(k);
      const raw = this.storage?.getItem(STORAGE_KEY);
      if (!raw) return null;
      const w = JSON.parse(raw) as MockWorld;
      return w && w.v === 2 ? migrate(w) : null;
    } catch {
      return null;
    }
  }

  private save(): void {
    try {
      this.storage?.setItem(STORAGE_KEY, JSON.stringify(this.w));
    } catch {
      // Storage full or blocked: the game keeps running in memory.
    }
  }

  private fault(): string | null {
    try {
      return this.storage?.getItem(FAULT_KEY) ?? null;
    } catch {
      return null;
    }
  }

  private clearFault(): void {
    try {
      this.storage?.removeItem(FAULT_KEY);
    } catch {
      // ignore
    }
  }

  async reset(): Promise<void> {
    try {
      this.storage?.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    this.w = createWorld();
    this.save();
  }

  // ---------------------------------------------------------------------------
  // Derived values
  // ---------------------------------------------------------------------------

  private cap(): number {
    return STORE_CAP[this.w.levels.cap] ?? STORE_CAP[0];
  }

  private prod(): number {
    return PRODUCTION_PER_HOUR[this.w.levels.prod] ?? PRODUCTION_PER_HOUR[0];
  }

  private deckSize(): number {
    return BASE_DECK + this.w.levels.slot;
  }

  private rand = (): number => nextRandom(this.w);

  /** Whisker cap at the player's `nose` level. */
  private whiskerCap(): number {
    return whiskerCap(this.w.levels.nose);
  }

  /** Whiskers now (regrown lazily in game time) and minutes to the next one. */
  private whiskersNow(): { whiskers: number; nextIn: number | null } {
    const w = this.w;
    const r = whiskersAt(w.whisk, w.t, this.whiskerCap());
    return { whiskers: r.whiskers, nextIn: r.nextAt === null ? null : r.nextAt - w.t };
  }

  /** Sniff bookkeeping key of the layout that defends this target next. */
  private sniffKey(t: MockTarget): string {
    return `${t.id}#${t.deck[t.next]!.seal}`;
  }

  /** Forget sniffs on seals that no longer exist (re-rigged, or yesterday's camps). */
  private pruneSniffs(): void {
    const live = new Set(this.w.targets.flatMap((t) => t.deck.map((r) => `${t.id}#${r.seal}`)));
    for (const k of Object.keys(this.w.sniffs)) if (!live.has(k)) delete this.w.sniffs[k];
  }

  /** A revenge token as its holder sees it now. */
  private revengeEntry(tok: RevengeToken<string>): RevengeEntry {
    const w = this.w;
    return {
      raidId: tok.raidId,
      rivalId: tok.rival,
      rivalName: w.targets.find((t) => t.id === tok.rival)?.name ?? tok.rival,
      issuedAt: tok.issuedAt,
      expiresAt: revengeExpiresAt(tok),
      usedAt: tok.usedAt,
      status: revengeStatus(tok, w.t),
      minutesLeft: revengeMinutesLeft(tok, w.t),
    };
  }

  /** The tokens still in play, newest first: the newest per rival (rules v2 `newestRevenge`, P7 open question 9). */
  private liveRevenge(): RevengeToken<string>[] {
    return newestRevengeFirst(this.w.revenge, (tok) => tok);
  }

  /**
   * Drop tokens a day after they stopped working and keep the newest few. A token a newer raid by the same
   * rival replaced stopped working at that raid; it stays stored (hidden from `getState`) so `revenge` can
   * refuse it with the rules' reason, as the contract does (`RevengeSuperseded`), instead of "no revenge".
   */
  private pruneRevenge(): void {
    const w = this.w;
    const all = w.revenge; // newest first
    const live = new Set(this.liveRevenge());
    const stoppedAt = (tok: RevengeToken<string>, i: number): number => {
      const own = tok.usedAt ?? revengeExpiresAt(tok);
      if (live.has(tok)) return own;
      // Replaced: by the nearest newer token from the same rival (earlier in this newest-first list).
      const newer = all.slice(0, i).reverse().find((u) => u.rival === tok.rival);
      return newer ? Math.min(own, newer.issuedAt) : own;
    };
    let shown = 0;
    let replaced = 0;
    const kept = all.filter(
      (tok, i) =>
        (w.t < stoppedAt(tok, i) + REVENGE_KEEP_MIN || tok.raidId === w.reportRaidId) &&
        (live.has(tok) ? shown++ < REVENGE_KEEP : replaced++ < REVENGE_KEEP),
    );
    // A replaced token never outlives the token that replaced it (else it would count as the newest again).
    w.revenge = kept.filter((tok) => live.has(tok) || kept.some((u) => live.has(u) && u.rival === tok.rival));
  }

  /** The player's `kinds` and `budget` levels (what an auto-filled layout may hold). */
  private myLevels(): LayoutLevels {
    return { kinds: this.w.levels.kinds, budget: this.w.levels.budget };
  }

  /** A random attacker crew (mock rivals have every element). */
  private rndCrew(): Crew {
    return [0, 1, 2].map(() => ELEMENTS[Math.floor(this.rand() * ELEMENTS.length)] as Element) as unknown as Crew;
  }

  private rndRoute(): Route {
    return Array.from({ length: FORKS + 1 }, () => Math.floor(this.rand() * LANES) as Lane);
  }

  // ---------------------------------------------------------------------------
  // Reads
  // ---------------------------------------------------------------------------

  async getState(): Promise<PlayerState> {
    const w = this.w;
    const n = this.deckSize();
    const whisk = this.whiskersNow();
    const reportToken = w.reportRaidId ? w.revenge.find((tok) => tok.raidId === w.reportRaidId) : undefined;
    return clone({
      name: PLAYER_NAME,
      now: w.t,
      store: w.store,
      vault: w.vault,
      storeCap: this.cap(),
      productionPerHour: this.prod(),
      energy: w.energy,
      energyMax: ENERGY_MAX,
      energyNextIn: w.energy >= ENERGY_MAX ? null : ENERGY_REGEN_MIN - w.eAcc,
      whiskers: whisk.whiskers,
      whiskersMax: this.whiskerCap(),
      whiskersNextIn: whisk.nextIn,
      revenge: this.liveRevenge().map((tok) => this.revengeEntry(tok)),
      sniffsOnYou: recentSniffs(w.sniffedBy, w.t).map(
        (s): SniffOnYou => ({
          byId: s.by,
          byName: w.targets.find((t) => t.id === s.by)?.name ?? s.by,
          question: s.question,
          at: s.at,
          slot: s.slot,
        }),
      ),
      trophies: w.trophies,
      league: `${leagueFor(w.trophies)} league`,
      shieldUntil: w.shieldUntil,
      levels: w.levels,
      rigBudget: budgetFor(w.levels.budget),
      unlockedKinds: unlockedKinds(w.levels.kinds),
      crewElements: unlockedElements(w.levels.crew),
      deck: w.deck.slice(0, n),
      nextSlot: w.next,
      builder: w.builder,
      report: w.report ? { ...w.report, revenge: reportToken ? this.revengeEntry(reportToken) : null } : null,
      reportUnseen: w.reportUnseen,
      checklist: w.done,
      phase: w.phase,
      handles: {
        store: shortHandle(fakeHandle(w.store, 'store')),
        vault: shortHandle(fakeHandle(w.vault, 'vault')),
        layouts: w.deck.slice(0, n).map((s, i) => shortHandle(fakeHandle(packLayout(s.layout), `layout${i}`))),
      },
    });
  }

  async listTargets(): Promise<TargetSummary[]> {
    return this.w.targets.map((t) => ({
      id: t.id,
      name: t.name,
      kind: t.kind,
      trophies: t.trophies,
      manifest: { ...t.deck[t.next]!.manifest },
      deckSize: t.deck.length,
      shieldUntil: t.shieldUntil,
      cleared: t.cleared,
      // Camps keep no seal to sniff (as on chain): no panel, no sniffs.
      ...(t.kind === 'camp' ? { sniffsLeft: 0, sniffable: false } : { sniffsLeft: sealSniffRoom(this.w.sniffs[this.sniffKey(t)]?.spent ?? 0) }),
      sealedHandle: shortHandle(fakeHandle(`${t.id}:${t.store}:${t.vault}`, 'gold')),
    }));
  }

  async getLog(): Promise<ChainLogEntry[]> {
    return clone(this.w.log);
  }

  async getIntel(targetId: string): Promise<IntelDot[]> {
    return clone(this.w.intel[targetId] ?? []);
  }

  async getSniffs(targetId: string): Promise<SniffRecord[]> {
    const t = this.w.targets.find((x) => x.id === targetId);
    return t && t.kind !== 'camp' ? clone(this.w.sniffs[this.sniffKey(t)]?.asked ?? []) : [];
  }

  async markReportSeen(): Promise<void> {
    this.w.reportUnseen = false;
    this.save();
  }

  async setPhase(phase: LoopPhase): Promise<void> {
    this.w.phase = phase;
    this.save();
  }

  // ---------------------------------------------------------------------------
  // Time (mock only)
  // ---------------------------------------------------------------------------

  async advanceTime(minutes: number): Promise<void> {
    this.advance(minutes);
    this.save();
  }

  private advance(m: number): void {
    const w = this.w;
    const day0 = Math.floor(w.t / DAY_MIN);
    w.t += m;
    // Lazy production, capped (prototype).
    w.store = Math.min(this.cap(), w.store + Math.floor((this.prod() * m) / 60));
    if (w.energy >= ENERGY_MAX) w.eAcc = 0;
    else {
      w.eAcc += m;
      while (w.eAcc >= ENERGY_REGEN_MIN && w.energy < ENERGY_MAX) {
        w.eAcc -= ENERGY_REGEN_MIN;
        w.energy++;
      }
      if (w.energy >= ENERGY_MAX) w.eAcc = 0;
    }
    for (const t of w.targets) {
      if (t.kind === 'rival') t.store = Math.min(RIVAL_STORE_CAP, t.store + Math.floor((RIVAL_PRODUCTION_PER_HOUR * m) / 60));
    }
    if (w.builder && w.t >= w.builder.done) {
      const key = w.builder.key;
      if (key === 'nose') {
        // Settle at the old cap first; the clock keeps its phase (from the last spend), so a full set
        // catches up toward the new cap at once, like the contract and rules v2 `whiskersAt`.
        w.whisk = settleWhiskers(w.whisk, w.t, this.whiskerCap());
      }
      w.levels[key]++;
      w.done.upgrade = true;
      w.builder = null;
      pushLog(w, `finishUpgrade(${key})`, `${UPGRADES[key].name} → level ${w.levels[key] + 1}`, '—', 'public');
    }
    if (Math.floor(w.t / DAY_MIN) !== day0) {
      w.targets = w.targets.filter((t) => t.kind !== 'camp').concat(makeCamps(w));
      pushLog(w, 'refreshCamps()', '3 new bandit camps · manifests public', 'layouts drawn with FHE.randEuint32', 'nobody');
      this.pruneSniffs();
    }
    this.pruneRevenge();
    w.sniffedBy = recentSniffs(w.sniffedBy, w.t);
  }

  async sleep(): Promise<DefenseReport | null> {
    const [before, after] = SLEEP_SPLIT;
    this.advance(before);
    const report = this.incoming();
    this.advance(after);
    this.save();
    return report;
  }

  async simulateIncomingRaid(): Promise<DefenseReport | null> {
    const r = this.incoming();
    this.save();
    return r;
  }

  /** A rival raids you (prototype `incoming()`). Null when your shutters are down. */
  private incoming(): DefenseReport | null {
    const w = this.w;
    if (w.t < w.shieldUntil) {
      pushLog(w, 'raid(you) reverted', 'your shutters are down', '—', 'public');
      return null;
    }
    // A mock rival raids you, so the revenge token it earns points at a burrow you can raid back.
    const rivals = w.targets.filter((t) => t.kind === 'rival');
    const rival = rivals[Math.floor(nextRandom(w) * rivals.length)]!;
    const attacker = rival.name;
    const slot = w.next;
    // They may case the joint first: the questions are public (you see them on /burrow), the answers aren't.
    this.rivalSniffs(rival, slot);
    const sl = w.deck[slot]!;
    const autoFilled = !sl.saved;
    // An unsealed slot auto-fills with a random layout that is valid at your levels.
    const rig = autoFilled ? randomRig(this.rand, this.myLevels()) : { layout: cloneLayout(sl.layout), manifest: { ...sl.manifest } };
    const route = this.rndRoute();
    const crew = this.rndCrew();
    const outcome = resolveRaid(route, crew, effectiveLayout(rig.layout, rig.manifest), w.store, w.vault, 'rival', DEFAULT_RULES);
    w.store -= outcome.storeLoot;
    w.vault -= outcome.vaultLoot;
    const trophyDelta = defenderTrophyDelta(outcome.stars);
    w.trophies = Math.max(0, w.trophies + trophyDelta);
    w.next = (w.next + 1) % this.deckSize();
    w.shieldUntil = w.t + SHIELD_MIN;
    w.done.raided = true;
    const report: DefenseReport = {
      attacker,
      route,
      crew,
      layout: rig.layout,
      manifest: rig.manifest,
      slot,
      autoFilled,
      outcome,
      at: w.t,
      trophyDelta,
    };
    const raidId = `r${++w.raidSeq}`;
    // Mock rivals never take revenge on you, so this raid always earns a token (a revenge raid would not).
    const token = issueRevenge({ id: raidId, raider: rival.id, defender: ME, kind: 'rival', at: w.t, revenge: false });
    // Only the newest token per rival counts: this one replaces any older one from the same rival (rules v2
    // `newestRevenge`); the older stays stored, hidden, until pruned, so `revenge` can say why it no longer works.
    if (token) w.revenge.unshift(token);
    w.reportRaidId = raidId;
    this.pruneRevenge();
    w.report = report;
    w.reportUnseen = true;
    const sign = signed(trophyDelta);
    pushLog(
      w,
      `raid(you, encRoute) by ${attacker}`,
      `${outcome.stars} stars · your trophies ${sign}${token ? ` · revenge token ${raidId} (${durationLabel(REVENGE_TTL_MIN)})` : ''}`,
      `route + crew ${h(w, 'route', packRoute(route, crew))} · loot ${h(w, 'loot', outcome.storeLoot + outcome.vaultLoot)}`,
      `${attacker} + you`,
    );
    return clone({ ...report, revenge: token ? this.revengeEntry(token) : null });
  }

  /**
   * A rival sniffs your burrow before raiding it (always before the first raid on you, then now and then):
   * one scout or the vault question, sometimes a second scout, on the slot that defends next. Uses the side
   * RNG stream. Nobody here computes the answer: only the asker could read it.
   */
  private rivalSniffs(rival: MockTarget, slot: number): void {
    const w = this.w;
    const rand = () => nextSideRandom(w);
    if (w.raidSeq > 0 && rand() >= RIVAL_SNIFF_CHANCE) return;
    const scout = (): SniffQuestion => ({
      family: 'scout',
      lane: Math.floor(rand() * LANES) as Lane,
      from: SCOUT_STARTS[Math.floor(rand() * SCOUT_STARTS.length)]!,
    });
    const asked: SniffQuestion[] = [];
    if (rand() < 0.25) asked.push({ family: 'vaultUpper' });
    else {
      const first = scout();
      asked.push(first);
      // Sometimes a second scout, never the same one twice (two scouts use up the seal's two sniffs).
      const second = rand() < 0.3 ? scout() : null;
      if (second && JSON.stringify(second) !== JSON.stringify(first)) asked.push(second);
    }
    for (const q of asked) {
      w.sniffedBy.unshift({ by: rival.id, question: q, at: w.t, slot });
      const cost = sniffCost(q);
      pushLog(
        w,
        `sniff(you, 0x${packSniff(q).toString(16).padStart(2, '0')}) by ${rival.name}`,
        `${describeSniff(q)} · ${cost} ${cost === 1 ? 'whisker' : 'whiskers'} · the question is public`,
        `answer ${h(w, 'sniff', `you:${packSniff(q)}`)}`,
        `${rival.name} (only the asker)`,
      );
    }
    w.sniffedBy = recentSniffs(w.sniffedBy, w.t);
  }

  // ---------------------------------------------------------------------------
  // Transactions
  // ---------------------------------------------------------------------------

  private fail(error: string): TxReceipt {
    return { ok: false, tx: '', error };
  }

  async sealLayout(slot: number, layout: Layout, manifest: Manifest): Promise<TxReceipt> {
    const w = this.w;
    if (!Number.isInteger(slot) || slot < 0 || slot >= this.deckSize()) return this.fail('That layout slot is locked');
    let packed: number;
    try {
      packed = packLayout(layout);
    } catch {
      return this.fail('A layout needs a piece (or nothing) per fork and a lane for the back door');
    }
    // Plaintext checks on the manifest, like the contract's `rig` (the layout itself is checked
    // against it under encryption: a mismatch is accepted but defends nothing, see effectiveLayout).
    let problem: string | null;
    try {
      problem = manifestProblem(manifest, { kinds: w.levels.kinds, budget: w.levels.budget });
    } catch {
      problem = 'That manifest does not add up.';
    }
    if (problem) return this.fail(problem);
    const sl = w.deck[slot]!;
    const free = !sl.saved || w.t < w.shieldUntil;
    if (!free && w.store < RERIG_FEE) return this.fail(`Need ${RERIG_FEE} gold in your pantry`);
    if (!free) w.store -= RERIG_FEE;
    sl.layout = cloneLayout(layout);
    sl.manifest = { ...manifest };
    sl.saved = true;
    w.done.rig = true;
    w.phase = 'rig';
    pushLog(
      w,
      `rig(${slot}, encLayout, manifest, proof)`,
      `layout slot ${slot + 1} replaced · manifest ${manifestText(manifest)}${free ? '' : ` · fee ${RERIG_FEE}`}`,
      shortHandle(fakeHandle(packed, `layout${slot}`)),
      'nobody (the contract computes on it)',
    );
    this.save();
    return { ok: true, tx: fakeTx(w) };
  }

  async bank(dir: 'toVault' | 'toStore', amount: number): Promise<TxReceipt> {
    const w = this.w;
    const a = Math.max(0, Math.floor(amount));
    // FHE.select clamps to the balance on chain; the mock does the same.
    const moved = dir === 'toVault' ? Math.min(a, w.store) : Math.min(a, w.vault, this.cap() - w.store);
    if (moved <= 0) return this.fail('Nothing to move');
    if (dir === 'toVault') {
      w.store -= moved;
      w.vault += moved;
      w.done.vault = true;
    } else {
      w.vault -= moved;
      w.store += moved;
    }
    w.phase = 'bank';
    pushLog(w, dir === 'toVault' ? 'toVault(encAmount, proof)' : 'toStore(encAmount, proof)', 'direction only', `amount ${h(w, 'amount', moved)}`, 'you');
    this.save();
    return { ok: true, tx: fakeTx(w) };
  }

  async startUpgrade(key: UpgradeKey): Promise<TxReceipt> {
    const w = this.w;
    const u = UPGRADES[key];
    if (!u) return this.fail('Unknown upgrade');
    const level = w.levels[key];
    if (level >= u.max) return this.fail('Maxed out');
    if (w.builder) return this.fail('Your builder is busy');
    const cost = u.cost(level);
    if (w.store + w.vault < cost) return this.fail('Not enough gold');
    const fromStore = Math.min(w.store, cost);
    w.store -= fromStore;
    w.vault -= cost - fromStore;
    w.builder = { key, start: w.t, done: w.t + u.minutes(level) };
    w.phase = 'upgrade';
    pushLog(w, `startUpgrade(${key})`, 'paid? → true (public decrypt, 2 tx)', `debit ${h(w, 'debit', cost)}`, 'you');
    this.save();
    return { ok: true, tx: fakeTx(w) };
  }

  async sniff(targetId: string, question: SniffQuestion): Promise<SniffReceipt> {
    const w = this.w;
    const t = w.targets.find((x) => x.id === targetId);
    if (!t) throw new Error('That burrow is gone');
    // Camps keep no seal to sniff, as on chain (owner's call, P7 open question 7).
    if (t.kind === 'camp') throw new Error(NO_CAMP_SNIFF);
    const key = this.sniffKey(t);
    const entry = w.sniffs[key] ?? { spent: 0, asked: [] };
    const cap = this.whiskerCap();
    // Rules v2 `sniffProblem`, in the contract's order: a bad question, the target's shutters (they stop every
    // sniff, a revenge raid's too: P7 open question 8), the seal's limit, whiskers.
    const problem = sniffProblem(question, {
      whiskers: this.whiskersNow().whiskers,
      spentOnSeal: entry.spent,
      shieldUntil: t.shieldUntil,
      now: w.t,
    });
    if (problem) throw new Error(problem);
    const q = clone(question);
    const cost = sniffCost(q);
    const rig = t.deck[t.next]!;
    // The contract answers on ciphertext, against the layout as it defends (a cheater's defends nothing).
    const answer = answerSniff(effectiveLayout(rig.layout, rig.manifest), q);
    w.whisk = spendWhiskers(w.whisk, cost, w.t, cap);
    const record: SniffRecord = { question: q, answer, at: w.t };
    w.sniffs[key] = { spent: entry.spent + cost, asked: [...entry.asked, record] };
    // The handle stands in for a ciphertext: it must not depend on the answer (it is shown in the log).
    const handle = h(w, 'sniff', `${t.id}:${packSniff(q)}`);
    pushLog(
      w,
      `sniff(${t.name}, 0x${packSniff(q).toString(16).padStart(2, '0')})`,
      `${describeSniff(q)} · ${cost} ${cost === 1 ? 'whisker' : 'whiskers'} · the question is public`,
      `answer ${handle}`,
      'you (only the asker)',
    );
    this.save();
    // One transaction, then the asker decrypts the answer.
    await this.delay(STAGE_DELAY_MS[this.latency]);
    const left = this.whiskersNow();
    return clone({
      ...record,
      whiskers: left.whiskers,
      whiskersNextIn: left.nextIn,
      sniffsLeft: sealSniffRoom(w.sniffs[key]!.spent),
      handle,
      tx: fakeTx(w),
    });
  }

  /**
   * Why a raid on this target can't start right now, or null. A revenge raid needs no energy and
   * ignores shutters (rules v2 `raidEnergyCost`, `shuttersBlock`).
   */
  raidBlocker(targetId: string, revenge = false): string | null {
    const w = this.w;
    const t = w.targets.find((x) => x.id === targetId);
    if (!t) return 'That burrow is gone';
    if (w.energy < raidEnergyCost(revenge)) return 'Out of energy. Skip time to refill.';
    if (t.cleared) return 'Camp already cleared today';
    if (shuttersBlock(t.shieldUntil, w.t, revenge)) return `${t.name} has its shutters down`;
    return null;
  }

  async raid(targetId: string, route: Route, crew: Crew, onProgress?: (s: RaidStage) => void): Promise<RaidResult> {
    const blocker = this.raidBlocker(targetId);
    if (blocker) throw new Error(blocker);
    return this.runRaid(targetId, route, crew, null, onProgress);
  }

  async revenge(raidId: string, route: Route, crew: Crew, onProgress?: (s: RaidStage) => void): Promise<RaidResult> {
    const w = this.w;
    const tok = w.revenge.find((x) => x.raidId === raidId);
    if (!tok) throw new Error('No revenge on that raid. Only a rival raid on you earns one.');
    // Rules v2 order: used, replaced by a newer raid from the same rival, expired (rules keep tokens oldest first).
    const problem = revengeProblem(tok, ME, tok.rival, w.t, [...w.revenge].reverse());
    if (problem) throw new Error(problem);
    const blocker = this.raidBlocker(tok.rival, true);
    if (blocker) throw new Error(blocker);
    return this.runRaid(tok.rival, route, crew, tok, onProgress);
  }

  /** A raid (or a revenge raid with its token), after the blockers passed. */
  private async runRaid(
    targetId: string,
    route: Route,
    crew: Crew,
    token: RevengeToken<string> | null,
    onProgress?: (s: RaidStage) => void,
  ): Promise<RaidResult> {
    const packedRoute = packRoute(route, crew); // validates both
    if (!crewAllowed(crew, this.w.levels.crew)) throw new Error('That crew element is still locked.');
    const ms = STAGE_DELAY_MS[this.latency];
    if (this.fault() === 'raid') {
      this.clearFault();
      for (const s of ['encrypting', 'submitted'] as const) {
        onProgress?.(s);
        await this.delay(ms);
      }
      throw new Error(RAID_FAULT_MESSAGE);
    }
    const w = this.w;
    const t = w.targets.find((x) => x.id === targetId)!;

    // Resolve against the layout that defends next, then rotate the deck (the contract does this in one tx).
    const slot = t.next;
    const rig = t.deck[slot]!;
    t.next = (t.next + 1) % t.deck.length;
    const outcome = resolveRaid([...route], crew, effectiveLayout(rig.layout, rig.manifest), t.store, t.vault, t.kind, DEFAULT_RULES);
    const revenge = token !== null;
    w.energy -= raidEnergyCost(revenge);
    if (token) {
      // Single use: the token is spent with the transaction (rules v2 `useRevenge`).
      const i = w.revenge.indexOf(token);
      if (i >= 0) w.revenge[i] = spendRevenge(token, ME, t.id, w.t, [...w.revenge].reverse());
    }
    w.phase = 'raid';
    this.save();

    for (const s of ['encrypting', 'submitted', 'computing', 'decrypting'] as const) {
      onProgress?.(s);
      await this.delay(ms);
    }

    // Settle (prototype `finish()`).
    t.store -= outcome.storeLoot;
    t.vault -= outcome.vaultLoot;
    const total = outcome.storeLoot + outcome.vaultLoot;
    const toStore = Math.max(0, Math.min(this.cap() - w.store, total));
    w.store += toStore;
    w.vault += total - toStore;
    w.trophies = Math.max(0, w.trophies + outcome.trophyDelta);
    if (t.kind === 'camp') t.cleared = true;
    else {
      t.shieldUntil = w.t + SHIELD_MIN;
      t.trophies = Math.max(0, t.trophies - outcome.trophyDelta);
      if (nextRandom(w) < RIVAL_RERIG_CHANCE) {
        // A re-rig is a new seal: sniffs on the old one no longer count (or apply).
        t.deck[slot] = sealRig(w, randomRig(this.rand, t.levels, t.style, t.budget));
        this.pruneSniffs();
      }
    }
    // Intel: only lanes the crew walked, in columns it reached (SPEC §9.3/§9.4, rules v2 revealedCells).
    w.intel[t.id] = revealedCells(outcome, route).map(
      (c): IntelDot => ({ col: c.col, lane: c.lane, kind: c.kind, bad: c.col < FORKS ? c.kind !== 'clear' : !outcome.vaulted }),
    );
    w.done.raid = true;
    w.phase = 'loot';
    const sign = signed(outcome.trophyDelta);
    const handles = {
      route: shortHandle(fakeHandle(`${packedRoute}#${w.seq}`, 'route')),
      loot: shortHandle(fakeHandle(`${total}#${w.seq}`, 'loot')),
      hpAfter: shortHandle(fakeHandle(`${outcome.hpAfter.join(',')}#${w.seq}`, 'hp')),
      forkEvents: shortHandle(fakeHandle(`${outcome.forkEvents.join(',')}#${w.seq}`, 'events')),
      vaulted: shortHandle(fakeHandle(`${outcome.vaulted}#${w.seq}`, 'vaulted')),
    };
    pushLog(
      w,
      token ? `revenge(${token.raidId}, encRoute, proof)` : `raid(${t.name}, encRoute, proof)`,
      `${revenge ? `revenge on ${t.name} · no energy · shutters ignored · ` : ''}${outcome.stars} stars · trophies ${sign} · ≈4.5M HCU (est.)`,
      `route + crew ${handles.route} · loot ${handles.loot} · events ${handles.forkEvents}`,
      `you + ${t.kind === 'camp' ? 'contract' : t.name}`,
    );
    this.save();
    onProgress?.('done');
    return clone({ route: [...route], crew: [...crew] as unknown as Crew, outcome, handles, toStore, toVault: total - toStore, revenge });
  }
}

/** Seconds of mock latency for a full raid (4 stages). */
export function raidLatencyMs(latency: MockLatency): number {
  return STAGE_DELAY_MS[latency] * 4;
}
