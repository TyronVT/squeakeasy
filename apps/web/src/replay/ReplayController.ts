'use client';
import type { SfxName } from '@/audio/names';
import type { Beat, ReplayPlan } from './types';

export type ReplaySpeed = 1 | 2;

export interface ReplayListeners {
  /** A beat started (not fired for beats jumped over by skip/seek). */
  beat: (beat: Beat, index: number) => void;
  /** The timeline reached its end. */
  complete: () => void;
  /** Play/pause/speed changed, or a seek happened. */
  change: () => void;
}

type Listeners = { [K in keyof ReplayListeners]: Set<ReplayListeners[K]> };

export interface SoundCue {
  rate?: number;
  volume?: number;
}

export interface ControllerOptions {
  /** Where sound cues go (the page passes `sfx.play`). Cues are dropped while seeking or paused. */
  audio?: (name: SfxName, cue: SoundCue) => void;
  /** Hit-stop freeze of ambient tickers (idle loops, boil, fog drift, runtime particles). */
  onFreeze?: (frozen: boolean) => void;
}

/**
 * Playback control over one compiled master timeline (SPEC §9.2): play, pause,
 * 1x/2x via timeScale, skip (to `gate` if reached, else `outro`), restart.
 */
export class ReplayController {
  private readonly listeners: Listeners = { beat: new Set(), complete: new Set(), change: new Set() };
  private _speed: ReplaySpeed = 1;
  /** True while a seek is moving the playhead: cues and hit-stops it crosses are skipped. */
  private seeking = false;
  /** Hit-stop in progress: the timeline is held but the replay still counts as playing. */
  private holdTimer: ReturnType<typeof setTimeout> | null = null;
  private opts: ControllerOptions;
  /**
   * Set by destroy(). GSAP still renders a killed timeline when it is seeked, and the stage
   * destroys the mice the timeline targets, so every control is a no-op afterwards. A page can
   * still hold this controller for a render after a rebuild (resize) replaced it.
   */
  private destroyed = false;

  constructor(
    readonly timeline: gsap.core.Timeline,
    readonly plan: ReplayPlan,
    opts: ControllerOptions = {},
  ) {
    this.opts = opts;
    timeline.eventCallback('onComplete', () => {
      this.emit('complete');
      this.emit('change');
    });
  }

  /** Swap the audio / freeze sinks (e.g. after a mute change). */
  setOptions(opts: ControllerOptions): void {
    this.opts = { ...this.opts, ...opts };
  }

  get playing(): boolean {
    if (this.holdTimer !== null) return true;
    return !this.timeline.paused() && this.timeline.progress() < 1;
  }

  /** A hit-stop is holding the timeline right now. */
  get holding(): boolean {
    return this.holdTimer !== null;
  }

  get speed(): ReplaySpeed {
    return this._speed;
  }

  /** 0..1 over the whole replay. */
  get progress(): number {
    return this.timeline.progress();
  }

  /** Seconds into the replay at 1x. */
  get time(): number {
    return this.timeline.time();
  }

  get duration(): number {
    return this.timeline.duration();
  }

  get done(): boolean {
    return this.timeline.progress() >= 1;
  }

  play(): void {
    if (this.destroyed || this.holdTimer !== null) return;
    if (this.done) {
      this.restart();
      return;
    }
    this.timeline.play();
    this.emit('change');
  }

  pause(): void {
    if (this.destroyed) return;
    this.endHold(false);
    this.timeline.pause();
    this.emit('change');
  }

  toggle(): void {
    if (this.playing) this.pause();
    else this.play();
  }

  /**
   * Hit-stop (SPEC §9.5): hold the timeline for `seconds` (at 1x) and freeze ambient tickers,
   * then carry on. This is the "equal-length gap": the replay's beat times stay as planned and
   * the pause is added in real time. Ignored while seeking or paused.
   */
  hitStop(seconds: number): void {
    if (this.destroyed || this.seeking || seconds <= 0 || this.holdTimer !== null) return;
    if (this.timeline.paused() || this.timeline.progress() >= 1) return;
    this.timeline.pause();
    this.opts.onFreeze?.(true);
    this.holdTimer = setTimeout(() => this.endHold(true), (seconds * 1000) / this._speed);
  }

  /** A sound cue from the timeline. Dropped while seeking or paused (cues at a hit-stop still play). */
  cue(name: SfxName, cue: SoundCue = {}): void {
    if (this.destroyed || this.seeking) return;
    if (this.timeline.paused() && this.holdTimer === null) return;
    this.opts.audio?.(name, cue);
  }

  private endHold(resume: boolean): void {
    if (this.holdTimer === null) return;
    clearTimeout(this.holdTimer);
    this.holdTimer = null;
    this.opts.onFreeze?.(false);
    if (resume) this.timeline.resume();
  }

  /** Move the playhead without triggering cues or hit-stops (events still fire for state). */
  private seekQuiet(fn: () => void): void {
    this.endHold(false);
    this.seeking = true;
    try {
      fn();
    } finally {
      this.seeking = false;
    }
  }

  setSpeed(speed: ReplaySpeed): void {
    if (this.destroyed) return;
    this._speed = speed;
    this.timeline.timeScale(speed);
    this.emit('change');
  }

  /**
   * Jump ahead to the gate (if the squad reaches it) or the outro, then keep playing
   * so the final beat still plays out. From inside the gate, skip goes to the outro.
   */
  skip(): void {
    if (this.destroyed) return;
    const { labels } = this.plan;
    const t = this.timeline.time();
    const target =
      labels.gate !== undefined && t < labels.gate ? labels.gate : labels.outro !== undefined && t < labels.outro ? labels.outro : null;
    this.seekQuiet(() => {
      if (target === null) this.timeline.progress(1);
      else this.timeline.seek(target, false);
    });
    if (target !== null) this.timeline.play();
    this.emit('change');
  }

  /** Seek to `time` (s at 1x), firing state events but no cues (resize rebuilds use this). */
  seek(time: number): void {
    if (this.destroyed) return;
    this.seekQuiet(() => {
      this.timeline.seek(time, false);
    });
    this.emit('change');
  }

  restart(): void {
    if (this.destroyed) return;
    // restart() suppresses events on the way back, so no beat or cue fires in reverse.
    this.seekQuiet(() => {
      this.timeline.restart();
    });
    this.emit('change');
  }

  on<K extends keyof ReplayListeners>(type: K, fn: ReplayListeners[K]): () => void {
    (this.listeners[type] as Set<ReplayListeners[K]>).add(fn);
    return () => {
      (this.listeners[type] as Set<ReplayListeners[K]>).delete(fn);
    };
  }

  /** Called by the compiled timeline at each beat start. */
  emitBeat(index: number): void {
    if (this.destroyed) return;
    const beat = this.plan.beats[index];
    if (!beat) return;
    for (const fn of this.listeners.beat) fn(beat, index);
  }

  /** True once destroy() ran; the page should drop this controller. */
  get isDestroyed(): boolean {
    return this.destroyed;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.endHold(false);
    this.timeline.kill();
    for (const set of Object.values(this.listeners)) set.clear();
  }

  private emit(type: 'complete' | 'change'): void {
    for (const fn of this.listeners[type]) fn();
  }
}
