// SPEC §5: the one interface the UI talks to. MockGameClient now, FhevmGameClient in M8.
// Pure types: no React, no Pixi.
import type { Layout, RaidOutcome, Route, TargetKind, UpgradeKey } from '@squeakeasy/rules';

export type { UpgradeKey } from '@squeakeasy/rules';

export type RaidStage = 'encrypting' | 'submitted' | 'computing' | 'decrypting' | 'done';
export const RAID_STAGES: readonly RaidStage[] = ['encrypting', 'submitted', 'computing', 'decrypting', 'done'];

/** Game clock in minutes since the start (Day 1 · 08:00 = 480). The mock only moves it on +1h / Sleep. */
export type GameMinutes = number;

export interface TxReceipt {
  ok: boolean;
  /** Fake (mock) or real tx hash. */
  tx: string;
  /** Player-facing reason when `ok` is false, e.g. "Need 50 gold in your pantry". */
  error?: string;
}

/** One of the owner's layout slots. The owner keeps a local copy of what they rigged. */
export interface LayoutSlot {
  lanes: Layout;
  /** Sealed on chain. An unsealed slot auto-fills with a random layout when it has to defend. */
  saved: boolean;
}

export interface BuilderJob {
  key: UpgradeKey;
  start: GameMinutes;
  done: GameMinutes;
}

/** The demo checklist on the home page (prototype CHECK). */
export type ChecklistKey = 'rig' | 'vault' | 'raid' | 'raided' | 'upgrade';
export const CHECKLIST: readonly { key: ChecklistKey; label: string }[] = [
  { key: 'rig', label: 'Encrypt and seal a layout' },
  { key: 'vault', label: 'Move gold into your vault' },
  { key: 'raid', label: 'Raid a bandit camp or a rival' },
  { key: 'raided', label: 'Sleep 8h and get raided while offline' },
  { key: 'upgrade', label: 'Finish an upgrade' },
];

/** Where the player is in the loop (highlights the home page ring). */
export type LoopPhase = 'rig' | 'bank' | 'raid' | 'replay' | 'loot' | 'upgrade';

/** Owner's view of their own state: balances shown decrypted (SPEC §5). */
export interface PlayerState {
  name: string;
  now: GameMinutes;
  /** Pantry (exposed store) and vault, decrypted for the owner. */
  store: number;
  vault: number;
  storeCap: number;
  productionPerHour: number;
  energy: number;
  energyMax: number;
  /** Minutes until the next energy point (null when full). */
  energyNextIn: number | null;
  trophies: number;
  league: string;
  /** Shutters (shield) end; ≤ now means down. */
  shieldUntil: GameMinutes;
  /** Upgrade level index per track (0 = level 1). */
  levels: Record<UpgradeKey, number>;
  /** Layout slots: `BASE_DECK`, +1 with the slot upgrade. */
  deck: LayoutSlot[];
  /** Slot that defends the next incoming raid. */
  nextSlot: number;
  builder: BuilderJob | null;
  /** Last defense report (newest), if any. */
  report: DefenseReport | null;
  /** Report not yet opened on /burrow. */
  reportUnseen: boolean;
  checklist: Record<ChecklistKey, boolean>;
  phase: LoopPhase;
  /** Fake handles for the owner's encrypted values, for observer view and the log. */
  handles: { store: string; vault: string; layouts: string[] };
}

export interface TargetSummary {
  id: string;
  name: string;
  kind: TargetKind;
  trophies: number;
  /** Defender trap level index (0 = level 1). */
  trapLevel: number;
  trapDamage: number;
  deckSize: number;
  shieldUntil: GameMinutes;
  /** Camps: raided today. */
  cleared: boolean;
  /** Fake handle of their (encrypted) gold. Balances are never shown. */
  sealedHandle: string;
}

/** What the raider learned last time on a target: only lanes they walked in reached columns. */
export interface IntelDot {
  col: number;
  lane: number;
  /** Fork: trapped. Gate: no vault there. */
  bad: boolean;
}

export interface RaidResult {
  route: Route;
  outcome: RaidOutcome;
  handles: Record<string, string>;
  /** Where the loot landed: the pantry up to its cap, the rest spills into the vault. */
  toStore: number;
  toVault: number;
}

export interface DefenseReport {
  attacker: string;
  route: Route;
  layout: Layout;
  slot: number;
  autoFilled: boolean;
  outcome: RaidOutcome;
  at: GameMinutes;
  /** Defender's trophy change. */
  trophyDelta: number;
}

export interface ChainLogEntry {
  at: GameMinutes;
  /** e.g. `raid(nyx.eth, encRoute, proof)`. */
  call: string;
  /** What a block explorer shows. */
  publicData: string;
  /** Encrypted handles involved (text with `0x…` handles). */
  encrypted: string;
  whoCanDecrypt: string;
}

export interface GameClient {
  /** Balances shown decrypted for the owner. */
  getState(): Promise<PlayerState>;
  sealLayout(slot: number, layout: Layout): Promise<TxReceipt>;
  bank(dir: 'toVault' | 'toStore', amount: number): Promise<TxReceipt>;
  listTargets(): Promise<TargetSummary[]>;
  raid(targetId: string, route: Route, onProgress?: (s: RaidStage) => void): Promise<RaidResult>;
  startUpgrade(key: UpgradeKey): Promise<TxReceipt>;
  getLog(): Promise<ChainLogEntry[]>;

  // ---- mock only (SPEC §5) ----
  advanceTime?(minutes: number): Promise<void>;
  simulateIncomingRaid?(): Promise<DefenseReport | null>;
  /** Mock: Sleep 8h, with an incoming raid attempt in the middle. */
  sleep?(): Promise<DefenseReport | null>;
  /** Mock: wipe saved state. */
  reset?(): Promise<void>;

  // ---- chain only (FhevmGameClient): wallet session ----
  /** Current wallet session; undefined on the mock (always "ready"). */
  session?(): ChainSession;
  /** Connect a wallet: the browser's injected wallet, or (local chain only) a Hardhat dev account. */
  connect?(kind: WalletKind): Promise<ChainSession>;
  /** Create the player's burrow on chain (first visit). */
  registerPlayer?(name: string): Promise<TxReceipt>;
  disconnect?(): Promise<void>;
  /** Session changes (account switched, chain changed, disconnected). Returns an unsubscribe. */
  onSessionChange?(fn: (s: ChainSession) => void): () => void;

  // ---- UI helpers (both clients) ----
  /** Intel dots from the player's last raid on this target (their own walked lanes only). */
  getIntel(targetId: string): Promise<IntelDot[]>;
  /** Mark the defense report as seen (opened on /burrow). */
  markReportSeen(): Promise<void>;
  /** Record where the player is in the loop (home ring highlight). */
  setPhase(phase: LoopPhase): Promise<void>;
}

/** Mock latency per raid stage (SPEC §5). */
export type MockLatency = 'fast' | 'sepolia';
export const STAGE_DELAY_MS: Record<MockLatency, number> = { fast: 600, sepolia: 12_000 };

export type WalletKind = 'injected' | 'dev';

export type ChainSessionStatus = 'disconnected' | 'connecting' | 'wrongNetwork' | 'unregistered' | 'ready' | 'error';

/** The chain client's wallet state, for the connect / register gate. */
export interface ChainSession {
  status: ChainSessionStatus;
  address?: `0x${string}`;
  /** The chain the game is deployed on (what the wallet must be on). */
  chainId: number;
  chainName: string;
  /** Player name once registered. */
  name?: string;
  /** Player-facing reason when status is "error" or "wrongNetwork". */
  error?: string;
  /** An injected wallet (window.ethereum) is available. */
  hasInjected: boolean;
  /** Local chain: the Hardhat dev accounts can be used without a browser wallet. */
  canUseDevWallet: boolean;
}
