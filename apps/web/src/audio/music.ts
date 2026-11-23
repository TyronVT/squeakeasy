'use client';
// Background music through howler (html5 streaming, so a 3-minute track never decodes up front).
// One track plays at a time and changes crossfade. The track is the top screen override (useMusic)
// or else the route's base track (MusicDirector). It follows the sfx master volume and mute, has its
// own on/off switch, waits for the first gesture like sfx, and pauses while the tab is hidden.
import { useEffect, useRef } from 'react';
import type { Howl } from 'howler';
import type { SfxName } from './names';
import { sfx, type PlayOptions } from './sfx';
import { TRACKS, trackSources, type TrackName } from './tracks';

export { trackForPath, resultTrack, type TrackName } from './tracks';

/** Music sits under the sound effects: this share of the master volume. */
const MUSIC_GAIN = 0.5;
const FADE_IN_MS = 1400;
const FADE_OUT_MS = 900;
const DUCK_MS = 350;
const STORAGE_KEY = 'squeakeasy.music';

interface Channel {
  name: TrackName;
  howl: Howl;
  id: number;
  /** html5 play() resolved. Before that, howler queues volume/fade/stop calls behind a 'play' task
   *  that never comes (the play itself was not queued), so nothing may touch the sound until then. */
  live: boolean;
}

function loadOn(): boolean {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return true;
    return (JSON.parse(raw) as { on?: unknown }).on !== false;
  } catch {
    return true;
  }
}

function saveOn(on: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ on }));
  } catch {
    // Private mode / storage full: the switch just doesn't persist.
  }
}

class Music {
  private base: TrackName | null = null;
  private overrides: { token: symbol; track: TrackName | null }[] = [];
  /** A one-shot that already finished: skipped until something else is asked for. */
  private spent: TrackName | null = null;
  private _on = true;
  private hidden = false;
  private duckLevel = 1;
  private duckTimer = 0;
  private current: Channel | null = null;
  private readonly howls = new Map<TrackName, Howl>();
  private started = false;
  private readonly listeners = new Set<() => void>();

  /** Read the on/off switch and follow sfx (unlock, mute). Idempotent; call from client effects. */
  init(): void {
    if (this.started || typeof window === 'undefined') return;
    this.started = true;
    this._on = loadOn();
    sfx.init();
    sfx.subscribe(() => this.sync());
    document.addEventListener('visibilitychange', () => {
      this.hidden = document.visibilityState === 'hidden';
      this.pauseForTab();
    });
    this.sync();
  }

  get on(): boolean {
    return this._on;
  }

  set on(v: boolean) {
    this._on = v;
    saveOn(v);
    this.sync();
    this.emit();
  }

  /** What should be playing right now (null: silence). Exposed for tests / debugging. */
  get wanted(): TrackName | null {
    if (!this._on || sfx.muted) return null;
    const top = this.overrides.at(-1);
    const t = top?.track ?? this.base;
    if (t !== null && t === this.spent) return this.base === this.spent ? null : this.base;
    return t;
  }

  get playing(): TrackName | null {
    return this.current?.name ?? null;
  }

  setBase(t: TrackName | null): void {
    if (t === this.base) return;
    this.base = t;
    this.sync();
  }

  /** Push a screen override; the returned function removes it (whatever was pushed since). */
  override(track: TrackName | null): (next?: TrackName | null) => void {
    const token = Symbol('music');
    this.overrides.push({ token, track });
    this.spent = null;
    this.sync();
    const update = (next: TrackName | null | undefined) => {
      const o = this.overrides.find((x) => x.token === token);
      if (!o) return;
      if (next === undefined) this.overrides = this.overrides.filter((x) => x.token !== token);
      else if (o.track !== next) {
        o.track = next;
        this.spent = null;
      }
      this.sync();
    };
    return update;
  }

  /** Dip the music to `level` for `ms`, then bring it back (SPEC §9.5 "music duck"). */
  duck(level: number, ms: number): void {
    window.clearTimeout(this.duckTimer);
    this.duckLevel = level;
    this.fadeTo(this.target(), DUCK_MS);
    this.duckTimer = window.setTimeout(() => {
      this.duckLevel = 1;
      this.fadeTo(this.target(), DUCK_MS * 2);
    }, ms);
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private target(): number {
    return MUSIC_GAIN * this.duckLevel;
  }

  private fadeTo(v: number, ms: number): void {
    const c = this.current;
    if (!c?.live) return;
    c.howl.fade(c.howl.volume(c.id) as number, v, ms, c.id);
  }

  private pauseForTab(): void {
    const c = this.current;
    if (!c?.live) return;
    if (this.hidden) c.howl.pause(c.id);
    else if (!c.howl.playing(c.id)) c.howl.play(c.id);
  }

  private sync(): void {
    if (typeof window === 'undefined' || !sfx.unlocked || !sfx.howler) return;
    const want = this.wanted;
    if (this.current?.name === want) return;
    this.stopCurrent();
    if (want === null) return;
    window.clearTimeout(this.duckTimer);
    this.duckLevel = 1;
    const howl = this.howl(want);
    // Group volume first: the new sound starts silent, then fades in once it is really playing.
    howl.volume(0);
    const id = howl.play();
    const ch: Channel = { name: want, howl, id, live: false };
    this.current = ch;
    howl.once(
      'play',
      () => {
        ch.live = true;
        if (this.current !== ch) {
          howl.stop(id);
          return;
        }
        howl.fade(0, this.target(), FADE_IN_MS, id);
        if (this.hidden) howl.pause(id);
      },
      id,
    );
    if (!TRACKS[want].loop) {
      howl.once(
        'end',
        () => {
          if (this.current !== ch) return;
          this.current = null;
          this.spent = want;
          this.sync();
        },
        id,
      );
    }
  }

  private stopCurrent(): void {
    const c = this.current;
    if (!c) return;
    this.current = null;
    // Not started yet: its 'play' handler sees it is no longer current and stops it.
    if (!c.live) return;
    const from = c.howl.volume(c.id) as number;
    if (from <= 0 || !c.howl.playing(c.id)) {
      c.howl.stop(c.id);
      return;
    }
    c.howl.once('fade', () => c.howl.stop(c.id), c.id);
    c.howl.fade(from, 0, FADE_OUT_MS, c.id);
  }

  private howl(name: TrackName): Howl {
    let h = this.howls.get(name);
    if (!h && sfx.howler) {
      h = new sfx.howler.Howl({ src: trackSources(name), html5: true, loop: TRACKS[name].loop, preload: true });
      this.howls.set(name, h);
    }
    return h!;
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }
}

/** The one music player (module singleton). MusicDirector in the root layout drives it. */
export const music = new Music();

/** While mounted, play `track` instead of the route's base track (null: keep the base). */
export function useMusic(track: TrackName | null): void {
  const update = useRef<((next?: TrackName | null) => void) | null>(null);
  useEffect(() => {
    music.init();
    const u = music.override(null);
    update.current = u;
    return () => {
      update.current = null;
      u();
    };
  }, []);
  // A second effect moves the same override to the latest track (keeps its place in the stack).
  useEffect(() => {
    update.current?.(track);
  }, [track]);
}

/** Replay sound sink: sfx plus a music duck under the drum roll and the vault reveal. */
export function replayAudio(name: SfxName, cue: PlayOptions): void {
  sfx.play(name, cue);
  if (name === 'drumRoll') music.duck(0.4, 4000);
}

declare global {
  interface Window {
    __squeakeasyMusic?: Music;
  }
}

if (typeof window !== 'undefined' && process.env.NODE_ENV !== 'production') window.__squeakeasyMusic = music;
