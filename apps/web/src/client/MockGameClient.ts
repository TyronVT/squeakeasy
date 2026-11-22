// SPEC §5: the prototype's simulation (docs/prototype.html) behind the GameClient interface.
// Game rules come from @squeakeasy/rules; this file only keeps the world state and its clock.
// Pure TS (no React, no Pixi), so it runs in Vitest with an in-memory storage and no delays.
import {
  BASE_DECK,
  COLUMNS,
  DAY_MIN,
  defenderTrophyDelta,
  ENERGY_MAX,
  ENERGY_REGEN_MIN,
  INCOMING_RAIDER_HP,
  LANES,
  leagueFor,
  packColumns,
  PRODUCTION_PER_HOUR,
  reached,
  RERIG_FEE,
  resolveRaid,
  RIVAL_PRODUCTION_PER_HOUR,
  RIVAL_RERIG_CHANCE,
  RIVAL_STORE_CAP,
  SHIELD_MIN,
  SLEEP_SPLIT,
  SQUAD_HP,
  STORE_CAP,
  trapped,
  TRAP_DMG,
  UPGRADE_KEYS,
  UPGRADES,
  type Lane,
  type Layout,
  type Route,
  type TargetKind,
  type UpgradeKey,
} from '@squeakeasy/rules';
import {
  CHECKLIST,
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
  type TargetSummary,
  type TxReceipt,
} from './GameClient';
import { fakeHandle, shortHandle } from './handles';

export const STORAGE_KEY = 'squeakeasy.mock.v1';
/**
 * Fault switch for e2e: set this storage key to `raid` and the next raid() fails mid-transaction
 * (after `submitted`), like a chain revert. Read live on each raid, so a test can flip it after
 * the page has loaded. Mock only: the chain client never reads it.
 */
export const FAULT_KEY = 'squeakeasy.mock.fault';
export const RAID_FAULT_MESSAGE = 'The raid transaction reverted. Nothing was spent.';
const PLAYER_NAME = 'you';
const START_MINUTE = 480; // Day 1 · 08:00
const ATTACKERS = ['kaito.eth', 'bayani.sol', 'r1ckroll', 'mayumi.base'] as const;

interface MockTarget {
  id: string;
  name: string;
  kind: TargetKind;
  trophies: number;
  trapLevel: number;
  deck: Layout[];
  next: number;
  store: number;
  vault: number;
  shieldUntil: GameMinutes;
  cleared: boolean;
}

/** Everything the mock persists. Bump `v` on breaking changes (old saves are dropped). */
export interface MockWorld {
  v: 1;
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

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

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
  const rndL = (): Layout => Array.from({ length: COLUMNS }, () => Math.floor(nextRandom(w) * LANES) as Lane);
  const levels = Object.fromEntries(UPGRADE_KEYS.map((k) => [k, 0])) as Record<UpgradeKey, number>;
  Object.assign(w, {
    v: 1,
    t: START_MINUTE,
    store: 600,
    vault: 400,
    energy: ENERGY_MAX,
    eAcc: 0,
    trophies: 120,
    levels,
    deck: Array.from({ length: BASE_DECK + 1 }, () => ({ lanes: rndL(), saved: false })),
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
  } satisfies Omit<MockWorld, 'rng'>);
  const rival = (id: string, name: string, trophies: number, trapLevel: number, store: number, vault: number): MockTarget => ({
    id,
    name,
    kind: 'rival',
    trophies,
    trapLevel,
    deck: [rndL(), rndL(), rndL()],
    next: 0,
    store,
    vault,
    shieldUntil: 0,
    cleared: false,
  });
  w.targets = [
    rival('p1', 'nyx.eth', 160, 1, 900, 700),
    rival('p2', 'tala.base', 95, 0, 650, 500),
    rival('p3', '0xmarites', 230, 2, 1300, 1100),
    ...makeCamps(w),
  ];
  pushLog(w, 'createBurrow()', 'new burrow · 3 empty layout slots', 'pantry and vault initialised as euint32', 'you');
  return w;
}

function makeCamps(w: MockWorld): MockTarget[] {
  const day = Math.floor(w.t / DAY_MIN) + 1;
  return (['A', 'B', 'C'] as const).map((c, i) => ({
    id: `c${day}${c}`,
    name: `Bandit camp ${c}`,
    kind: 'camp' as const,
    trophies: 0,
    trapLevel: i === 2 ? 1 : 0,
    deck: [Array.from({ length: COLUMNS }, () => Math.floor(nextRandom(w) * LANES) as Lane)],
    next: 0,
    store: 250 + Math.floor(nextRandom(w) * 450),
    vault: 150 + Math.floor(nextRandom(w) * 350),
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
      const raw = this.storage?.getItem(STORAGE_KEY);
      if (!raw) return null;
      const w = JSON.parse(raw) as MockWorld;
      return w && w.v === 1 ? w : null;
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

  private rndLayout(): Layout {
    return Array.from({ length: COLUMNS }, () => Math.floor(nextRandom(this.w) * LANES) as Lane);
  }

  // ---------------------------------------------------------------------------
  // Reads
  // ---------------------------------------------------------------------------

  async getState(): Promise<PlayerState> {
    const w = this.w;
    const n = this.deckSize();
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
      trophies: w.trophies,
      league: `${leagueFor(w.trophies)} league`,
      shieldUntil: w.shieldUntil,
      levels: w.levels,
      deck: w.deck.slice(0, n),
      nextSlot: w.next,
      builder: w.builder,
      report: w.report,
      reportUnseen: w.reportUnseen,
      checklist: w.done,
      phase: w.phase,
      handles: {
        store: shortHandle(fakeHandle(w.store, 'store')),
        vault: shortHandle(fakeHandle(w.vault, 'vault')),
        layouts: w.deck.slice(0, n).map((s, i) => shortHandle(fakeHandle(packColumns(s.lanes), `layout${i}`))),
      },
    });
  }

  async listTargets(): Promise<TargetSummary[]> {
    return this.w.targets.map((t) => ({
      id: t.id,
      name: t.name,
      kind: t.kind,
      trophies: t.trophies,
      trapLevel: t.trapLevel,
      trapDamage: TRAP_DMG[t.trapLevel] ?? TRAP_DMG[0],
      deckSize: t.deck.length,
      shieldUntil: t.shieldUntil,
      cleared: t.cleared,
      sealedHandle: shortHandle(fakeHandle(`${t.id}:${t.store}:${t.vault}`, 'gold')),
    }));
  }

  async getLog(): Promise<ChainLogEntry[]> {
    return clone(this.w.log);
  }

  async getIntel(targetId: string): Promise<IntelDot[]> {
    return clone(this.w.intel[targetId] ?? []);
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
      w.levels[key]++;
      w.done.upgrade = true;
      w.builder = null;
      pushLog(w, `finishUpgrade(${key})`, `${UPGRADES[key].name} → level ${w.levels[key] + 1}`, '—', 'public');
    }
    if (Math.floor(w.t / DAY_MIN) !== day0) {
      w.targets = w.targets.filter((t) => t.kind !== 'camp').concat(makeCamps(w));
      pushLog(w, 'refreshCamps()', '3 new bandit camps', 'layouts drawn with FHE.randEuint16', 'nobody');
    }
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
    const attacker = ATTACKERS[Math.floor(nextRandom(w) * ATTACKERS.length)]!;
    const slot = w.next;
    const sl = w.deck[slot]!;
    const autoFilled = !sl.saved;
    const layout = autoFilled ? this.rndLayout() : [...sl.lanes];
    const route = this.rndLayout();
    const dmg = TRAP_DMG[w.levels.trap] ?? TRAP_DMG[0];
    const outcome = resolveRaid(route, layout, INCOMING_RAIDER_HP, dmg, w.store, w.vault, 'rival');
    w.store -= outcome.storeLoot;
    w.vault -= outcome.vaultLoot;
    const trophyDelta = defenderTrophyDelta(outcome.stars);
    w.trophies = Math.max(0, w.trophies + trophyDelta);
    w.next = (w.next + 1) % this.deckSize();
    w.shieldUntil = w.t + SHIELD_MIN;
    w.done.raided = true;
    const report: DefenseReport = { attacker, route, layout, slot, autoFilled, outcome, at: w.t, trophyDelta };
    w.report = report;
    w.reportUnseen = true;
    const sign = signed(trophyDelta);
    pushLog(
      w,
      `raid(you, encRoute) by ${attacker}`,
      `${outcome.stars} stars · your trophies ${sign}`,
      `route ${h(w, 'route', packColumns(route))} · loot ${h(w, 'loot', outcome.storeLoot + outcome.vaultLoot)}`,
      `${attacker} + you`,
    );
    return clone(report);
  }

  // ---------------------------------------------------------------------------
  // Transactions
  // ---------------------------------------------------------------------------

  private fail(error: string): TxReceipt {
    return { ok: false, tx: '', error };
  }

  async sealLayout(slot: number, layout: Layout): Promise<TxReceipt> {
    const w = this.w;
    if (!Number.isInteger(slot) || slot < 0 || slot >= this.deckSize()) return this.fail('That layout slot is locked');
    let packed: number;
    try {
      packed = packColumns(layout);
    } catch {
      return this.fail('A layout needs one lane per fork and one for the back door');
    }
    const sl = w.deck[slot]!;
    const free = !sl.saved || w.t < w.shieldUntil;
    if (!free && w.store < RERIG_FEE) return this.fail(`Need ${RERIG_FEE} gold in your pantry`);
    if (!free) w.store -= RERIG_FEE;
    sl.lanes = [...layout];
    sl.saved = true;
    w.done.rig = true;
    w.phase = 'rig';
    pushLog(
      w,
      `rig(${slot}, encLayout, proof)`,
      `layout slot ${slot + 1} replaced${free ? '' : ` · fee ${RERIG_FEE}`}`,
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

  /** Why a raid on this target can't start right now, or null. */
  raidBlocker(targetId: string): string | null {
    const w = this.w;
    const t = w.targets.find((x) => x.id === targetId);
    if (!t) return 'That burrow is gone';
    if (w.energy < 1) return 'Out of energy. Skip time to refill.';
    if (t.cleared) return 'Camp already cleared today';
    if (w.t < t.shieldUntil) return `${t.name} has its shutters down`;
    return null;
  }

  async raid(targetId: string, route: Route, onProgress?: (s: RaidStage) => void): Promise<RaidResult> {
    const blocker = this.raidBlocker(targetId);
    if (blocker) throw new Error(blocker);
    packColumns(route); // validates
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
    const layout = [...t.deck[slot]!];
    t.next = (t.next + 1) % t.deck.length;
    const hp = SQUAD_HP[w.levels.hp] ?? SQUAD_HP[0];
    const dmg = TRAP_DMG[t.trapLevel] ?? TRAP_DMG[0];
    const outcome = resolveRaid([...route], layout, hp, dmg, t.store, t.vault, t.kind);
    w.energy--;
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
      if (nextRandom(w) < RIVAL_RERIG_CHANCE) t.deck[slot] = this.rndLayout();
    }
    // Intel: only lanes the crew walked, in columns it reached (SPEC §9.3/§9.4).
    const intel: IntelDot[] = [];
    for (let j = 0; j < COLUMNS; j++) {
      if (!reached(outcome, j)) break;
      intel.push({ col: j, lane: route[j]!, bad: j < COLUMNS - 1 ? trapped(outcome, j) : !outcome.vaulted });
    }
    w.intel[t.id] = intel;
    w.done.raid = true;
    w.phase = 'loot';
    const sign = signed(outcome.trophyDelta);
    const handles = {
      route: shortHandle(fakeHandle(`${packColumns(route)}#${w.seq}`, 'route')),
      loot: shortHandle(fakeHandle(`${total}#${w.seq}`, 'loot')),
      hpAfter: shortHandle(fakeHandle(`${outcome.hpAfter.join(',')}#${w.seq}`, 'hp')),
      vaulted: shortHandle(fakeHandle(`${outcome.vaulted}#${w.seq}`, 'vaulted')),
    };
    pushLog(
      w,
      `raid(${t.name}, encRoute, proof)`,
      `${outcome.stars} stars · trophies ${sign} · ≈4.5M HCU (est.)`,
      `route ${handles.route} · loot ${handles.loot}`,
      `you + ${t.kind === 'camp' ? 'contract' : t.name}`,
    );
    this.save();
    onProgress?.('done');
    return clone({ route: [...route], outcome, handles, toStore, toVault: total - toStore });
  }
}

/** Seconds of mock latency for a full raid (4 stages). */
export function raidLatencyMs(latency: MockLatency): number {
  return STAGE_DELAY_MS[latency] * 4;
}
