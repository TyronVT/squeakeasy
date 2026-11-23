'use client';
import { useEffect, useId, useState, useSyncExternalStore, type CSSProperties, type ReactElement } from 'react';
import { music } from '@/audio/music';
import { sfx } from '@/audio/sfx';
import styles from './SoundControls.module.css';

const subscribe = (fn: () => void) => sfx.subscribe(fn);
const subscribeMusic = (fn: () => void) => music.subscribe(fn);

/** Eighth-note glyph; struck through when the music is off (inline SVG, currentColor). */
function Note({ off }: { off: boolean }): ReactElement {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden focusable={false}>
      <path d="M10 17.5V5.2l9-2v11.6" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
      <ellipse cx="7.4" cy="17.6" rx="3" ry="2.4" fill="currentColor" />
      <ellipse cx="16.4" cy="15" rx="3" ry="2.4" fill="currentColor" />
      {off && <path d="M3.5 3.5l17 17" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />}
    </svg>
  );
}

/** Speaker glyph: waves when on, a cross when muted (inline SVG, currentColor). */
function Speaker({ off }: { off: boolean }): ReactElement {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden focusable={false}>
      <path d="M3.5 9.2h3.6L12 5v14l-4.9-4.2H3.5Z" fill="currentColor" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      {off ? (
        <path d="m15.5 9.5 5 5m0-5-5 5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      ) : (
        <>
          <path className={styles.wave1} d="M15.2 9.2a4 4 0 0 1 0 5.6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          <path className={styles.wave2} d="M17.9 6.6a7.6 7.6 0 0 1 0 10.8" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

/** Mute toggle + master volume (SPEC §10) as a HUD slider. Settings persist; sounds wait for the first gesture. */
export function SoundControls(): ReactElement {
  const id = useId();
  // Settings are read after mount (localStorage), so the server and first client render agree.
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    sfx.init();
    music.init();
    setMounted(true);
  }, []);
  const muted = useSyncExternalStore(subscribe, () => sfx.muted, () => false);
  const volume = useSyncExternalStore(subscribe, () => sfx.volume, () => 0.6);
  const musicOn = useSyncExternalStore(subscribeMusic, () => music.on, () => true);
  const off = mounted && muted;
  const musicOff = mounted && !musicOn;
  const pct = Math.round((mounted ? volume : 0.6) * 100);

  return (
    <div className={styles.sound} role="group" aria-label="Sound">
      <button
        type="button"
        className={styles.mute}
        aria-pressed={off}
        onClick={() => {
          sfx.muted = !sfx.muted;
          sfx.play('uiClick');
        }}
      >
        <span className={styles.muteIcon}>
          <Speaker off={off} />
        </span>
        {off ? 'Sound off' : 'Sound on'}
      </button>
      <button
        type="button"
        className={styles.mute}
        aria-pressed={musicOff}
        onClick={() => {
          music.on = !music.on;
          sfx.play('uiClick');
        }}
      >
        <span className={styles.muteIcon}>
          <Note off={musicOff} />
        </span>
        {musicOff ? 'Music off' : 'Music on'}
      </button>
      <label className={styles.volume} htmlFor={id} data-off={off || undefined} style={{ '--v': `${pct}%` } as CSSProperties}>
        <span className={styles.volLabel}>Volume</span>
        <span className={styles.slider}>
          <input
            id={id}
            type="range"
            min={0}
            max={100}
            step={5}
            value={pct}
            disabled={off}
            onChange={(e) => {
              sfx.volume = Number(e.target.value) / 100;
            }}
            onPointerUp={() => sfx.play('coin', { volume: 0.7 })}
          />
        </span>
        <span className={styles.readout} aria-hidden>
          {pct}
        </span>
      </label>
    </div>
  );
}
