// SPEC §5: the one interface the UI talks to. MockGameClient now, FhevmGameClient in M8.
// v2 since P4 (docs/PIVOT.md §3.3): layouts carry piece kinds and a public manifest, raids carry a
// crew, outcomes carry fork events. Types come from @squeakeasy/rules/v2.
// Pure types: no React, no Pixi.
import type {
  Crew,
  Element,
  Layout,
  Manifest,
  PlacedKind,
  RaidOutcome,
  RevealKind,
  Route,
  TargetKind,
  UpgradeKey,
} from '@squeakeasy/rules/v2';

export type { Crew, Element, Layout, Manifest, PlacedKind, RaidOutcome, Route, UpgradeKey } from '@squeakeasy/rules/v2';

/** Three plain mice: always unlocked, never countered and never weak (PIVOT §2.1). */
export const PLAIN_CREW: Crew = ['plain', 'plain', 'plain'];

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
  /** Pieces per fork and the vault lane (decrypted for the owner). */
  layout: Layout;
  /** The public piece counts sealed with it (what raiders see on the target card). */
  manifest: Manifest;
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
  /** Upgrade level index per track (0 = level 1). v2 tracks: cap, prod, slot, kinds, crew, budget, nose. */
  levels: Record<UpgradeKey, number>;
  /** Rig points per layout at the `budget` level (rules v2 `budgetFor`). */
  rigBudget: number;
  /** Pieces the editor may place at the `kinds` level (rules v2 `unlockedKinds`). */
  unlockedKinds: PlacedKind[];
  /** Elements the crew picker may use at the `crew` level (rules v2 `unlockedElements`). */
  crewElements: Element[];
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
  /**
   * Public piece counts of the layout that defends this target's next raid (PIVOT §2.3).
   * Positions, lanes and the vault stay sealed.
   */
  manifest: Manifest;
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
  /** Fork: a piece is there (hit, weak hit or countered). Gate: no vault there. */
  bad: boolean;
  /** What the replay showed in that cell (rules v2 `revealedCells`). */
  kind: RevealKind;
}

export interface RaidResult {
  route: Route;
  /** The crew that walked it, lead order (mouse i leads forks i and i + 3). */
  crew: Crew;
  /** v2 outcome: hpAfter and forkEvents per fork. */
  outcome: RaidOutcome;
  handles: Record<string, string>;
  /** Where the loot landed: the pantry up to its cap, the rest spills into the vault. */
  toStore: number;
  toVault: number;
}

export interface DefenseReport {
  attacker: string;
  route: Route;
  /** The attacker's crew (the defender may decrypt it, PIVOT §2.4). */
  crew: Crew;
  /** The layout that defended (auto-filled if the slot was never sealed). */
  layout: Layout;
  /** Its public manifest. */
  manifest: Manifest;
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
  /**
   * Seal a layout with its public manifest. Fails (ok: false) on a locked piece or an over-budget
   * manifest. A layout that does not match its manifest is accepted but defends nothing (PIVOT §2.3).
   */
  sealLayout(slot: number, layout: Layout, manifest: Manifest): Promise<TxReceipt>;
  bank(dir: 'toVault' | 'toStore', amount: number): Promise<TxReceipt>;
  listTargets(): Promise<TargetSummary[]>;
  /** Throws with a player-facing message (energy, shutters, a locked crew element, a revert). */
  raid(targetId: string, route: Route, crew: Crew, onProgress?: (s: RaidStage) => void): Promise<RaidResult>;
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
