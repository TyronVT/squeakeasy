// SPEC §12 (M8): the GameClient on a real FHEVM chain. Encrypts inputs with @zama-fhe/sdk, sends
// transactions with viem, decrypts what the ACL lets this player see, and maps it all onto the same
// types the mock returns, so the UI doesn't know which client it's talking to.
//
// Loaded lazily (see ./lazy.ts), so mock mode never ships viem or the SDK.
//
// P4 bridge: the GameClient speaks rules v2, but this client still talks to the v1 contract
// (`SqueakeasyGame`); P5 moves it to `SqueakeasyGameV2`. Until then reads are mapped onto v2 shapes
// (every v1 trap is a spike, a hit is a `hit` event, a raid's crew is plain), and the v2-only
// choices the v1 contract cannot express fail with `CHAIN_V2_PENDING`: sealing anything but one
// spike per fork, a crew with an element, and the new upgrade tracks.
import {
  BaseError,
  ContractFunctionRevertedError,
  createPublicClient,
  createWalletClient,
  custom,
  http,
  parseEventLogs,
  type Account,
  type Chain,
  type EIP1193Provider,
  type Hex,
  type Log,
  type PublicClient,
  type WalletClient,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { hardhat as viemHardhat, sepolia as viemSepolia } from 'viem/chains';
import type { ZamaSDK } from '@zama-fhe/sdk';
import { squeakeasyGameAbi as abi } from '@squeakeasy/contracts';
import {
  COLUMNS,
  defenderTrophyDelta,
  ENERGY_MAX,
  leagueFor,
  packColumns,
  PRODUCTION_PER_HOUR,
  raiderTrophyDelta,
  STORE_CAP,
  unpackColumns,
  UPGRADE_KEYS as V1_UPGRADE_KEYS,
} from '@squeakeasy/rules';
import {
  budgetFor,
  emptyManifest,
  FORKS,
  manifestOf,
  revealedCells,
  unlockedElements,
  unlockedKinds,
  UPGRADE_KEYS,
  whiskerCap,
  type Crew,
  type ForkEvent,
  type Lane,
  type Layout,
  type Manifest,
  type RaidOutcome,
  type Route,
  type SniffQuestion,
  type Stars,
  type UpgradeKey,
} from '@squeakeasy/rules/v2';
import {
  CHECKLIST,
  PLAIN_CREW,
  type ChainLogEntry,
  type ChainSession,
  type ChecklistKey,
  type DefenseReport,
  type GameClient,
  type IntelDot,
  type LayoutSlot,
  type LoopPhase,
  type PlayerState,
  type RaidResult,
  type RaidStage,
  type SniffReceipt,
  type SniffRecord,
  type TargetSummary,
  type TxReceipt,
  type WalletKind,
} from '../GameClient';
import { shortHandle } from '../handles';
import { lanesOf, layoutFromLanes } from '../layouts';
import { chainConfig, CLEARTEXT_GATEWAY, DEV_ACCOUNTS, SEPOLIA_KEY_CONTRACTS, type ChainConfig } from './config';

type Address = `0x${string}`;

/** Why a v2-only choice fails in chain mode until P5 moves this client to contract v2. */
export const CHAIN_V2_PENDING = 'Chain mode moves to contract v2 in P5.';

/** A v1 layout (7 lanes) as a v2 layout: the v1 contract rigs one spike per fork. */
export function v1Layout(packed: number): Layout {
  return layoutFromLanes(unpackColumns(packed & 0x3fff));
}

/** Public manifest of any v1 burrow: one trap (a spike) on every fork. */
export function v1Manifest(): Manifest {
  return { ...emptyManifest(), spike: FORKS };
}

/** v1 per-fork HP → v2 fork events: a drop is a hit, nothing after the crew fell. */
export function v1ForkEvents(hpStart: number, hpAfter: readonly number[]): ForkEvent[] {
  return Array.from({ length: FORKS }, (_, j) => {
    const before = j === 0 ? hpStart : (hpAfter[j - 1] ?? 0);
    return before > 0 && (hpAfter[j] ?? 0) < before ? 'hit' : 'clear';
  });
}

/** v1 contract level slots (trap, hp, cap, prod, slot) → v2 tracks; the new tracks read level 0. */
export function v1Levels(levels: readonly (number | bigint)[]): Record<UpgradeKey, number> {
  const out = Object.fromEntries(UPGRADE_KEYS.map((k) => [k, 0])) as Record<UpgradeKey, number>;
  V1_UPGRADE_KEYS.forEach((k, i) => {
    if (k in out) out[k as UpgradeKey] = Number(levels[i] ?? 0);
  });
  return out;
}

/** A v1 builder key index as a v2 track, or null for the removed `trap` / `hp` tracks. */
function v2Key(v1Index: number): UpgradeKey | null {
  const k = V1_UPGRADE_KEYS[v1Index];
  return k && (UPGRADE_KEYS as readonly string[]).includes(k) ? (k as UpgradeKey) : null;
}
type PlayerView = Awaited<ReturnType<FhevmGameClient['readPlayer']>>;
type RaidView = Awaited<ReturnType<FhevmGameClient['readRaid']>>;

const CAMP_NAMES = ['Bandit camp A', 'Bandit camp B', 'Bandit camp C'] as const;
const RIVAL_NAMES = ['kaito.eth', 'bayani.sol'] as const;

/** Player-facing text for the contract's custom errors. */
const REVERTS: Record<string, string> = {
  NotRegistered: 'That burrow is not registered.',
  AlreadyRegistered: 'This wallet already has a burrow.',
  BadName: 'Pick a name of 1 to 24 characters.',
  BadSlot: 'That layout slot is locked.',
  OutOfEnergy: 'Out of energy. Wait for it to refill.',
  Shielded: 'Their shutters are down. Try again later.',
  SelfRaid: "You can't raid your own burrow.",
  CampCleared: 'Camp already cleared today.',
  NoCamps: "Today's camps aren't drawn yet.",
  BadCamp: 'That camp does not exist.',
  BadUpgrade: "That upgrade can't go higher.",
  BuilderBusy: 'Your builder is busy.',
  NoPendingPayment: 'No upgrade is waiting for payment.',
  AlreadySettled: 'That raid is already settled.',
  UnknownRaid: 'Unknown raid.',
};

/** Turn any thrown value into a short, player-facing message. */
export function chainErrorText(err: unknown): string {
  if (err instanceof BaseError) {
    const revert = err.walk((e) => e instanceof ContractFunctionRevertedError);
    if (revert instanceof ContractFunctionRevertedError) {
      const name = revert.data?.errorName;
      if (name && REVERTS[name]) return REVERTS[name];
    }
    if (/user rejected|denied/i.test(err.message)) return 'You cancelled that in your wallet.';
    return err.shortMessage || err.message;
  }
  return err instanceof Error ? err.message : String(err);
}

function storageGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // not persisted
  }
}

const sameAddr = (a?: string | null, b?: string | null) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

export class FhevmGameClient implements GameClient {
  private readonly cfg: ChainConfig;
  private readonly chain: Chain;
  private readonly publicClient: PublicClient;
  private walletClient: WalletClient | null = null;
  private account: Account | Address | null = null;
  private sdk: ZamaSDK | null = null;
  private walletKind: WalletKind | null = null;
  private _session: ChainSession;
  private readonly listeners = new Set<(s: ChainSession) => void>();
  private spm = 60;
  /** Real timestamp of game minute 480 ("Day 1 · 08:00", like the mock): the deploy block's time. */
  private epoch = 0;
  /** Events cache: everything the contract emitted, fetched incrementally. */
  private logs: Log[] = [];
  private logsTo: bigint | null = null;
  private blockTimes = new Map<bigint, number>();
  /** Last decrypted pantry (raw, before pending production), for the spill split after a raid. */
  private lastStore = 0;
  private lastCap: number = STORE_CAP[0];
  private rivals = new Map<Address, { sdk: ZamaSDK; wallet: WalletClient; account: Account }>();

  constructor() {
    this.cfg = chainConfig();
    this.chain = this.cfg.local ? viemHardhat : this.cfg.chainId === viemSepolia.id ? viemSepolia : { ...viemHardhat, id: this.cfg.chainId };
    this.publicClient = createPublicClient({ chain: this.chain, transport: http(this.cfg.rpcUrl) }) as PublicClient;
    this._session = {
      status: 'disconnected',
      chainId: this.cfg.chainId,
      chainName: this.cfg.chainName,
      hasInjected: typeof window !== 'undefined' && !!(window as { ethereum?: unknown }).ethereum,
      canUseDevWallet: this.cfg.local,
    };
  }

  // ---------------------------------------------------------------------------
  // Session
  // ---------------------------------------------------------------------------

  session(): ChainSession {
    return { ...this._session };
  }

  onSessionChange(fn: (s: ChainSession) => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private setSession(patch: Partial<ChainSession>): ChainSession {
    this._session = { ...this._session, ...patch };
    const s = this.session();
    for (const fn of this.listeners) fn(s);
    return s;
  }

  private get game(): Address {
    if (!this.cfg.gameAddress) throw new Error('No SqueakeasyGame address configured (NEXT_PUBLIC_GAME_ADDRESS).');
    return this.cfg.gameAddress;
  }

  private get me(): Address {
    const a = this._session.address;
    if (!a || !this.walletClient) throw new Error('Connect a wallet first.');
    return a;
  }

  /** Reconnect silently on page load (dev wallet, or an injected wallet that is already authorised). */
  async resume(): Promise<void> {
    const kind = storageGet('squeakeasy.wallet') as WalletKind | null;
    if (kind === 'dev' && this.cfg.local) await this.connect('dev');
    else if (kind === 'injected' && this._session.hasInjected) {
      const eth = (window as { ethereum?: EIP1193Provider }).ethereum!;
      const accounts = (await eth.request({ method: 'eth_accounts' })) as Address[];
      if (accounts.length) await this.connect('injected');
    }
  }

  async connect(kind: WalletKind): Promise<ChainSession> {
    this.setSession({ status: 'connecting', error: undefined });
    try {
      if (kind === 'dev') {
        if (!this.cfg.local) throw new Error('The dev wallet only exists on the local chain.');
        const account = privateKeyToAccount(DEV_ACCOUNTS[0]);
        this.walletClient = createWalletClient({ account, chain: this.chain, transport: http(this.cfg.rpcUrl) });
        this.account = account;
      } else {
        const eth = (window as { ethereum?: EIP1193Provider }).ethereum;
        if (!eth) throw new Error('No browser wallet found. Install one (e.g. MetaMask) to play on chain.');
        const [address] = (await eth.request({ method: 'eth_requestAccounts' })) as Address[];
        if (!address) throw new Error('The wallet shared no account.');
        const chainHex = (await eth.request({ method: 'eth_chainId' })) as string;
        if (Number(chainHex) !== this.cfg.chainId) {
          try {
            await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: `0x${this.cfg.chainId.toString(16)}` }] });
          } catch {
            return this.setSession({
              status: 'wrongNetwork',
              address,
              error: `Your wallet is on another network. Switch it to ${this.cfg.chainName}.`,
            });
          }
        }
        this.walletClient = createWalletClient({ account: address, chain: this.chain, transport: custom(eth) });
        this.account = address;
        this.watchInjected(eth);
      }
      this.walletKind = kind;
      storageSet('squeakeasy.wallet', kind);
      this.sdk = await this.makeSdk(this.walletClient);
      const address = this.addressOf(this.account);
      this.spm = Number(await this.publicClient.readContract({ address: this.game, abi, functionName: 'secondsPerMinute' }));
      if (!this.epoch) this.epoch = Number((await this.publicClient.getBlock({ blockNumber: this.cfg.deployBlock })).timestamp);
      const p = await this.readPlayer(address);
      return this.setSession({ status: p.registered ? 'ready' : 'unregistered', address, name: p.registered ? p.name : undefined });
    } catch (err) {
      return this.setSession({ status: 'error', error: chainErrorText(err) });
    }
  }

  private watchInjected(eth: EIP1193Provider): void {
    const reconnect = () => void this.connect('injected');
    eth.on?.('accountsChanged', reconnect);
    eth.on?.('chainChanged', reconnect);
  }

  async disconnect(): Promise<void> {
    this.walletClient = null;
    this.account = null;
    this.sdk = null;
    this.walletKind = null;
    storageSet('squeakeasy.wallet', '');
    this.setSession({ status: 'disconnected', address: undefined, name: undefined, error: undefined });
  }

  async registerPlayer(name: string): Promise<TxReceipt> {
    const clean = name.trim();
    if (clean.length < 1 || clean.length > 24) return { ok: false, tx: '', error: 'Pick a name of 1 to 24 characters.' };
    const r = await this.send('register', [clean]);
    if (r.ok) this.setSession({ status: 'ready', name: clean });
    return r;
  }

  private addressOf(a: Account | Address | null): Address {
    if (!a) throw new Error('Connect a wallet first.');
    return typeof a === 'string' ? a : a.address;
  }

  /** One SDK per wallet: local chain → cleartext relayer; Sepolia → our relayer proxy (API key server-side). */
  private async makeSdk(walletClient: WalletClient): Promise<ZamaSDK> {
    const [{ ZamaSDK, cleartext }, { createConfig }, chains] = await Promise.all([
      import('@zama-fhe/sdk'),
      import('@zama-fhe/sdk/viem'),
      import('@zama-fhe/sdk/chains'),
    ]);
    if (this.cfg.local) {
      const local = { ...chains.hardhat, network: this.cfg.rpcUrl, ...CLEARTEXT_GATEWAY };
      return new ZamaSDK(
        createConfig({ chains: [local], publicClient: this.publicClient, walletClient, relayers: { [local.id]: cleartext() } }),
      );
    }
    const { web } = await import('@zama-fhe/sdk/web');
    const relayerUrl = new URL(this.cfg.relayerUrl, window.location.origin).href;
    const remote = { ...chains.sepolia, ...SEPOLIA_KEY_CONTRACTS, network: this.cfg.rpcUrl, relayerUrl };
    return new ZamaSDK(
      createConfig({
        chains: [remote],
        publicClient: this.publicClient,
        walletClient,
        relayers: { [remote.id]: web() },
        // Multi-threaded WASM needs cross-origin isolation (COOP/COEP headers), which would also block
        // third-party wallet popups and embeds; encrypt on one thread unless the page is isolated.
        runtime: { singleThread: !globalThis.crossOriginIsolated },
      }),
    );
  }

  // ---------------------------------------------------------------------------
  // Low-level helpers
  // ---------------------------------------------------------------------------

  private async send(functionName: string, args: readonly unknown[], wallet: WalletClient | null = this.walletClient): Promise<TxReceipt & { logs?: Log[] }> {
    if (!wallet?.account) return { ok: false, tx: '', error: 'Connect a wallet first.' };
    try {
      // Simulate first so reverts come back as named errors, not a bare "execution reverted".
      const { request } = await this.publicClient.simulateContract({
        address: this.game,
        abi,
        functionName: functionName as never,
        args: args as never,
        account: wallet.account,
      });
      const hash = await wallet.writeContract(request as never);
      const receipt = await this.publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== 'success') return { ok: false, tx: hash, error: 'The transaction reverted.' };
      return { ok: true, tx: hash, logs: receipt.logs };
    } catch (err) {
      return { ok: false, tx: '', error: chainErrorText(err) };
    }
  }

  private async encrypt16(value: number, sdk = this.sdk, user: Address = this.me): Promise<[Hex, Hex]> {
    if (!sdk) throw new Error('Connect a wallet first.');
    const r = await sdk.encrypt({ values: [{ value: BigInt(value), type: 'euint16' }], contractAddress: this.game, userAddress: user });
    return [r.encryptedValues[0] as Hex, r.inputProof as Hex];
  }

  private async encrypt32(value: number): Promise<[Hex, Hex]> {
    if (!this.sdk) throw new Error('Connect a wallet first.');
    const r = await this.sdk.encrypt({ values: [{ value: BigInt(value), type: 'euint32' }], contractAddress: this.game, userAddress: this.me });
    return [r.encryptedValues[0] as Hex, r.inputProof as Hex];
  }

  /** User-decrypt handles this player is allowed to read (zero handles read as 0). */
  private async decrypt(handles: readonly Hex[], sdk = this.sdk): Promise<Map<string, bigint | boolean>> {
    if (!sdk) throw new Error('Connect a wallet first.');
    const unique = [...new Set(handles.filter((h) => h && BigInt(h) !== 0n))];
    const out = new Map<string, bigint | boolean>();
    if (unique.length) {
      const vals = await sdk.decryption.decryptValues(unique.map((h) => ({ encryptedValue: h, contractAddress: this.game })));
      for (const h of unique) out.set(h.toLowerCase(), vals[h as keyof typeof vals] as bigint | boolean);
    }
    return out;
  }

  private static num(m: Map<string, bigint | boolean>, h: Hex): number {
    const v = m.get(h.toLowerCase());
    return typeof v === 'boolean' ? Number(v) : Number(v ?? 0n);
  }

  /** Game minutes for a chain timestamp: minutes since the deployment, starting at Day 1 · 08:00. */
  private minutesAt(ts: number): number {
    return ts <= 0 ? 0 : 480 + Math.floor((ts - this.epoch) / this.spm);
  }

  private async now(): Promise<{ ts: number; minutes: number }> {
    const b = await this.publicClient.getBlock({ blockTag: 'latest' });
    const ts = Number(b.timestamp);
    return { ts, minutes: this.minutesAt(ts) };
  }

  async readPlayer(who: Address) {
    return this.publicClient.readContract({ address: this.game, abi, functionName: 'getPlayer', args: [who] });
  }

  async readRaid(id: bigint) {
    return this.publicClient.readContract({ address: this.game, abi, functionName: 'getRaid', args: [id] });
  }

  /** Fetch new contract events since the last call (one fetch at a time; parallel reads share it). */
  private syncing: Promise<Log[]> | null = null;
  private seen = new Set<string>();
  private syncLogs(): Promise<Log[]> {
    this.syncing ??= this.fetchLogs().finally(() => {
      this.syncing = null;
    });
    return this.syncing;
  }

  private async fetchLogs(): Promise<Log[]> {
    // No cache: viem caches the block number for a few seconds, which would skip a fresh tx's events.
    const latest = await this.publicClient.getBlockNumber({ cacheTime: 0 });
    const from = this.logsTo === null ? this.cfg.deployBlock : this.logsTo + 1n;
    if (from <= latest) {
      const fresh = await this.publicClient.getLogs({ address: this.game, fromBlock: from, toBlock: latest });
      for (const l of fresh) {
        const id = `${l.transactionHash}:${l.logIndex}`;
        if (this.seen.has(id)) continue;
        this.seen.add(id);
        this.logs.push(l);
      }
      this.logsTo = latest;
    }
    return this.logs;
  }

  private async events() {
    return parseEventLogs({ abi, logs: await this.syncLogs() });
  }

  private async blockMinutes(block: bigint | null): Promise<number> {
    if (block === null) return 0;
    let ts = this.blockTimes.get(block);
    if (ts === undefined) {
      ts = Number((await this.publicClient.getBlock({ blockNumber: block })).timestamp);
      this.blockTimes.set(block, ts);
    }
    return this.minutesAt(ts);
  }

  private async nameOf(who: Address): Promise<string> {
    if (sameAddr(who, this._session.address)) return 'you';
    const p = await this.readPlayer(who);
    return p.registered ? p.name : `${who.slice(0, 6)}…${who.slice(-4)}`;
  }

  // ---------------------------------------------------------------------------
  // Reads
  // ---------------------------------------------------------------------------

  async getState(): Promise<PlayerState> {
    const me = this.me;
    const [p, now, evs] = await Promise.all([this.readPlayer(me), this.now(), this.events()]);
    const deckSize = Number(p.deckSize);
    const deckHandles = p.deck.slice(0, deckSize) as Hex[];
    const dec = await this.decrypt([p.store as Hex, p.vault as Hex, ...deckHandles]);
    const levels = v1Levels(p.levels);
    // A build past its finish time counts as done (the contract levels up lazily on the next action).
    const building = Number(p.builderState) === 2;
    const finished = building && Number(p.builderDone) <= now.ts;
    const buildKey = v2Key(Number(p.builderKey));
    if (finished && buildKey) levels[buildKey] += 1;
    if (Number(p.builderState) === 1) void this.confirmPendingUpgrade();

    const cap = STORE_CAP[levels.cap] ?? STORE_CAP[0];
    const rawStore = FhevmGameClient.num(dec, p.store as Hex);
    this.lastStore = Math.min(cap, rawStore + Number(p.pendingProduction));
    this.lastCap = cap;
    const deck: LayoutSlot[] = deckHandles.map((h, i) => {
      const layout = v1Layout(FhevmGameClient.num(dec, h));
      return { layout, manifest: manifestOf(layout), saved: !!p.saved[i] };
    });

    const mine = evs.filter((e) => {
      const a = e.args as Record<string, unknown>;
      return sameAddr(a.player as string, me) || sameAddr(a.raider as string, me) || sameAddr(a.defender as string, me);
    });
    const done: Record<ChecklistKey, boolean> = Object.fromEntries(CHECKLIST.map((c) => [c.key, false])) as Record<ChecklistKey, boolean>;
    for (const e of mine) {
      const a = e.args as Record<string, unknown>;
      if (e.eventName === 'Rigged') done.rig = true;
      if (e.eventName === 'Banked' && a.toVault) done.vault = true;
      if (e.eventName === 'Raided' && sameAddr(a.raider as string, me)) done.raid = true;
      if (e.eventName === 'Raided' && sameAddr(a.defender as string, me)) done.raided = true;
      if (e.eventName === 'UpgradeFinished') done.upgrade = true;
    }
    if (finished) done.upgrade = true;

    const report = await this.latestReport(evs);
    const seen = storageGet(`squeakeasy.reportSeen.${me}`);
    return {
      name: p.name,
      now: now.minutes,
      store: this.lastStore,
      vault: FhevmGameClient.num(dec, p.vault as Hex),
      storeCap: cap,
      productionPerHour: PRODUCTION_PER_HOUR[levels.prod] ?? PRODUCTION_PER_HOUR[0],
      energy: Number(p.energy),
      energyMax: ENERGY_MAX,
      energyNextIn: Number(p.energy) >= ENERGY_MAX ? null : Math.max(0, Math.ceil((Number(p.energyNextAt) - now.ts) / this.spm)),
      // P5 stubs: whiskers and revenge tokens live on contract v2 (CHAIN_V2_PENDING).
      whiskers: 0,
      whiskersMax: whiskerCap(levels.nose),
      whiskersNextIn: null,
      revenge: [],
      trophies: Number(p.trophies),
      league: `${leagueFor(Number(p.trophies))} league`,
      shieldUntil: this.minutesAt(Number(p.shieldUntil)),
      levels,
      rigBudget: budgetFor(levels.budget),
      unlockedKinds: unlockedKinds(levels.kinds),
      crewElements: unlockedElements(levels.crew),
      deck,
      nextSlot: Number(p.next),
      builder:
        building && !finished && buildKey
          ? {
              key: buildKey,
              start: this.minutesAt(Number(p.builderStart)),
              done: this.minutesAt(Number(p.builderDone)),
            }
          : null,
      report: report?.report ?? null,
      reportUnseen: !!report && seen !== String(report.id),
      checklist: done,
      phase: (storageGet(`squeakeasy.phase.${me}`) as LoopPhase | null) ?? 'rig',
      handles: {
        store: shortHandle(p.store),
        vault: shortHandle(p.vault),
        layouts: deckHandles.map((h) => shortHandle(h)),
      },
    };
  }

  /** The newest raid against this player, decrypted as the defender. */
  private async latestReport(evs: Awaited<ReturnType<FhevmGameClient['events']>>): Promise<{ id: bigint; report: DefenseReport } | null> {
    const me = this.me;
    const raided = evs.filter((e) => e.eventName === 'Raided' && sameAddr((e.args as { defender: string }).defender, me));
    const last = raided.at(-1);
    if (!last) return null;
    const a = last.args as { raidId: bigint; raider: Address; slot: number; autoFilled: boolean };
    const r = await this.readRaid(a.raidId);
    const { outcome, route } = await this.decryptRaid(r, 'defender');
    const layoutVal = FhevmGameClient.num(await this.decrypt([r.layout as Hex]), r.layout as Hex);
    const layout = v1Layout(layoutVal);
    return {
      id: a.raidId,
      report: {
        attacker: await this.nameOf(a.raider),
        route,
        // The v1 contract has no crews: every v1 raid is a plain crew.
        crew: PLAIN_CREW,
        layout,
        manifest: manifestOf(layout),
        slot: Number(a.slot),
        autoFilled: a.autoFilled,
        outcome: { ...outcome, trophyDelta: -outcome.trophyDelta },
        at: await this.blockMinutes(last.blockNumber),
        trophyDelta: r.settled ? Number(r.defenderTrophyDelta) : defenderTrophyDelta(outcome.stars),
      },
    };
  }

  /** Decrypt a raid's replay data (this player must be its raider or defender). */
  private async decryptRaid(r: RaidView, as: 'raider' | 'defender'): Promise<{ outcome: RaidOutcome; route: Route }> {
    const handles = [...r.hpAfter, r.storeSlice, r.storeLoot, r.vaultLoot, r.vaulted, r.route] as Hex[];
    const dec = await this.decrypt(handles);
    const stars = r.settled ? (Number(r.clearStars) as Stars) : await this.publicStars(r.stars as Hex);
    const kind = r.camp ? 'camp' : 'rival';
    void as;
    const hpStart = Number(r.hpStart);
    const hpAfter = [...r.hpAfter].map((h) => FhevmGameClient.num(dec, h as Hex));
    return {
      route: unpackColumns(FhevmGameClient.num(dec, r.route as Hex) & 0x3fff),
      outcome: {
        hpStart,
        hpAfter,
        forkEvents: v1ForkEvents(hpStart, hpAfter),
        storeSlice: FhevmGameClient.num(dec, r.storeSlice as Hex),
        storeLoot: FhevmGameClient.num(dec, r.storeLoot as Hex),
        vaulted: FhevmGameClient.num(dec, r.vaulted as Hex) === 1,
        vaultLoot: FhevmGameClient.num(dec, r.vaultLoot as Hex),
        stars,
        trophyDelta: raiderTrophyDelta(stars, kind),
      },
    };
  }

  private async publicStars(h: Hex): Promise<Stars> {
    if (!this.sdk) throw new Error('Connect a wallet first.');
    const r = await this.sdk.decryption.decryptPublicValues([h]);
    return Number(r.clearValues[h as keyof typeof r.clearValues] ?? 0) as Stars;
  }

  async listTargets(): Promise<TargetSummary[]> {
    const me = this.me;
    const count = await this.publicClient.readContract({ address: this.game, abi, functionName: 'playerCount' });
    const addrs = (await this.publicClient.readContract({
      address: this.game,
      abi,
      functionName: 'playersPage',
      args: [0n, count],
    })) as readonly Address[];
    const rivals = await Promise.all(
      addrs.filter((a) => !sameAddr(a, me)).map(async (a) => ({ a, p: await this.readPlayer(a) })),
    );
    const [day, camps] = await this.publicClient.readContract({ address: this.game, abi, functionName: 'getCamps', args: [me] });
    const out: TargetSummary[] = rivals.map(({ a, p }) => ({
      id: a,
      name: p.name,
      kind: 'rival',
      trophies: Number(p.trophies),
      manifest: v1Manifest(),
      deckSize: Number(p.deckSize),
      shieldUntil: this.minutesAt(Number(p.shieldUntil)),
      cleared: false,
      sniffsLeft: 0, // P5 stub (CHAIN_V2_PENDING)
      sealedHandle: shortHandle(p.store),
    }));
    camps.forEach((c, i) => {
      out.push({
        // Not drawn yet today: raiding it draws today's camps first (one extra transaction).
        id: `camp:${day}:${i}`,
        name: CAMP_NAMES[i]!,
        kind: 'camp',
        trophies: 0,
        manifest: v1Manifest(),
        deckSize: 1,
        shieldUntil: 0,
        cleared: c.clearedByCaller,
        sniffsLeft: 0, // P5 stub (CHAIN_V2_PENDING)
        sealedHandle: c.exists ? shortHandle(c.store) : '0x····…··',
      });
    });
    return out;
  }

  async getLog(): Promise<ChainLogEntry[]> {
    const me = this.me;
    const evs = await this.events();
    const out: ChainLogEntry[] = [];
    // RaidSettled carries no address: it's mine when the raid it settles is.
    const myRaids = new Set(
      evs
        .filter((e) => e.eventName === 'Raided')
        .filter((e) => {
          const a = e.args as { raider: string; defender: string };
          return sameAddr(a.raider, me) || sameAddr(a.defender, me);
        })
        .map((e) => String((e.args as { raidId: bigint }).raidId)),
    );
    for (const e of evs) {
      const a = e.args as Record<string, unknown>;
      const involves =
        sameAddr(a.player as string, me) ||
        sameAddr(a.raider as string, me) ||
        sameAddr(a.defender as string, me) ||
        (e.eventName === 'RaidSettled' && myRaids.has(String(a.raidId)));
      if (!involves && e.eventName !== 'CampsRefreshed') continue;
      const at = await this.blockMinutes(e.blockNumber);
      switch (e.eventName) {
        case 'Registered':
          out.push({ at, call: `register("${String(a.name)}")`, publicData: 'new burrow · 4 random layouts', encrypted: 'pantry, vault and layouts as euint32 / euint16', whoCanDecrypt: 'you' });
          break;
        case 'Rigged':
          out.push({ at, call: `rig(${Number(a.slot)}, encLayout, proof)`, publicData: `layout slot ${Number(a.slot) + 1} replaced${a.feeCharged ? ` · fee 50` : ''}`, encrypted: 'layout (euint16)', whoCanDecrypt: 'you (the contract computes on it)' });
          break;
        case 'Banked':
          out.push({ at, call: a.toVault ? 'bank(toVault, encAmount, proof)' : 'bank(toStore, encAmount, proof)', publicData: 'direction only', encrypted: 'amount (euint32), clamped with FHE.min', whoCanDecrypt: 'you' });
          break;
        case 'Raided': {
          const raider = a.raider as Address;
          const r = await this.readRaid(a.raidId as bigint);
          const target = a.camp ? CAMP_NAMES[Number(a.campIndex)] ?? 'a camp' : await this.nameOf(a.defender as Address);
          const by = sameAddr(raider, me) ? '' : ` by ${await this.nameOf(raider)}`;
          out.push({
            at,
            call: `${a.camp ? 'raidCamp' : 'raid'}(${target}, encRoute, proof)${by}`,
            publicData: r.settled ? `${Number(r.clearStars)} stars` : 'stars pending public decryption',
            encrypted: `route ${shortHandle(r.route)} · loot ${shortHandle(r.storeLoot)} · hp ${shortHandle(r.hpAfter[5])}`,
            whoCanDecrypt: a.camp ? 'you' : `raider + defender`,
          });
          break;
        }
        case 'RaidSettled':
          out.push({ at, call: `settle(raid #${String(a.raidId)}, stars, kmsProof)`, publicData: `${Number(a.stars)} stars · trophies ${Number(a.raiderTrophyDelta) >= 0 ? '+' : ''}${Number(a.raiderTrophyDelta)}`, encrypted: '—', whoCanDecrypt: 'public' });
          break;
        case 'UpgradeStarted':
          out.push({ at, call: `startUpgrade(${V1_UPGRADE_KEYS[Number(a.key)]})`, publicData: 'paid? → public decrypt', encrypted: 'debit from pantry + vault (euint32)', whoCanDecrypt: 'you' });
          break;
        case 'UpgradeConfirmed':
          out.push({ at, call: `confirmUpgrade(paid, kmsProof)`, publicData: a.paid ? 'paid → building' : 'not enough gold', encrypted: '—', whoCanDecrypt: 'public' });
          break;
        case 'UpgradeFinished':
          out.push({ at, call: `finishUpgrade(${V1_UPGRADE_KEYS[Number(a.key)]})`, publicData: `level ${Number(a.level) + 1}`, encrypted: '—', whoCanDecrypt: 'public' });
          break;
        case 'CampsRefreshed':
          out.push({ at, call: 'refreshCamps()', publicData: '3 new bandit camps', encrypted: 'layouts and gold drawn with FHE.rand', whoCanDecrypt: 'nobody' });
          break;
      }
    }
    return out.reverse();
  }

  async getIntel(targetId: string): Promise<IntelDot[]> {
    const me = this.me;
    const evs = await this.events();
    const camp = targetId.startsWith('camp:') ? targetId.split(':') : null;
    const mine = evs.filter((e) => {
      if (e.eventName !== 'Raided') return false;
      const a = e.args as { raider: string; defender: string; camp: boolean; campDay: bigint; campIndex: number };
      if (!sameAddr(a.raider, me)) return false;
      return camp ? a.camp && String(a.campDay) === camp[1] && String(a.campIndex) === camp[2] : sameAddr(a.defender, targetId);
    });
    const last = mine.at(-1);
    if (!last) return [];
    const r = await this.readRaid((last.args as { raidId: bigint }).raidId);
    const { outcome, route } = await this.decryptRaid(r, 'raider');
    return revealedCells(outcome, route).map(
      (c): IntelDot => ({ col: c.col, lane: c.lane, kind: c.kind, bad: c.col < FORKS ? c.kind !== 'clear' : !outcome.vaulted }),
    );
  }

  /** P5 stub: sniffs live on contract v2 (CHAIN_V2_PENDING). */
  async getSniffs(targetId: string): Promise<SniffRecord[]> {
    void targetId;
    return [];
  }

  /** P5 stub: sniffs live on contract v2. */
  async sniff(targetId: string, question: SniffQuestion): Promise<SniffReceipt> {
    void targetId;
    void question;
    throw new Error(`Sniffing isn't on the chain yet. ${CHAIN_V2_PENDING}`);
  }

  /** P5 stub: revenge tokens live on contract v2. */
  async revenge(raidId: string, route: Route, crew: Crew, onProgress?: (s: RaidStage) => void): Promise<RaidResult> {
    void raidId;
    void route;
    void crew;
    void onProgress;
    throw new Error(`Revenge raids aren't on the chain yet. ${CHAIN_V2_PENDING}`);
  }

  async markReportSeen(): Promise<void> {
    const evs = await this.events();
    const last = evs.filter((e) => e.eventName === 'Raided' && sameAddr((e.args as { defender: string }).defender, this.me)).at(-1);
    if (last) storageSet(`squeakeasy.reportSeen.${this.me}`, String((last.args as { raidId: bigint }).raidId));
  }

  async setPhase(phase: LoopPhase): Promise<void> {
    storageSet(`squeakeasy.phase.${this.me}`, phase);
  }

  // ---------------------------------------------------------------------------
  // Transactions
  // ---------------------------------------------------------------------------

  async sealLayout(slot: number, layout: Layout, manifest: Manifest): Promise<TxReceipt> {
    // The v1 contract seals 7 lanes: one spike per fork. Anything else needs contract v2.
    if (layout.forks.some((f) => f.kind !== 'spike') || manifest.spike !== FORKS) {
      return { ok: false, tx: '', error: `For now the chain seals one spike per fork. ${CHAIN_V2_PENDING}` };
    }
    let packed: number;
    try {
      packed = packColumns(lanesOf(layout));
    } catch {
      return { ok: false, tx: '', error: 'A layout needs one lane per fork and one for the back door.' };
    }
    const [handle, proof] = await this.encrypt16(packed);
    return this.send('rig', [slot, handle, proof]);
  }

  async bank(dir: 'toVault' | 'toStore', amount: number): Promise<TxReceipt> {
    const [handle, proof] = await this.encrypt32(Math.max(0, Math.floor(amount)));
    return this.send('bank', [dir === 'toVault', handle, proof]);
  }

  async startUpgrade(key: UpgradeKey): Promise<TxReceipt> {
    const k = (V1_UPGRADE_KEYS as readonly string[]).indexOf(key);
    if (k < 0) return { ok: false, tx: '', error: `That upgrade isn't on the chain yet. ${CHAIN_V2_PENDING}` };
    const r = await this.send('startUpgrade', [k]);
    if (!r.ok) return r;
    return this.confirmPendingUpgrade();
  }

  /** Step 2 of an upgrade: publicly decrypt the "paid" bit and submit it with its KMS proof. */
  private confirming: Promise<TxReceipt> | null = null;
  private confirmPendingUpgrade(): Promise<TxReceipt> {
    this.confirming ??= (async () => {
      try {
        const p = await this.readPlayer(this.me);
        if (Number(p.builderState) !== 1) return { ok: true, tx: '' };
        const h = p.builderPaid as Hex;
        const pub = await this.sdk!.decryption.decryptPublicValues([h]);
        const r = await this.send('confirmUpgrade', [pub.abiEncodedClearValues, pub.decryptionProof]);
        if (!r.ok) return r;
        const paid = !!pub.clearValues[h as keyof typeof pub.clearValues];
        return paid ? r : { ok: false, tx: r.tx, error: 'Not enough gold' };
      } finally {
        this.confirming = null;
      }
    })();
    return this.confirming;
  }

  async raid(targetId: string, route: Route, crew: Crew, onProgress?: (s: RaidStage) => void): Promise<RaidResult> {
    if (crew.some((e) => e !== 'plain')) throw new Error(`For now the chain raids with a plain crew. ${CHAIN_V2_PENDING}`);
    const me = this.me;
    const camp = targetId.startsWith('camp:') ? Number(targetId.split(':')[2]) : null;
    const storeBefore = this.lastStore;
    const capBefore = this.lastCap;

    onProgress?.('encrypting');
    const packed = packColumns(route);
    if (camp !== null) {
      const [, camps] = await this.publicClient.readContract({ address: this.game, abi, functionName: 'getCamps', args: [me] });
      if (!camps[camp]?.exists) {
        const drawn = await this.send('refreshCamps', []);
        if (!drawn.ok) throw new Error(drawn.error);
      }
    }
    const [handle, proof] = await this.encrypt16(packed);

    onProgress?.('submitted');
    const sent = camp !== null ? this.send('raidCamp', [camp, handle, proof]) : this.send('raid', [targetId as Address, handle, proof]);
    onProgress?.('computing');
    const r = await sent;
    if (!r.ok) throw new Error(r.error);
    const raidLog = parseEventLogs({ abi, logs: r.logs ?? [], eventName: 'Raided' })[0];
    if (!raidLog) throw new Error('The raid went through but no Raided event was found.');
    const raidId = raidLog.args.raidId;

    onProgress?.('decrypting');
    const raw = await this.readRaid(raidId);
    const { outcome } = await this.decryptRaid(raw, 'raider');
    // Trophies move on chain once the stars' public decryption is verified.
    if (!raw.settled) {
      const pub = await this.sdk!.decryption.decryptPublicValues([raw.stars as Hex]);
      await this.send('settle', [raidId, pub.abiEncodedClearValues, pub.decryptionProof]);
    }
    const total = outcome.storeLoot + outcome.vaultLoot;
    const toStore = Math.max(0, Math.min(total, capBefore - storeBefore));
    onProgress?.('done');
    return {
      route: [...route],
      crew: PLAIN_CREW,
      outcome,
      handles: {
        route: shortHandle(raw.route),
        loot: shortHandle(raw.storeLoot),
        hpAfter: shortHandle(raw.hpAfter[5]),
        vaulted: shortHandle(raw.vaulted),
        tx: shortHandle(r.tx),
      },
      toStore,
      toVault: total - toStore,
    };
  }

  // ---------------------------------------------------------------------------
  // Local chain only: time travel and rival raids (demo + e2e)
  // ---------------------------------------------------------------------------

  private async travel(minutes: number): Promise<void> {
    const req = this.publicClient.request as unknown as (a: { method: string; params: unknown[] }) => Promise<unknown>;
    await req({ method: 'evm_increaseTime', params: [Math.round(minutes * this.spm)] });
    await req({ method: 'evm_mine', params: [] });
  }

  async advanceTime(minutes: number): Promise<void> {
    if (!this.cfg.local) throw new Error('Time only moves on its own on a live chain.');
    await this.travel(minutes);
  }

  async sleep(): Promise<DefenseReport | null> {
    if (!this.cfg.local) throw new Error('Time only moves on its own on a live chain.');
    await this.travel(180);
    const report = await this.simulateIncomingRaid();
    await this.travel(300);
    return report;
  }

  /** A local dev rival raids you with a random route (null if your shutters are down). */
  async simulateIncomingRaid(): Promise<DefenseReport | null> {
    if (!this.cfg.local) throw new Error('Incoming raids come from real players on a live chain.');
    const me = this.me;
    const p = await this.readPlayer(me);
    const { ts } = await this.now();
    if (Number(p.shieldUntil) > ts) return null;
    const rival = await this.rival(1 + (Math.floor(ts / 3600) % (DEV_ACCOUNTS.length - 1)));
    const route = Array.from({ length: COLUMNS }, () => Math.floor(Math.random() * 4) as Lane);
    const [handle, proof] = await this.encrypt16(packColumns(route), rival.sdk, rival.account.address);
    const r = await this.send('raid', [me, handle, proof], rival.wallet);
    if (!r.ok) throw new Error(r.error);
    const raidLog = parseEventLogs({ abi, logs: r.logs ?? [], eventName: 'Raided' })[0];
    if (raidLog) {
      const raw = await this.readRaid(raidLog.args.raidId);
      const pub = await rival.sdk.decryption.decryptPublicValues([raw.stars as Hex]);
      await this.send('settle', [raidLog.args.raidId, pub.abiEncodedClearValues, pub.decryptionProof], rival.wallet);
    }
    const rep = await this.latestReport(await this.events());
    return rep?.report ?? null;
  }

  private async rival(index: number) {
    const key = DEV_ACCOUNTS[index] ?? DEV_ACCOUNTS[1];
    const account = privateKeyToAccount(key);
    let r = this.rivals.get(account.address);
    if (!r) {
      const wallet = createWalletClient({ account, chain: this.chain, transport: http(this.cfg.rpcUrl) });
      r = { sdk: await this.makeSdk(wallet), wallet, account };
      this.rivals.set(account.address, r);
      const p = await this.readPlayer(account.address);
      if (!p.registered) await this.send('register', [RIVAL_NAMES[(index - 1) % RIVAL_NAMES.length]!], wallet);
    }
    return r;
  }
}

/** Unused-type guard so the PlayerView alias stays checked against the ABI. */
export type { PlayerView };
