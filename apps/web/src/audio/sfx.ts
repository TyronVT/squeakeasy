'use client';
// SPEC §10: sound effects through howler. One master volume + mute, persisted across sessions.
// Nothing plays before the first user gesture: calls before that are dropped, not queued.
// howler itself loads on that first gesture, so it stays out of every page's first-load bundle.
import type { Howl } from 'howler';
import { DEFAULT_VOLUME, SFX_DIR, SFX_NAMES, type SfxName } from './names';

export { SFX_NAMES, type SfxName } from './names';

export interface PlayOptions {
  /** Playback rate (pitch), 1 = as recorded. Clamped to 0.5..4. */
  rate?: number;
  /** 0..1, multiplied with the master volume. */
  volume?: number;
}

export interface AudioSettings {
  volume: number;
  muted: boolean;
}

const STORAGE_KEY = 'squeakeasy.audio';

function load(): AudioSettings {
  const fallback = { volume: DEFAULT_VOLUME, muted: false };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const v = JSON.parse(raw) as Partial<AudioSettings>;
    return {
      volume: typeof v.volume === 'number' && v.volume >= 0 && v.volume <= 1 ? v.volume : DEFAULT_VOLUME,
      muted: v.muted === true,
    };
  } catch {
    return fallback;
  }
}

function save(s: AudioSettings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    // Private mode / storage full: settings just don't persist.
  }
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export type HowlerLib = typeof import('howler');

class Sfx {
  private howls = new Map<SfxName, Howl>();
  private settings: AudioSettings = { volume: DEFAULT_VOLUME, muted: false };
  private _unlocked = false;
  private started = false;
  private lib: HowlerLib | null = null;
  private readonly listeners = new Set<() => void>();
  /** Count of play() calls that were allowed through (tests / debugging). */
  played = 0;
  /** Last few played names (tests / debugging). */
  readonly history: SfxName[] = [];

  /** Read settings and wait for the first gesture. Idempotent; safe to call from any client effect. */
  init(): void {
    if (this.started || typeof window === 'undefined') return;
    this.started = true;
    this.settings = load();
    const unlock = () => {
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
      void import('howler')
        .then((lib) => {
          this.lib = lib;
          lib.Howler.autoUnlock = true;
          this.apply();
          this._unlocked = true;
          this.emit();
        })
        .catch((err: unknown) => console.error('Squeakeasy: sound failed to load', err));
    };
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
  }

  /** True after the first pointer or key gesture on the page. */
  get unlocked(): boolean {
    return this._unlocked;
  }

  /** The loaded howler module (null until the first gesture). The music player shares it. */
  get howler(): HowlerLib | null {
    return this.lib;
  }

  get volume(): number {
    return this.settings.volume;
  }

  set volume(v: number) {
    this.settings = { ...this.settings, volume: clamp(v, 0, 1) };
    save(this.settings);
    this.apply();
    this.emit();
  }

  get muted(): boolean {
    return this.settings.muted;
  }

  set muted(m: boolean) {
    this.settings = { ...this.settings, muted: m };
    save(this.settings);
    this.apply();
    this.emit();
  }

  /** Play one sound. Dropped before the first gesture, when muted, or on the server. */
  play(name: SfxName, opts: PlayOptions = {}): void {
    if (typeof window === 'undefined' || !this._unlocked || this.settings.muted) return;
    const howl = this.howl(name);
    if (!howl) return;
    const id = howl.play();
    if (opts.rate !== undefined) howl.rate(clamp(opts.rate, 0.5, 4), id);
    if (opts.volume !== undefined) howl.volume(clamp(opts.volume, 0, 1), id);
    this.played++;
    this.history.push(name);
    if (this.history.length > 50) this.history.shift();
  }

  /** Preload every file (call after the first gesture, or on pages that will surely play). */
  preload(): void {
    if (typeof window === 'undefined' || !this.lib) return;
    for (const n of SFX_NAMES) this.howl(n);
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private masterVolume(): number {
    return this.settings.muted ? 0 : this.settings.volume;
  }

  private apply(): void {
    if (typeof window === 'undefined' || !this.lib) return;
    this.lib.Howler.volume(this.masterVolume());
  }

  private howl(name: SfxName): Howl | null {
    if (!this.lib) return null;
    let h = this.howls.get(name);
    if (!h) {
      h = new this.lib.Howl({ src: [`${SFX_DIR}/${name}.ogg`, `${SFX_DIR}/${name}.mp3`], preload: true });
      this.howls.set(name, h);
    }
    return h;
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }
}

/** The one sound player (module singleton). Call `sfx.init()` from a client effect. */
export const sfx = new Sfx();

declare global {
  interface Window {
    __squeakeasySfx?: Sfx;
  }
}

if (typeof window !== 'undefined' && process.env.NODE_ENV !== 'production') window.__squeakeasySfx = sfx;
