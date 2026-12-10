'use client';
// Home loader: while the first snapshot is on its way (the HUD shows "…"), a paper card says what
// is loading, how far along it is, and offers a retry when it fails. Gone once the numbers are in.
import type { ReactElement } from 'react';
import { LOAD_STEPS, useGame, type LoadStep } from '@/store/useGame';
import { Meter } from '@/ui/common';
import { HudButton, HudPanel, LoadingMice } from '@/ui/kit';
import styles from './home.module.css';

const STEP_LABEL: Record<LoadStep, string> = {
  burrow: 'Unsealing your pantry and vault',
  rivals: 'Sniffing out rivals',
  log: 'Reading the chain log',
};

export function HomeLoading(): ReactElement | null {
  const state = useGame((g) => g.state);
  const status = useGame((g) => g.chain?.status);
  const loaded = useGame((g) => g.loaded);
  const error = useGame((g) => g.loadError);
  // Chain mode before "ready": the wallet gate covers the screen and has its own loader.
  if (state || (status && status !== 'ready')) return null;

  const done = LOAD_STEPS.filter((k) => loaded.includes(k)).length;
  return (
    <div className={styles.loading}>
      <HudPanel tone="paper" accent="glow" enter={false} kicker="Squeakeasy" title={error ? 'The tunnel caved in' : 'Digging up your burrow'} testId="home-loading">
        {error ? (
          <div className={styles.loadBody} role="alert">
            <p className={styles.loadNote}>{error}</p>
            <HudButton variant="play" size="md" onClick={() => void useGame.getState().refresh().catch(() => undefined)}>
              Try again
            </HudButton>
          </div>
        ) : (
          <div className={styles.loadBody}>
            <LoadingMice size={110} tone="ink" />
            <div className={styles.loadBar}>
              <Meter value={done / LOAD_STEPS.length} label="Loading your burrow" valueText={`${done} of ${LOAD_STEPS.length} done`} />
            </div>
            <ul className={styles.loadSteps}>
              {LOAD_STEPS.map((k) => {
                const ok = loaded.includes(k);
                return (
                  <li key={k} data-done={ok ? '' : undefined}>
                    <span className={styles.loadTick} aria-hidden>
                      {ok ? '✓' : ''}
                    </span>
                    {STEP_LABEL[k]}
                    <span className="sr-only">{ok ? ', done' : ', loading'}</span>
                  </li>
                );
              })}
            </ul>
            <p className={styles.loadNote} role="status">
              {done} of {LOAD_STEPS.length} done
            </p>
          </div>
        )}
      </HudPanel>
    </div>
  );
}
