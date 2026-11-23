// Loads FhevmGameClient (viem + @zama-fhe/sdk) on first use, so mock mode never ships them.
// Every GameClient call waits for the module; `session()` answers synchronously from config until then.
import type { Crew, Layout, Manifest, Route, SniffQuestion, UpgradeKey } from '@squeakeasy/rules/v2';
import type {
  ChainLogEntry,
  ChainSession,
  DefenseReport,
  GameClient,
  IntelDot,
  LoopPhase,
  PlayerState,
  RaidResult,
  RaidStage,
  SniffReceipt,
  SniffRecord,
  TargetSummary,
  TxReceipt,
  WalletKind,
} from '../GameClient';
import { chainConfig } from './config';
import type { FhevmGameClient } from './FhevmGameClient';

export class LazyChainClient implements GameClient {
  private impl: FhevmGameClient | null = null;
  protected readonly loading: Promise<FhevmGameClient>;
  private readonly listeners = new Set<(s: ChainSession) => void>();
  private initial: ChainSession;

  constructor() {
    const cfg = chainConfig();
    this.initial = {
      status: 'disconnected',
      chainId: cfg.chainId,
      chainName: cfg.chainName,
      hasInjected: typeof window !== 'undefined' && !!(window as { ethereum?: unknown }).ethereum,
      canUseDevWallet: cfg.local,
    };
    this.loading = import('./FhevmGameClient').then(async ({ FhevmGameClient }) => {
      const c = new FhevmGameClient();
      c.onSessionChange((s) => {
        for (const fn of this.listeners) fn(s);
      });
      this.impl = c;
      // Reconnect silently (dev wallet, or an injected wallet that already authorised this site).
      await c.resume().catch(() => undefined);
      return c;
    });
  }

  private get c(): Promise<FhevmGameClient> {
    return this.loading;
  }

  session(): ChainSession {
    return this.impl ? this.impl.session() : { ...this.initial };
  }

  onSessionChange(fn: (s: ChainSession) => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  async connect(kind: WalletKind): Promise<ChainSession> {
    return (await this.c).connect(kind);
  }
  async registerPlayer(name: string): Promise<TxReceipt> {
    return (await this.c).registerPlayer(name);
  }
  async disconnect(): Promise<void> {
    return (await this.c).disconnect();
  }
  async getState(): Promise<PlayerState> {
    return (await this.c).getState();
  }
  async sealLayout(slot: number, layout: Layout, manifest: Manifest): Promise<TxReceipt> {
    return (await this.c).sealLayout(slot, layout, manifest);
  }
  async bank(dir: 'toVault' | 'toStore', amount: number): Promise<TxReceipt> {
    return (await this.c).bank(dir, amount);
  }
  async listTargets(): Promise<TargetSummary[]> {
    return (await this.c).listTargets();
  }
  async raid(targetId: string, route: Route, crew: Crew, onProgress?: (s: RaidStage) => void): Promise<RaidResult> {
    return (await this.c).raid(targetId, route, crew, onProgress);
  }
  async startUpgrade(key: UpgradeKey): Promise<TxReceipt> {
    return (await this.c).startUpgrade(key);
  }
  async getLog(): Promise<ChainLogEntry[]> {
    return (await this.c).getLog();
  }
  async getIntel(targetId: string): Promise<IntelDot[]> {
    return (await this.c).getIntel(targetId);
  }
  async getSniffs(targetId: string): Promise<SniffRecord[]> {
    return (await this.c).getSniffs(targetId);
  }
  async sniff(targetId: string, question: SniffQuestion): Promise<SniffReceipt> {
    return (await this.c).sniff(targetId, question);
  }
  async revenge(raidId: string, route: Route, crew: Crew, onProgress?: (s: RaidStage) => void): Promise<RaidResult> {
    return (await this.c).revenge(raidId, route, crew, onProgress);
  }
  async markReportSeen(): Promise<void> {
    return (await this.c).markReportSeen();
  }
  async setPhase(phase: LoopPhase): Promise<void> {
    return (await this.c).setPhase(phase);
  }
}

/** Local chain only: time travel and rival raids for demos and e2e (the HUD shows +1h / Sleep 8h). */
export class LocalChainClient extends LazyChainClient {
  async advanceTime(minutes: number): Promise<void> {
    return (await this.loading).advanceTime(minutes);
  }
  async sleep(): Promise<DefenseReport | null> {
    return (await this.loading).sleep();
  }
  async simulateIncomingRaid(): Promise<DefenseReport | null> {
    return (await this.loading).simulateIncomingRaid();
  }
}
