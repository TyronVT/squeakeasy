'use client';
import { useEffect, useId, useState, useSyncExternalStore, type ReactElement } from 'react';
import { sfx } from '@/audio/sfx';
import styles from './SoundControls.module.css';

const subscribe = (fn: () => void) => sfx.subscribe(fn);

/** Mute toggle + master volume (SPEC §10). Settings persist; sounds wait for the first gesture. */
export function SoundControls(): ReactElement {
  const id = useId();
  // Settings are read after mount (localStorage), so the server and first client render agree.
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    sfx.init();
    setMounted(true);
  }, []);
  const muted = useSyncExternalStore(subscribe, () => sfx.muted, () => false);
  const volume = useSyncExternalStore(subscribe, () => sfx.volume, () => 0.6);
  const off = mounted && muted;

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
        {off ? 'Sound off' : 'Sound on'}
      </button>
      <label className={styles.volume} htmlFor={id}>
        <span>Volume</span>
        <input
          id={id}
          type="range"
          min={0}
          max={100}
          step={5}
          value={Math.round((mounted ? volume : 0.6) * 100)}
          disabled={off}
          onChange={(e) => {
            sfx.volume = Number(e.target.value) / 100;
          }}
          onPointerUp={() => sfx.play('coin', { volume: 0.7 })}
        />
      </label>
    </div>
  );
}
