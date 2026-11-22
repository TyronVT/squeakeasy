'use client';
// SPEC §2/§3: game state only (never per-frame scene state). Wraps the GameClient; every action
// refreshes the snapshot the UI renders. Client components only.
import { useEffect } from 'react';
import { create } from 'zustand';
import type { Layout, Route, UpgradeKey } from '@squeakeasy/rules';
import {
  getClient,
  MockGameClient,
  type ChainLogEntry,
  type DefenseReport,
  type LoopPhase,
  type MockLatency,
  type PlayerState,
  type RaidResult,
  type RaidStage,
  type TargetSummary,
  type TxReceipt,
} from '@/client';
import { parseThemeSetting, SETTINGS_KEY, type ThemeSetting } from '@/ui/kit/themeCore';

/** SPEC §11 `lowPower`: auto (switch on when frames get slow), always full, always low. */
export type GraphicsMode = 'auto' | 'full' | 'low';
export type { ThemeSetting };

interface Settings {
  latency: MockLatency;
  reducedMotion: boolean;
  graphics: GraphicsMode;
  /** SPEC §7.5 boil (hand-drawn wobble), behind settings. */
  wobble: boolean;
  /** Light / dark / follow the device (docs/ui-revision.md "Theming"). */
  theme: ThemeSetting;
}

const DEFAULT_SETTINGS: Settings = { latency: 'fast', reducedMotion: false, graphics: 'auto', wobble: true, theme: 'auto' };

/** The stored settings JSON -> settings; anything missing or invalid falls back to its default. */
export function parseSettings(raw: string | null): Settings {
  try {
    const v = JSON.parse(raw ?? 'null') as Partial<Record<keyof Settings, unknown>> | null;
    return {
      latency: v?.latency === 'sepolia' ? 'sepolia' : 'fast',
      reducedMotion: v?.reducedMotion === true,
      graphics: v?.graphics === 'full' || v?.graphics === 'low' ? v.graphics : 'auto',
      wobble: v?.wobble !== false,
      theme: parseThemeSetting(v?.theme),
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function loadSettings(): Settings {
  try {
    return parseSettings(window.localStorage.getItem(SETTINGS_KEY));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(s: Settings): void {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // not persisted
  }
}

export interface Toast {
  id: number;
  text: string;
  tone: 'info' | 'good' | 'bad';
}

export interface GameStore {
  /** The first snapshot has loaded (client only). */
  ready: boolean;
  state: PlayerState | null;
  targets: TargetSummary[];
  log: ChainLogEntry[];
  /** "Chain observer view" (SPEC §6 HUD): every encrypted number shows as its handle. */
  observer: boolean;
  /** In-app reduced motion (on top of the OS setting). Persisted. */
  reducedMotionSetting: boolean;
  /** OS `prefers-reduced-motion: reduce`. */
  reducedMotionOS: boolean;
  latency: MockLatency;
  graphics: GraphicsMode;
  /** The frame monitor saw slow frames (avg > 22 ms over 2 s) this session. */
  lowPowerDetected: boolean;
  wobble: boolean;
  /** Theme setting (persisted); what is painted is `<html data-theme>`, see useResolvedTheme. */
  theme: ThemeSetting;
  toast: Toast | null;
  /** A transaction is in flight (buttons disable). */
  busy: boolean;
  /**
   * The HUD's gold and trophies as they were before a raid, held until its replay ends, so the
   * HUD doesn't give away the ending (the chain settles before the replay plays).
   */
  hudHold: Pick<PlayerState, 'store' | 'vault' | 'trophies' | 'league' | 'handles'> | null;

  init(): Promise<void>;
  refresh(): Promise<void>;
  say(text: string, tone?: Toast['tone']): void;
  setObserver(on: boolean): void;
  setReducedMotion(on: boolean): void;
  setLatency(l: MockLatency): void;
  setGraphics(g: GraphicsMode): void;
  setWobble(on: boolean): void;
  setTheme(theme: ThemeSetting): void;
  /** Called by the scene's frame monitor. */
  reportLowPower(): void;

  advance(minutes: number): Promise<void>;
  sleep(): Promise<DefenseReport | null>;
  simulateIncomingRaid(): Promise<DefenseReport | null>;
  seal(slot: number, layout: Layout): Promise<TxReceipt>;
  bank(dir: 'toVault' | 'toStore', amount: number): Promise<TxReceipt>;
  upgrade(key: UpgradeKey): Promise<TxReceipt>;
  /**
   * Runs the raid; the caller shows the stage stepper from `onProgress`. Throws with a
   * player-facing message. Holds the HUD's gold and trophies until `releaseHud()`.
   */
  raid(targetId: string, route: Route, onProgress?: (s: RaidStage) => void): Promise<RaidResult>;
  /** Show the settled numbers in the HUD (the replay ended, or the player left it). */
  releaseHud(): void;
  setPhase(phase: LoopPhase): Promise<void>;
  markReportSeen(): Promise<void>;
  reset(): Promise<void>;
}

let toastSeq = 0;
let initPromise: Promise<void> | null = null;

export const useGame = create<GameStore>((set, get) => {
  const persist = () => {
    const g = get();
    saveSettings({ latency: g.latency, reducedMotion: g.reducedMotionSetting, graphics: g.graphics, wobble: g.wobble, theme: g.theme });
  };
  const run = async <T>(fn: () => Promise<T>): Promise<T> => {
    set({ busy: true });
    try {
      return await fn();
    } finally {
      await get().refresh();
      set({ busy: false });
    }
  };
  const tx = async (fn: () => Promise<TxReceipt>, okText: string): Promise<TxReceipt> => {
    const r = await run(fn);
    get().say(r.ok ? okText : (r.error ?? 'That did not work'), r.ok ? 'good' : 'bad');
    return r;
  };

  return {
    ready: false,
    state: null,
    targets: [],
    log: [],
    observer: false,
    reducedMotionSetting: false,
    reducedMotionOS: false,
    latency: 'fast',
    graphics: 'auto',
    lowPowerDetected: false,
    wobble: true,
    theme: 'auto',
    toast: null,
    busy: false,
    hudHold: null,

    init() {
      initPromise ??= (async () => {
        const settings = loadSettings();
        const os = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
        set({
          latency: settings.latency,
          reducedMotionSetting: settings.reducedMotion,
          reducedMotionOS: os,
          graphics: settings.graphics,
          wobble: settings.wobble,
          theme: settings.theme,
        });
        const c = getClient();
        if (c instanceof MockGameClient) c.latency = settings.latency;
        await get().refresh();
        set({ ready: true });
      })();
      return initPromise;
    },

    async refresh() {
      const c = getClient();
      const [state, targets, log] = await Promise.all([c.getState(), c.listTargets(), c.getLog()]);
      set({ state, targets, log });
    },

    say(text, tone = 'info') {
      set({ toast: { id: ++toastSeq, text, tone } });
    },

    setObserver(on) {
      set({ observer: on });
    },

    setReducedMotion(on) {
      set({ reducedMotionSetting: on });
      persist();
    },

    setLatency(l) {
      set({ latency: l });
      const c = getClient();
      if (c instanceof MockGameClient) c.latency = l;
      persist();
    },

    setGraphics(g) {
      set({ graphics: g });
      persist();
    },

    setWobble(on) {
      set({ wobble: on });
      persist();
    },

    setTheme(theme) {
      set({ theme });
      persist();
    },

    reportLowPower() {
      if (get().lowPowerDetected) return;
      set({ lowPowerDetected: true });
      if (get().graphics === 'auto') get().say('Things looked slow, so we switched to low power graphics.');
    },

    advance(minutes) {
      return run(async () => {
        const before = get().state?.builder ?? null;
        await getClient().advanceTime?.(minutes);
        const after = (await getClient().getState()).builder;
        if (before && !after) get().say('Upgrade finished', 'good');
      });
    },

    sleep() {
      return run(async () => {
        const r = (await getClient().sleep?.()) ?? null;
        get().say(r ? `${r.attacker} raided your burrow while you slept` : 'Your shutters held while you slept', r ? 'bad' : 'good');
        return r;
      });
    },

    simulateIncomingRaid() {
      return run(async () => {
        const r = (await getClient().simulateIncomingRaid?.()) ?? null;
        get().say(r ? `${r.attacker} just raided your burrow` : 'Your shutters blocked the raid', r ? 'bad' : 'good');
        return r;
      });
    },

    seal: (slot, layout) => tx(() => getClient().sealLayout(slot, layout), `Layout ${slot + 1} encrypted and sealed`),
    bank: (dir, amount) => tx(() => getClient().bank(dir, amount), dir === 'toVault' ? 'Gold moved into your vault' : 'Gold moved to your pantry'),
    upgrade: (key) => tx(() => getClient().startUpgrade(key), 'Upgrade started'),

    async raid(targetId, route, onProgress) {
      const s = get().state;
      if (s) set({ hudHold: { store: s.store, vault: s.vault, trophies: s.trophies, league: s.league, handles: s.handles } });
      try {
        return await run(() => getClient().raid(targetId, route, onProgress));
      } catch (err) {
        set({ hudHold: null });
        throw err;
      }
    },

    releaseHud() {
      if (get().hudHold) set({ hudHold: null });
    },

    async setPhase(phase) {
      if (get().state?.phase === phase) return;
      await getClient().setPhase(phase);
      await get().refresh();
    },

    async markReportSeen() {
      if (!get().state?.reportUnseen) return;
      await getClient().markReportSeen();
      await get().refresh();
    },

    reset() {
      return run(async () => {
        await getClient().reset?.();
        get().say('Fresh burrow. Everything was reset.');
      });
    },
  };
});

/** Low power graphics (SPEC §11): forced on, or auto and slow frames were seen. */
export const selectLowPower = (s: GameStore) => s.graphics === 'low' || (s.graphics === 'auto' && s.lowPowerDetected);

/** Boil runs only when wanted, not in reduced motion and not in low power (SPEC §7.5). */
export const selectBoil = (s: GameStore) => s.wobble && !selectReducedMotion(s) && !selectLowPower(s);

/** The theme setting ('auto' | 'light' | 'dark'). Painted theme: `useResolvedTheme()` from '@/ui/kit'. */
export const selectTheme = (s: GameStore) => s.theme;

/** Reduced motion = the OS setting or the in-app toggle (SPEC §9.6). */
export const selectReducedMotion = (s: GameStore) => s.reducedMotionOS || s.reducedMotionSetting;

/**
 * Load the game once (idempotent) and report when the first snapshot is in. Every page and the
 * HUD call this; the server render and the first client render both see `false`.
 */
export function useGameReady(): boolean {
  const ready = useGame((s) => s.ready);
  useEffect(() => {
    void useGame.getState().init();
  }, []);
  return ready;
}
