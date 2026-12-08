// SPEC §12 (M8), PIVOT P5: the GameClient on a real FHEVM chain, talking to `SqueakeasyGameV2`. Encrypts
// inputs with @zama-fhe/sdk, sends transactions with viem, decrypts what the ACL lets this player see, and
// maps it all onto the same types the mock returns, so the UI doesn't know which client it's talking to.
//
// Encodings are rules v2's (`packLayout`, `packManifest`, `packRoute`, `packForkEvents`, `packSniff`), the
// same bits the contract reads. Nothing here recomputes an outcome: every number comes from the chain.
//
// Loaded lazily (see ./lazy.ts), so mock mode never ships viem or the SDK.
import {
  BaseError,
  ContractFunctionRevertedError,
  createPublicClient,
  createWalletClient,
  custom,
  fallback,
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
import { squeakeasyGameV2Abi as abi } from '@squeakeasy/contracts/v2';
import {
  BASE_DECK,
  COLUMNS,
  defenderTrophyDelta,
  ENERGY_MAX,
  leagueFor,
  PRODUCTION_PER_HOUR,
  raiderTrophyDelta,
  STORE_CAP,
} from '@squeakeasy/rules';
import {
  budgetFor,
  CREW_HP,
  crewAllowed,
  describeSniff,
  emptyManifest,
  FORKS,
  isValidSniff,
  manifestProblem,
  newestRevenge,
  packLayout,
  packManifest,
  packRoute,
  packSniff,
  revealedCells,
  REVENGE_TTL_MIN,
  revengeSuperseded,
  sniffCost,
  sniffProblem,
  SNIFFS_PER_SEAL,
  unlockedElements,
  unlockedKinds,
  unpackForkEvents,
  unpackLayout,
  unpackManifest,
  unpackRoute,
  unpackSniff,
  UPGRADE_KEYS,
  UPGRADES,
  whiskerCap,
  type Crew,
  type Lane,
  type Layout,
  type Manifest,
  type RaidOutcome,
  type RevengeToken,
  type Route,
  type SniffQuestion,
  type Stars,
  type UpgradeKey,
} from '@squeakeasy/rules/v2';
import {
  CHECKLIST,
  NO_CAMP_SNIFF,
  REVENGE_SUPERSEDED,
  SHUTTERED_SNIFF,
  SNIFFED_KEEP,
  SNIFFED_KEEP_MIN,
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
  type RevengeEntry,
  type SniffOnYou,
  type SniffReceipt,
  type SniffRecord,
  type TargetSummary,
  type TxReceipt,
  type WalletKind,
} from '../GameClient';
import { shortHandle } from '../handles';
import { chainConfig, CLEARTEXT_GATEWAY, DEV_ACCOUNTS, SEPOLIA_KEY_CONTRACTS, type ChainConfig } from './config';

type Address = `0x${string}`;

const CAMP_NAMES = ['Bandit camp A', 'Bandit camp B', 'Bandit camp C'] as const;
const RIVAL_NAMES = ['kaito.eth', 'bayani.sol'] as const;

/**
 * Camp i's public manifest before today's camps are drawn (drawing them is a transaction). Mirrors
 * `SqueakeasyGameV2._campCodes`; once drawn, the chain's own manifest is shown (the integration test checks
 * they agree).
 */
export const CAMP_MANIFESTS: readonly Manifest[] = [
  { ...emptyManifest(), spike: 2, grate: 2 },
  { ...emptyManifest(), spike: 2, grate: 1, axe: 1, vent: 1 },
  { ...emptyManifest(), spike: 1, grate: 1, axe: 1, vent: 1, guardIron: 1 },
];

/** Used and expired revenge tokens stay listed this long (game minutes) after they stop working. */
const REVENGE_KEEP_MIN = 1440;
/** At most this many revenge tokens are listed. */
const REVENGE_KEEP = 8;

/** v2 levels (contract order = rules v2 `UPGRADE_KEYS`: cap, prod, slot, kinds, crew, budget, nose). */
export function v2Levels(levels: readonly (number | bigint)[]): Record<UpgradeKey, number> {
  return Object.fromEntries(UPGRADE_KEYS.map((k, i) => [k, Number(levels[i] ?? 0)])) as Record<UpgradeKey, number>;
}

/** The builder fields of the contract's `getPlayer` view. */
export interface BuilderView {
  levels: readonly (number | bigint)[];
  /** 0 idle, 1 awaiting payment, 2 building. */
  builderState: number | bigint;
  builderKey: number | bigint;
  builderDone: number | bigint;
}

/**
 * Levels as the contract will see them on the player's next transaction: a build past its finish time
 * counts as done even though nobody has poked it yet (`rig`, `raid`, `sniff` and `startUpgrade` all
 * finish it first). `finished` is that build's key, or null.
 */
export function settledLevels(p: BuilderView, nowTs: number): { levels: Record<UpgradeKey, number>; finished: UpgradeKey | null } {
  const levels = v2Levels(p.levels);
  const key = UPGRADE_KEYS[Number(p.builderKey)] ?? null;
  const finished = Number(p.builderState) === 2 && Number(p.builderDone) <= nowTs && key ? key : null;
  if (finished) levels[finished] = Math.min(UPGRADES[finished].max, levels[finished] + 1);
  return { levels, finished };
}

/**
 * Layout slots the owner can use at settled levels: a `slot` build that is due opens layout 4 before
 * anybody pokes it, since `rig` finishes the build first. Every slot was auto-filled and shared with the
 * owner at `register`, so the extra slot's handle is readable already. Never more than the view returns.
 */
export function settledDeckSize(contractDeckSize: number | bigint, levels: Pick<Record<UpgradeKey, number>, 'slot'>, slotsInView: number): number {
  return Math.min(slotsInView, Math.max(Number(contractDeckSize), BASE_DECK + levels.slot));
}

/**
 * A revenge token's state from its raid's timestamp, in real seconds like the contract checks it
 * (`_minutes(at) >= REVENGE_TTL_MIN` is expired).
 */
export function revengeClock(atTs: number, nowTs: number, spm: number, used: boolean): { status: RevengeEntry['status']; minutesLeft: number } {
  if (used) return { status: 'used', minutesLeft: 0 };
  const elapsed = nowTs <= atTs ? 0 : Math.floor((nowTs - atTs) / spm);
  return elapsed >= REVENGE_TTL_MIN ? { status: 'expired', minutesLeft: 0 } : { status: 'ready', minutesLeft: REVENGE_TTL_MIN - elapsed };
}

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
  // Manifest checks (rules v2 `manifestProblem` wording).
  BadManifest: 'Piece counts must be whole numbers.',
  TooManyPieces: `Only ${FORKS} forks to fill.`,
  KindLocked: 'That piece is still locked.',
  OverBudget: 'Over the rig budget.',
  // Sniffs (rules v2 `sniffProblem` wording).
  BadSniff: 'That scout has nowhere to go.',
  SelfSniff: "You can't sniff your own burrow.",
  UnknownSniff: 'Unknown sniff.',
  SniffLimit: 'You have sniffed this burrow enough until it reseals.',
  OutOfWhiskers: 'Out of whiskers. They grow back.',
  // Revenge (rules v2 `revengeProblem` wording).
  NoRevenge: 'No revenge on that raid. Only a rival raid on you earns one.',
  RevengeUsed: 'You already took your revenge.',
  RevengeExpired: 'Too late: that grudge has gone cold.',
  // Only the newest token per rival counts (owner's call, P7 open question 9).
  RevengeSuperseded: REVENGE_SUPERSEDED,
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
  if (err instanceof Error) return err.message;
  // A raw EIP-1193 provider error is a plain { code, message } object.
  if (err && typeof err === 'object' && 'message' in err) {
    if ((err as { code?: unknown }).code === 4001) return 'You cancelled that in your wallet.';
    return String((err as { message: unknown }).message);
  }
  return String(err);
}

/** Wallet methods that open a prompt the player has to answer. */
export const WALLET_PROMPTS: ReadonlySet<string> = new Set([
  'eth_requestAccounts',
  'eth_sendTransaction',
  'eth_signTypedData_v4',
  'eth_signTypedData',
  'personal_sign',
  'wallet_switchEthereumChain',
  'wallet_addEthereumChain',
]);

/** The per-transaction gas cap (EIP-7825, 2^24). */
export const TX_GAS_CAP = 16_777_216n;

/** Gas limit to send: the estimate plus 20% headroom, never past the cap (wallets pad by more, up to 1.5x). */
export function gasLimit(estimate: bigint): bigint {
  const padded = (estimate * 6n) / 5n;
  return padded < TX_GAS_CAP ? padded : TX_GAS_CAP;
}

/**
 * A load-balanced public RPC (publicnode) can send the next request to a node a block or two behind
 * the one that just answered: `getLogs` up to the head we were told then fails with "block range
 * extends beyond current head block", and a block or a call at that height "could not be found".
 */
export function isHeadLagError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return err.name === 'BlockNotFoundError' || /beyond current head|block not found|could not be found|header not found/i.test(err.message);
}

/** Run an RPC read, and retry it a few times while the node behind the RPC catches up to the head. */
export async function retryHeadLag<T>(fn: () => Promise<T>, tries = 6, waitMs = 1000): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i >= tries || !isHeadLagError(err)) throw err;
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }
}

/** Reads go to the configured RPC; what it refuses (old logs on a pruned node) goes to the fallback RPC. */
export function readTransport(cfg: Pick<ChainConfig, 'rpcUrl' | 'rpcFallbackUrl'>) {
  return cfg.rpcFallbackUrl ? fallback([http(cfg.rpcUrl), http(cfg.rpcFallbackUrl)]) : http(cfg.rpcUrl);
}

/** publicnode refuses `getLogs` over more than 50,000 blocks; stay under it. */
export const LOG_SPAN = 40_000n;

/** Split [from, to] into inclusive block windows of at most `span` blocks. */
export function logWindows(from: bigint, to: bigint, span = LOG_SPAN): [bigint, bigint][] {
  const out: [bigint, bigint][] = [];
  for (let a = from; a <= to; a += span) out.push([a, a + span - 1n < to ? a + span - 1n : to]);
  return out;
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
const isZeroHandle = (h: string) => !h || BigInt(h) === 0n;
const hex2 = (n: number) => `0x${n.toString(16).padStart(2, '0')}`;

type RaidView = Awaited<ReturnType<FhevmGameClient['readRaid']>>;
type GameEvent = Awaited<ReturnType<FhevmGameClient['events']>>[number];

/** A raid as the chain recorded it, decrypted for its raider or defender. */
interface DecryptedRaid {
  outcome: RaidOutcome;
  route: Route;
  crew: Crew;
}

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
  /** Values this wallet already decrypted, by handle (a handle's value never changes). */
  private plain = new Map<string, bigint | boolean>();
  /** Last decrypted pantry (raw, before pending production), for the spill split after a raid. */
  private lastStore = 0;
  private lastCap: number = STORE_CAP[0];
  private rivals = new Map<Address, { sdk: ZamaSDK; wallet: WalletClient; account: Account }>();
  /** Wallet prompts still open (see `watched`); cleared on disconnect. */
  private prompts = new Set<object>();
  /** Bumped by every connect and disconnect: a connect that was abandoned doesn't write the session. */
  private connectRun = 0;

  constructor() {
    this.cfg = chainConfig();
    this.chain = this.cfg.local ? viemHardhat : this.cfg.chainId === viemSepolia.id ? viemSepolia : { ...viemHardhat, id: this.cfg.chainId };
    this.publicClient = createPublicClient({ chain: this.chain, transport: readTransport(this.cfg) }) as PublicClient;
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
    if (!this.cfg.gameAddress) throw new Error('No SqueakeasyGameV2 address configured (NEXT_PUBLIC_GAME_ADDRESS).');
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

  /** The injected wallet, counting open prompts so the UI can say when the wallet is waiting on the player. */
  private watched(eth: EIP1193Provider): EIP1193Provider {
    const request = async (args: { method: string; params?: unknown }) => {
      const token = {};
      const prompt = WALLET_PROMPTS.has(args.method);
      if (prompt) {
        this.prompts.add(token);
        this.syncWaiting();
      }
      try {
        return await eth.request(args as never);
      } finally {
        if (prompt && this.prompts.delete(token)) this.syncWaiting();
      }
    };
    return { ...eth, request, on: eth.on?.bind(eth), removeListener: eth.removeListener?.bind(eth) } as EIP1193Provider;
  }

  private syncWaiting(): void {
    const waiting = this.prompts.size > 0;
    if (waiting !== !!this._session.walletWaiting) this.setSession({ walletWaiting: waiting });
  }

  async connect(kind: WalletKind): Promise<ChainSession> {
    const run = ++this.connectRun;
    const settle = (patch: Partial<ChainSession>) => (run === this.connectRun ? this.setSession(patch) : this.session());
    this.setSession({ status: 'connecting', error: undefined });
    try {
      if (kind === 'dev') {
        if (!this.cfg.local) throw new Error('The dev wallet only exists on the local chain.');
        const account = privateKeyToAccount(DEV_ACCOUNTS[0]);
        this.walletClient = createWalletClient({ account, chain: this.chain, transport: http(this.cfg.rpcUrl) });
        this.account = account;
      } else {
        const injected = (window as { ethereum?: EIP1193Provider }).ethereum;
        if (!injected) throw new Error('No browser wallet found. Install one (e.g. MetaMask) to play on chain.');
        const eth = this.watched(injected);
        const [address] = (await eth.request({ method: 'eth_requestAccounts' })) as Address[];
        if (run !== this.connectRun) return this.session();
        if (!address) throw new Error('The wallet shared no account.');
        const chainHex = (await eth.request({ method: 'eth_chainId' })) as string;
        if (Number(chainHex) !== this.cfg.chainId) {
          const chainId = `0x${this.cfg.chainId.toString(16)}` as const;
          try {
            await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId }] });
          } catch (switchErr) {
            // The wallet may not know the chain yet: offer to add it (adding also switches). Not after a "no".
            let err: unknown = switchErr;
            if ((switchErr as { code?: unknown })?.code !== 4001) {
              try {
                await eth.request({
                  method: 'wallet_addEthereumChain',
                  params: [{ chainId, chainName: this.cfg.chainName, nativeCurrency: this.chain.nativeCurrency, rpcUrls: [this.cfg.rpcUrl], blockExplorerUrls: this.chain.blockExplorers ? [this.chain.blockExplorers.default.url] : undefined }],
                });
                err = null;
              } catch (addErr) {
                err = addErr;
              }
            }
            if (err !== null || Number(await eth.request({ method: 'eth_chainId' })) !== this.cfg.chainId) {
              return settle({
                status: 'wrongNetwork',
                address,
                error: `Switch your wallet to ${this.cfg.chainName}${err ? ` (${chainErrorText(err)})` : ''}.`,
              });
            }
          }
        }
        this.walletClient = createWalletClient({ account: address, chain: this.chain, transport: custom(eth) });
        this.account = address;
        this.watchInjected(injected);
      }
      this.walletKind = kind;
      this.plain.clear();
      storageSet('squeakeasy.wallet', kind);
      await this.checkContract();
      this.sdk = await this.makeSdk(this.walletClient);
      const address = this.addressOf(this.account);
      this.spm = Number(await this.publicClient.readContract({ address: this.game, abi, functionName: 'secondsPerMinute' }));
      if (!this.epoch) this.epoch = Number((await this.publicClient.getBlock({ blockNumber: this.cfg.deployBlock })).timestamp);
      const p = await this.readPlayer(address);
      return settle({ status: p.registered ? 'ready' : 'unregistered', address, name: p.registered ? p.name : undefined });
    } catch (err) {
      return settle({ status: 'error', error: chainErrorText(err) });
    }
  }

  /** The configured address must be contract v2 (a v1 `SqueakeasyGame` has no sniffs). */
  private async checkContract(): Promise<void> {
    try {
      await this.publicClient.readContract({ address: this.game, abi, functionName: 'sniffCount' });
    } catch {
      throw new Error(
        this.cfg.local
          ? 'No SqueakeasyGameV2 at the configured address. Start the node and run deploy:local again.'
          : 'The game address is not a SqueakeasyGameV2 contract. Deploy v2 and update NEXT_PUBLIC_GAME_ADDRESS.',
      );
    }
  }

  private watchInjected(eth: EIP1193Provider): void {
    const reconnect = () => void this.connect('injected');
    eth.on?.('accountsChanged', reconnect);
    eth.on?.('chainChanged', reconnect);
  }

  async disconnect(): Promise<void> {
    this.connectRun++;
    this.prompts.clear();
    this.walletClient = null;
    this.account = null;
    this.sdk = null;
    this.walletKind = null;
    this.plain.clear();
    storageSet('squeakeasy.wallet', '');
    this.setSession({ status: 'disconnected', address: undefined, name: undefined, error: undefined, walletWaiting: false });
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
      // Our own limit: a wallet's padded estimate for register (~12M used) went past the 2^24 cap.
      const gas = gasLimit(await this.publicClient.estimateContractGas(request as never));
      const hash = await wallet.writeContract({ ...request, gas } as never);
      const receipt = await this.publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== 'success') return { ok: false, tx: hash, error: 'The transaction reverted.' };
      return { ok: true, tx: hash, logs: receipt.logs };
    } catch (err) {
      return { ok: false, tx: '', error: chainErrorText(err) };
    }
  }

  /** Encrypt one `euint32` input for this contract (layouts, route + crew, bank amounts). */
  private async encrypt32(value: number, sdk = this.sdk, user: Address = this.me): Promise<[Hex, Hex]> {
    if (!sdk) throw new Error('Connect a wallet first.');
    const r = await sdk.encrypt({ values: [{ value: BigInt(value), type: 'euint32' }], contractAddress: this.game, userAddress: user });
    return [r.encryptedValues[0] as Hex, r.inputProof as Hex];
  }

  /** User-decrypt handles this player is allowed to read (zero handles read as 0). */
  private async decrypt(handles: readonly Hex[], sdk = this.sdk): Promise<Map<string, bigint | boolean>> {
    if (!sdk) throw new Error('Connect a wallet first.');
    const mine = sdk === this.sdk;
    const out = new Map<string, bigint | boolean>();
    const todo: Hex[] = [];
    for (const h of new Set(handles.filter((x) => !isZeroHandle(x)))) {
      const k = h.toLowerCase();
      const known = mine ? this.plain.get(k) : undefined;
      if (known !== undefined) out.set(k, known);
      else todo.push(h);
    }
    if (todo.length) {
      const vals = await sdk.decryption.decryptValues(todo.map((h) => ({ encryptedValue: h, contractAddress: this.game })));
      for (const h of todo) {
        const v = vals[h as keyof typeof vals] as bigint | boolean;
        out.set(h.toLowerCase(), v);
        if (mine) this.plain.set(h.toLowerCase(), v);
      }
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

  /** Game minutes from now until a chain timestamp (null when it is 0: nothing pending). */
  private minutesUntil(ts: number, nowTs: number): number | null {
    return ts <= 0 ? null : Math.max(0, Math.ceil((ts - nowTs) / this.spm));
  }

  private async now(): Promise<{ ts: number; minutes: number }> {
    const b = await this.publicClient.getBlock({ blockTag: 'latest' });
    const ts = Number(b.timestamp);
    return { ts, minutes: this.minutesAt(ts) };
  }

  async readPlayer(who: Address) {
    return this.publicClient.readContract({ address: this.game, abi, functionName: 'getPlayer', args: [who] });
  }

  /** A raid's record; pass the block of the tx that wrote it so a lagging node can't answer with the state before it. */
  async readRaid(id: bigint, atBlock?: bigint) {
    if (atBlock === undefined) return this.publicClient.readContract({ address: this.game, abi, functionName: 'getRaid', args: [id] });
    return retryHeadLag(() => this.publicClient.readContract({ address: this.game, abi, functionName: 'getRaid', args: [id], blockNumber: atBlock }));
  }

  private async sniffRoom(target: Address): Promise<number> {
    return Number(await this.publicClient.readContract({ address: this.game, abi, functionName: 'sniffRoom', args: [this.me, target] }));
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
    for (const [fromBlock, toBlock] of logWindows(from, latest)) {
      const fresh = await retryHeadLag(() => this.publicClient.getLogs({ address: this.game, fromBlock, toBlock }));
      for (const l of fresh) {
        const id = `${l.transactionHash}:${l.logIndex}`;
        if (this.seen.has(id)) continue;
        this.seen.add(id);
        this.logs.push(l);
      }
      this.logsTo = toBlock;
    }
    return this.logs;
  }

  /** Every event so far, in chain order. */
  private async events() {
    return parseEventLogs({ abi, logs: await this.syncLogs() });
  }

  private async blockTs(block: bigint | null): Promise<number> {
    if (block === null) return 0;
    let ts = this.blockTimes.get(block);
    if (ts === undefined) {
      ts = Number((await retryHeadLag(() => this.publicClient.getBlock({ blockNumber: block }))).timestamp);
      this.blockTimes.set(block, ts);
    }
    return ts;
  }

  private async blockMinutes(block: bigint | null): Promise<number> {
    return block === null ? 0 : this.minutesAt(await this.blockTs(block));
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
    // A build past its finish time counts as done (the contract levels up lazily on the next action).
    const { levels, finished: finishedKey } = settledLevels(p, now.ts);
    const deckSize = settledDeckSize(p.deckSize, levels, p.deck.length);
    const deckHandles = p.deck.slice(0, deckSize) as Hex[];
    const dec = await this.decrypt([p.store as Hex, p.vault as Hex, ...deckHandles]);
    const building = Number(p.builderState) === 2;
    const finished = finishedKey !== null;
    const buildKey = UPGRADE_KEYS[Number(p.builderKey)] ?? null;
    if (Number(p.builderState) === 1) void this.confirmPendingUpgrade();

    const cap = STORE_CAP[levels.cap] ?? STORE_CAP[0];
    const rawStore = FhevmGameClient.num(dec, p.store as Hex);
    this.lastStore = Math.min(cap, rawStore + Number(p.pendingProduction));
    this.lastCap = cap;
    // The owner reads back the layout that defends (rules v2 `effectiveLayout`) and its public manifest.
    const deck: LayoutSlot[] = deckHandles.map((h, i) => ({
      layout: unpackLayout(FhevmGameClient.num(dec, h)),
      manifest: unpackManifest(Number(p.manifests[i] ?? 0)),
      saved: !!p.saved[i],
    }));

    const done: Record<ChecklistKey, boolean> = Object.fromEntries(CHECKLIST.map((c) => [c.key, false])) as Record<ChecklistKey, boolean>;
    for (const e of evs) {
      const a = e.args as Record<string, unknown>;
      if (e.eventName === 'Rigged' && sameAddr(a.player as string, me)) done.rig = true;
      if (e.eventName === 'Banked' && sameAddr(a.player as string, me) && a.toVault) done.vault = true;
      if (e.eventName === 'Raided' && sameAddr(a.raider as string, me)) done.raid = true;
      if (e.eventName === 'Raided' && sameAddr(a.defender as string, me)) done.raided = true;
      if (e.eventName === 'UpgradeFinished' && sameAddr(a.player as string, me)) done.upgrade = true;
    }
    if (finished) done.upgrade = true;

    const revenge = await this.revengeEntries(evs, now.ts);
    const report = await this.latestReport(evs, revenge);
    const sniffsOnYou = await this.sniffsOnMe(evs, now.minutes);
    const seen = storageGet(`squeakeasy.reportSeen.${me}`);
    const whiskersMax = whiskerCap(levels.nose);
    const whiskers = Math.min(Number(p.whiskers), whiskersMax);
    return {
      name: p.name,
      now: now.minutes,
      store: this.lastStore,
      vault: FhevmGameClient.num(dec, p.vault as Hex),
      storeCap: cap,
      productionPerHour: PRODUCTION_PER_HOUR[levels.prod] ?? PRODUCTION_PER_HOUR[0],
      energy: Number(p.energy),
      energyMax: ENERGY_MAX,
      energyNextIn: Number(p.energy) >= ENERGY_MAX ? null : this.minutesUntil(Number(p.energyNextAt), now.ts),
      whiskers,
      whiskersMax,
      whiskersNextIn: whiskers >= whiskersMax ? null : this.minutesUntil(Number(p.whiskersNextAt), now.ts),
      revenge,
      sniffsOnYou,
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

  /**
   * Rivals' recent sniffs on this player's burrow, newest first, from the contract's `Sniffed` events: what
   * was asked (public calldata), by whom and when. The answers are sealed to the askers, so none are read.
   */
  private async sniffsOnMe(evs: readonly GameEvent[], nowMinutes: number): Promise<SniffOnYou[]> {
    const me = this.me;
    const out: SniffOnYou[] = [];
    for (const e of [...evs].reverse()) {
      if (out.length >= SNIFFED_KEEP) break;
      if (e.eventName !== 'Sniffed') continue;
      const a = e.args as { asker: Address; target: Address; slot: number | bigint; question: number | bigint };
      if (!sameAddr(a.target, me) || sameAddr(a.asker, me)) continue;
      const at = await this.blockMinutes(e.blockNumber);
      if (nowMinutes - at >= SNIFFED_KEEP_MIN) break;
      let question: SniffQuestion;
      try {
        question = unpackSniff(Number(a.question));
      } catch {
        continue; // the contract only accepts valid questions
      }
      out.push({ byId: a.asker, byName: await this.nameOf(a.asker), question, at, slot: Number(a.slot) });
    }
    return out;
  }

  /**
   * Revenge tokens this player holds, newest first: one per rival raid on them that was not itself a revenge
   * raid (the contract issues no token for those). Used when a `RevengeTaken` names it. Read from events
   * alone: a raid's `at` is its block's timestamp. Only the newest token per rival is listed: a newer raid by
   * the same rival replaces the older one (rules v2 `newestRevenge`; `all` lists the replaced ones too).
   */
  private async revengeEntries(evs: readonly GameEvent[], nowTs: number, keep: string | null = null, all = false): Promise<RevengeEntry[]> {
    const me = this.me;
    const usedBy = new Map<string, GameEvent>();
    const revengeRaids = this.revengeRaidIds(evs);
    for (const e of evs) {
      if (e.eventName !== 'RevengeTaken') continue;
      const a = e.args as { tokenRaidId: bigint; raidId: bigint };
      usedBy.set(String(a.tokenRaidId), e);
    }
    const live = new Set(newestRevenge(this.tokensInRaidOrder(evs, revengeRaids)).map((t) => t.raidId));
    const out: RevengeEntry[] = [];
    for (const e of [...evs].reverse()) {
      if (e.eventName !== 'Raided') continue;
      const a = e.args as { raidId: bigint; raider: Address; defender: Address; camp: boolean };
      const id = String(a.raidId);
      if (a.camp || !sameAddr(a.defender, me) || revengeRaids.has(id)) continue;
      // A newer raid by this rival replaced this token.
      if (!all && !live.has(id)) continue;
      const atTs = await this.blockTs(e.blockNumber);
      const used = usedBy.get(id);
      const clock = revengeClock(atTs, nowTs, this.spm, !!used);
      const issuedAt = this.minutesAt(atTs);
      const usedAt = used ? await this.blockMinutes(used.blockNumber) : null;
      const expiresAt = issuedAt + REVENGE_TTL_MIN;
      // Drop tokens a day after they stopped working (the newest report's token always stays).
      const stopped = usedAt ?? expiresAt;
      if (clock.status !== 'ready' && this.minutesAt(nowTs) >= stopped + REVENGE_KEEP_MIN && id !== keep) continue;
      out.push({
        raidId: id,
        rivalId: a.raider,
        rivalName: await this.nameOf(a.raider),
        issuedAt,
        expiresAt,
        usedAt,
        status: clock.status,
        minutesLeft: clock.minutesLeft,
      });
      if (out.length >= REVENGE_KEEP) break;
    }
    return out;
  }

  /** Ids of raids that were themselves revenge raids (they earn no token). */
  private revengeRaidIds(evs: readonly GameEvent[]): Set<string> {
    const ids = new Set<string>();
    for (const e of evs) if (e.eventName === 'RevengeTaken') ids.add(String((e.args as { raidId: bigint }).raidId));
    return ids;
  }

  /**
   * Every revenge token this player was issued, as rules v2 tokens, oldest first: one per rival raid on them that
   * was not a revenge raid. Only their order matters here (for `newestRevenge` / `revengeSuperseded`), so
   * `issuedAt` is the raid id, which the contract hands out in order and compares in its own `RevengeSuperseded`
   * check; that also spares a block lookup per raid. Never show these `issuedAt`s as times.
   */
  private tokensInRaidOrder(evs: readonly GameEvent[], revengeRaids = this.revengeRaidIds(evs)): RevengeToken<string>[] {
    const me = this.me.toLowerCase();
    const out: RevengeToken<string>[] = [];
    for (const e of evs) {
      if (e.eventName !== 'Raided') continue;
      const a = e.args as { raidId: bigint; raider: Address; defender: Address; camp: boolean };
      const id = String(a.raidId);
      if (a.camp || !sameAddr(a.defender, me) || revengeRaids.has(id)) continue;
      out.push({ raidId: id, holder: me, rival: a.raider.toLowerCase(), issuedAt: Number(a.raidId), usedAt: null });
    }
    return out;
  }

  /** The newest raid against this player, decrypted as the defender. */
  private async latestReport(evs: readonly GameEvent[], tokens: readonly RevengeEntry[]): Promise<{ id: bigint; report: DefenseReport } | null> {
    const me = this.me;
    const last = evs.filter((e) => e.eventName === 'Raided' && sameAddr((e.args as { defender: string }).defender, me)).at(-1);
    if (!last) return null;
    const a = last.args as { raidId: bigint; raider: Address; slot: number; autoFilled: boolean };
    const r = await this.readRaid(a.raidId);
    const { outcome, route, crew } = await this.decryptRaid(r);
    const layout = unpackLayout(FhevmGameClient.num(await this.decrypt([r.layout as Hex]), r.layout as Hex));
    let revenge: RevengeEntry | null = tokens.find((t) => t.raidId === String(a.raidId)) ?? null;
    if (!revenge && !r.revenge) {
      // Older than the listed tokens: work it out on its own.
      const now = await this.now();
      revenge = (await this.revengeEntries(evs, now.ts, String(a.raidId))).find((t) => t.raidId === String(a.raidId)) ?? null;
    }
    return {
      id: a.raidId,
      report: {
        attacker: await this.nameOf(a.raider),
        route,
        crew,
        layout,
        manifest: unpackManifest(Number(r.manifest)),
        slot: Number(a.slot),
        autoFilled: a.autoFilled,
        outcome: { ...outcome, trophyDelta: -outcome.trophyDelta },
        at: await this.blockMinutes(last.blockNumber),
        trophyDelta: r.settled ? Number(r.defenderTrophyDelta) : defenderTrophyDelta(outcome.stars),
        revenge,
      },
    };
  }

  /** Decrypt a raid's replay data (this player must be its raider or defender). */
  private async decryptRaid(r: RaidView): Promise<DecryptedRaid> {
    const handles = [...r.hpAfter, r.forkEvent, r.storeSlice, r.storeLoot, r.vaultLoot, r.vaulted, r.route] as Hex[];
    const dec = await this.decrypt(handles);
    const stars = r.settled ? (Number(r.clearStars) as Stars) : await this.publicStars(r.stars as Hex);
    const kind = r.camp ? 'camp' : 'rival';
    const { route, crew } = unpackRoute(FhevmGameClient.num(dec, r.route as Hex) & 0xfffff);
    return {
      route,
      crew,
      outcome: {
        hpStart: CREW_HP,
        hpAfter: [...r.hpAfter].map((h) => FhevmGameClient.num(dec, h as Hex)),
        forkEvents: unpackForkEvents(FhevmGameClient.num(dec, r.forkEvent as Hex) & 0xfff),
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
      addrs
        .filter((a) => !sameAddr(a, me))
        .map(async (a) => {
          const [p, room] = await Promise.all([this.readPlayer(a), this.sniffRoom(a)]);
          return { a, p, room };
        }),
    );
    const [day, camps] = await this.publicClient.readContract({ address: this.game, abi, functionName: 'getCamps', args: [me] });
    const out: TargetSummary[] = rivals.map(({ a, p, room }) => ({
      id: a,
      name: p.name,
      kind: 'rival',
      trophies: Number(p.trophies),
      // The manifest of the slot that defends their next raid.
      manifest: unpackManifest(Number(p.manifests[Number(p.next)] ?? 0)),
      deckSize: Number(p.deckSize),
      shieldUntil: this.minutesAt(Number(p.shieldUntil)),
      cleared: false,
      sniffsLeft: room,
      sealedHandle: shortHandle(p.store),
    }));
    camps.forEach((c, i) => {
      out.push({
        // Not drawn yet today: raiding it draws today's camps first (one extra transaction).
        id: `camp:${day}:${i}`,
        name: CAMP_NAMES[i]!,
        kind: 'camp',
        trophies: 0,
        manifest: c.exists ? unpackManifest(Number(c.manifest)) : { ...CAMP_MANIFESTS[i]! },
        deckSize: 1,
        shieldUntil: 0,
        cleared: c.clearedByCaller,
        // The contract sniffs player burrows only.
        sniffsLeft: 0,
        sniffable: false,
        sealedHandle: c.exists ? shortHandle(c.store) : '0x····…··',
      });
    });
    return out;
  }

  async getLog(): Promise<ChainLogEntry[]> {
    const me = this.me;
    const evs = await this.events();
    const out: ChainLogEntry[] = [];
    // RaidSettled and RevengeTaken carry no address: they're mine when the raid they name is.
    const myRaids = new Set(
      evs
        .filter((e) => e.eventName === 'Raided')
        .filter((e) => {
          const a = e.args as { raider: string; defender: string };
          return sameAddr(a.raider, me) || sameAddr(a.defender, me);
        })
        .map((e) => String((e.args as { raidId: bigint }).raidId)),
    );
    const tokenOf = new Map<string, string>();
    for (const e of evs) {
      if (e.eventName === 'RevengeTaken') tokenOf.set(String(e.args.raidId), String(e.args.tokenRaidId));
    }
    for (const e of evs) {
      const a = e.args as Record<string, unknown>;
      const involves =
        sameAddr(a.player as string, me) ||
        sameAddr(a.raider as string, me) ||
        sameAddr(a.defender as string, me) ||
        sameAddr(a.asker as string, me) ||
        sameAddr(a.target as string, me) ||
        ((e.eventName === 'RaidSettled' || e.eventName === 'RevengeTaken') && myRaids.has(String(a.raidId)));
      if (!involves && e.eventName !== 'CampsRefreshed') continue;
      const at = await this.blockMinutes(e.blockNumber);
      switch (e.eventName) {
        case 'Registered':
          out.push({ at, call: `register("${String(a.name)}")`, publicData: 'new burrow · 4 auto-filled layouts', encrypted: 'pantry and vault (euint32), layouts (euint32)', whoCanDecrypt: 'you' });
          break;
        case 'Rigged': {
          const m = unpackManifest(Number(a.manifest));
          const pieces = Object.values(m).reduce((s, n) => s + n, 0);
          out.push({
            at,
            call: `rig(${Number(a.slot)}, encLayout, proof, manifest)`,
            publicData: `layout slot ${Number(a.slot) + 1} sealed · manifest ${pieces} ${pieces === 1 ? 'piece' : 'pieces'}${a.feeCharged ? ' · fee 50' : ''}`,
            encrypted: 'layout (euint32), checked against the manifest under encryption',
            whoCanDecrypt: 'you (the contract computes on it)',
          });
          break;
        }
        case 'Banked':
          out.push({ at, call: a.toVault ? 'bank(toVault, encAmount, proof)' : 'bank(toStore, encAmount, proof)', publicData: 'direction only', encrypted: 'amount (euint32), clamped with FHE.min', whoCanDecrypt: 'you' });
          break;
        case 'Raided': {
          const raider = a.raider as Address;
          const id = String(a.raidId);
          const r = await this.readRaid(a.raidId as bigint);
          const target = a.camp ? (CAMP_NAMES[Number(a.campIndex)] ?? 'a camp') : await this.nameOf(a.defender as Address);
          const by = sameAddr(raider, me) ? '' : ` by ${await this.nameOf(raider)}`;
          const token = tokenOf.get(id);
          out.push({
            at,
            call: token !== undefined ? `revenge(raid #${token} on ${target}, encRouteCrew, proof)${by}` : `${a.camp ? 'raidCamp' : 'raid'}(${target}, encRouteCrew, proof)${by}`,
            publicData: `${token !== undefined ? 'revenge · no energy · shutters ignored · ' : ''}${r.settled ? `${Number(r.clearStars)} stars` : 'stars pending public decryption'}`,
            encrypted: `route + crew ${shortHandle(r.route)} · events ${shortHandle(r.forkEvent)} · loot ${shortHandle(r.storeLoot)}`,
            whoCanDecrypt: a.camp ? 'you' : 'raider + defender',
          });
          break;
        }
        case 'RaidSettled':
          out.push({ at, call: `settle(raid #${String(a.raidId)}, stars, kmsProof)`, publicData: `${Number(a.stars)} stars · trophies ${Number(a.raiderTrophyDelta) >= 0 ? '+' : ''}${Number(a.raiderTrophyDelta)}`, encrypted: '—', whoCanDecrypt: 'public' });
          break;
        case 'UpgradeStarted':
          out.push({ at, call: `startUpgrade(${UPGRADE_KEYS[Number(a.key)] ?? Number(a.key)})`, publicData: 'paid? → public decrypt', encrypted: 'debit from pantry + vault (euint32)', whoCanDecrypt: 'you' });
          break;
        case 'UpgradeConfirmed':
          out.push({ at, call: `confirmUpgrade(paid, kmsProof)`, publicData: a.paid ? 'paid → building' : 'not enough gold', encrypted: '—', whoCanDecrypt: 'public' });
          break;
        case 'UpgradeFinished':
          out.push({ at, call: `finishUpgrade(${UPGRADE_KEYS[Number(a.key)] ?? Number(a.key)})`, publicData: `level ${Number(a.level) + 1}`, encrypted: '—', whoCanDecrypt: 'public' });
          break;
        case 'CampsRefreshed':
          out.push({ at, call: 'refreshCamps()', publicData: '3 new bandit camps', encrypted: 'layouts and gold drawn with FHE.rand', whoCanDecrypt: 'nobody' });
          break;
        case 'Sniffed': {
          const asker = a.asker as Address;
          const q = Number(a.question);
          let what = `question ${hex2(q)}`;
          try {
            const question = unpackSniff(q);
            what = `${describeSniff(question)} · ${sniffCost(question)} ${sniffCost(question) === 1 ? 'whisker' : 'whiskers'}`;
          } catch {
            // the contract only accepts valid questions; keep the raw byte if not
          }
          const mineAsked = sameAddr(asker, me);
          const target = await this.nameOf(a.target as Address);
          out.push({
            at,
            call: `sniff(${target}, ${hex2(q)})${mineAsked ? '' : ` by ${await this.nameOf(asker)}`}`,
            publicData: `${what} · the question is public`,
            encrypted: `answer ${shortHandle(a.answer as string)}`,
            whoCanDecrypt: mineAsked ? 'you (only the asker)' : `${await this.nameOf(asker)} (only the asker)`,
          });
          break;
        }
        // RevengeTaken is folded into its raid's line above.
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
    const { outcome, route } = await this.decryptRaid(r);
    return revealedCells(outcome, route).map(
      (c): IntelDot => ({ col: c.col, lane: c.lane, kind: c.kind, bad: c.col < FORKS ? c.kind !== 'clear' : !outcome.vaulted }),
    );
  }

  /**
   * This player's sniffs on the seal that defends `targetId` next: asked on the slot that is next now, with
   * no re-rig of that slot since (the contract's per-seal count works the same way). Oldest first.
   */
  async getSniffs(targetId: string): Promise<SniffRecord[]> {
    if (targetId.startsWith('camp:')) return [];
    const me = this.me;
    const [evs, p] = await Promise.all([this.events(), this.readPlayer(targetId as Address)]);
    if (!p.registered) return [];
    const slot = Number(p.next);
    let sealedAt = -1;
    evs.forEach((e, i) => {
      if (e.eventName === 'Rigged' && sameAddr(e.args.player, targetId) && Number(e.args.slot) === slot) sealedAt = i;
    });
    const asked = evs
      .map((e, i) => ({ e, i }))
      .filter(
        ({ e, i }) =>
          i > sealedAt &&
          e.eventName === 'Sniffed' &&
          sameAddr(e.args.asker, me) &&
          sameAddr(e.args.target, targetId) &&
          Number(e.args.slot) === slot,
      )
      .map(({ e }) => e as Extract<GameEvent, { eventName: 'Sniffed' }>);
    if (!asked.length) return [];
    const dec = await this.decrypt(asked.map((e) => e.args.answer as Hex));
    return Promise.all(
      asked.map(async (e) => ({
        question: unpackSniff(Number(e.args.question)),
        answer: FhevmGameClient.num(dec, e.args.answer as Hex),
        at: await this.blockMinutes(e.blockNumber),
      })),
    );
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
    const [p, now] = await Promise.all([this.readPlayer(this.me), this.now()]);
    // `rig` finishes a due build first, so a `kinds` or `budget` level that just landed already counts.
    const { levels } = settledLevels(p, now.ts);
    // Same plaintext checks as the contract, so the wallet never signs a transaction that reverts.
    const problem = manifestProblem(manifest, { kinds: levels.kinds, budget: levels.budget });
    if (problem) return { ok: false, tx: '', error: problem };
    let packed: number;
    let packedManifest: number;
    try {
      packed = packLayout(layout);
      packedManifest = packManifest(manifest);
    } catch {
      return { ok: false, tx: '', error: 'A layout needs one piece (or nothing) per fork and a vault lane.' };
    }
    // A layout that doesn't match its manifest is accepted but defends nothing (checked under encryption).
    const [handle, proof] = await this.encrypt32(packed);
    return this.send('rig', [slot, handle, proof, packedManifest]);
  }

  async bank(dir: 'toVault' | 'toStore', amount: number): Promise<TxReceipt> {
    const [handle, proof] = await this.encrypt32(Math.max(0, Math.floor(amount)));
    return this.send('bank', [dir === 'toVault', handle, proof]);
  }

  async startUpgrade(key: UpgradeKey): Promise<TxReceipt> {
    const k = UPGRADE_KEYS.indexOf(key);
    if (k < 0) return { ok: false, tx: '', error: 'Unknown upgrade.' };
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

  async sniff(targetId: string, question: SniffQuestion): Promise<SniffReceipt> {
    if (targetId.startsWith('camp:')) throw new Error(NO_CAMP_SNIFF);
    if (!isValidSniff(question)) throw new Error('That scout has nowhere to go.');
    const me = this.me;
    const target = targetId as Address;
    const [p, room, tp, now] = await Promise.all([this.readPlayer(me), this.sniffRoom(target), this.readPlayer(target), this.now()]);
    // The rules' wording for whatever the contract would refuse (it checks the same things, in this order:
    // BadSniff, Shielded, SniffLimit, OutOfWhiskers). Shutters stop every sniff (P7 open question 8); both
    // `shieldUntil` and `now` are chain seconds here, which is all the comparison needs.
    const problem = sniffProblem(question, {
      whiskers: Number(p.whiskers),
      spentOnSeal: SNIFFS_PER_SEAL - room,
      shieldUntil: Number(tp.shieldUntil),
      now: now.ts,
    });
    if (problem) throw new Error(problem);
    const r = await this.send('sniff', [target, packSniff(question)]);
    // Shutters that came down after the check above: `Shielded` on a sniff gets the sniff's line, not the raid's.
    if (!r.ok) throw new Error(r.error === REVERTS.Shielded ? SHUTTERED_SNIFF : r.error);
    const ev = parseEventLogs({ abi, logs: r.logs ?? [], eventName: 'Sniffed' })[0];
    if (!ev) throw new Error('The sniff went through but no Sniffed event was found.');
    const handle = ev.args.answer as Hex;
    // Only the asker may decrypt the answer (the ACL grants it to the contract and msg.sender).
    const dec = await this.decrypt([handle]);
    const [after, left, at] = await Promise.all([this.readPlayer(me), this.sniffRoom(target), this.blockMinutes(ev.blockNumber)]);
    const nowTs = await this.blockTs(ev.blockNumber);
    const whiskers = Number(after.whiskers);
    return {
      question: unpackSniff(Number(ev.args.question)),
      answer: FhevmGameClient.num(dec, handle),
      at,
      whiskers,
      whiskersNextIn: whiskers >= Number(after.whiskerCap) ? null : this.minutesUntil(Number(after.whiskersNextAt), nowTs),
      sniffsLeft: left,
      handle: shortHandle(handle),
      tx: r.tx,
    };
  }

  async raid(targetId: string, route: Route, crew: Crew, onProgress?: (s: RaidStage) => void): Promise<RaidResult> {
    const camp = targetId.startsWith('camp:') ? Number(targetId.split(':')[2]) : null;
    return this.runRaid(route, crew, onProgress, async (handle, proof) => {
      if (camp === null) return this.send('raid', [targetId as Address, handle, proof]);
      return this.send('raidCamp', [camp, handle, proof]);
    }, camp !== null ? async () => {
      const [, camps] = await this.publicClient.readContract({ address: this.game, abi, functionName: 'getCamps', args: [this.me] });
      if (!camps[camp]?.exists) {
        const drawn = await this.send('refreshCamps', []);
        if (!drawn.ok) throw new Error(drawn.error);
      }
    } : undefined);
  }

  async revenge(raidId: string, route: Route, crew: Crew, onProgress?: (s: RaidStage) => void): Promise<RaidResult> {
    let id: bigint;
    try {
      id = BigInt(raidId);
    } catch {
      throw new Error(REVERTS.NoRevenge!);
    }
    // Player-facing reasons first, in the contract's order (NoRevenge, RevengeUsed, RevengeSuperseded,
    // RevengeExpired); the contract refuses the same. Only the newest token per rival counts (rules v2
    // `revengeSuperseded`, on the tokens in raid order).
    const evs = await this.events();
    const tokens = await this.revengeEntries(evs, (await this.now()).ts, raidId, true);
    const tok = tokens.find((t) => t.raidId === raidId);
    if (!tok) throw new Error(REVERTS.NoRevenge!);
    if (tok.status === 'used') throw new Error(REVERTS.RevengeUsed!);
    const order = this.tokensInRaidOrder(evs);
    const raw = order.find((t) => t.raidId === raidId);
    if (raw && revengeSuperseded(raw, order)) throw new Error(REVENGE_SUPERSEDED);
    if (tok.status === 'expired') throw new Error(REVERTS.RevengeExpired!);
    const result = await this.runRaid(route, crew, onProgress, (handle, proof) => this.send('revenge', [id, handle, proof]));
    return { ...result, revenge: true };
  }

  /**
   * One raid transaction (`raid`, `raidCamp` or `revenge`): encrypt route + crew (rules v2 `packRoute`), send,
   * decrypt the outcome as the raider, settle the public stars for trophies.
   */
  private async runRaid(
    route: Route,
    crew: Crew,
    onProgress: ((s: RaidStage) => void) | undefined,
    submit: (handle: Hex, proof: Hex) => Promise<TxReceipt & { logs?: Log[] }>,
    before?: () => Promise<void>,
  ): Promise<RaidResult> {
    const me = this.me;
    const packed = packRoute(route, crew); // validates both
    const [p, now] = await Promise.all([this.readPlayer(me), this.now()]);
    // The contract would quietly fight a locked element as plain (the crew is secret); say so instead.
    // A `crew` build that is due counts: the raid finishes it before reading the crew level.
    if (!crewAllowed(crew, settledLevels(p, now.ts).levels.crew)) throw new Error('That crew element is still locked.');
    const storeBefore = this.lastStore;
    const capBefore = this.lastCap;

    onProgress?.('encrypting');
    await before?.();
    const [handle, proof] = await this.encrypt32(packed);

    onProgress?.('submitted');
    const sent = submit(handle, proof);
    onProgress?.('computing');
    const r = await sent;
    if (!r.ok) throw new Error(r.error);
    const raidLog = parseEventLogs({ abi, logs: r.logs ?? [], eventName: 'Raided' })[0];
    if (!raidLog) throw new Error('The raid went through but no Raided event was found.');
    const raidId = raidLog.args.raidId;

    onProgress?.('decrypting');
    const raw = await this.readRaid(raidId, raidLog.blockNumber);
    const { outcome } = await this.decryptRaid(raw);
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
      crew: [...crew] as unknown as Crew,
      outcome,
      handles: {
        route: shortHandle(raw.route),
        loot: shortHandle(raw.storeLoot),
        hpAfter: shortHandle(raw.hpAfter[5]),
        forkEvents: shortHandle(raw.forkEvent),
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

  /** A local dev rival raids you with a random route and crew (null if your shutters are down). */
  async simulateIncomingRaid(): Promise<DefenseReport | null> {
    if (!this.cfg.local) throw new Error('Incoming raids come from real players on a live chain.');
    const me = this.me;
    const p = await this.readPlayer(me);
    const { ts } = await this.now();
    if (Number(p.shieldUntil) > ts) return null;
    const rival = await this.rival(1 + (Math.floor(ts / 3600) % (DEV_ACCOUNTS.length - 1)));
    const rp = await this.readPlayer(rival.account.address);
    const elements = unlockedElements(Number(rp.levels[UPGRADE_KEYS.indexOf('crew')] ?? 0));
    const route = Array.from({ length: COLUMNS }, () => Math.floor(Math.random() * 4) as Lane);
    const crew = [0, 1, 2].map(() => elements[Math.floor(Math.random() * elements.length)]!) as unknown as Crew;
    const [handle, proof] = await this.encrypt32(packRoute(route, crew), rival.sdk, rival.account.address);
    const r = await this.send('raid', [me, handle, proof], rival.wallet);
    if (!r.ok) throw new Error(r.error);
    const raidLog = parseEventLogs({ abi, logs: r.logs ?? [], eventName: 'Raided' })[0];
    if (raidLog) {
      const raw = await this.readRaid(raidLog.args.raidId);
      const pub = await rival.sdk.decryption.decryptPublicValues([raw.stars as Hex]);
      await this.send('settle', [raidLog.args.raidId, pub.abiEncodedClearValues, pub.decryptionProof], rival.wallet);
    }
    const evs = await this.events();
    const rep = await this.latestReport(evs, await this.revengeEntries(evs, (await this.now()).ts));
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
