'use client';
// Missions panel (Arknights "Mission" tile): the demo checklist (prototype CHECK), a progress bar,
// a "next mission" button that points at the first open step, and the loop stepper. Always on the
// home screen: e2e reads `checklist` here (m5-smoke, m5-shell).
import { useState, type CSSProperties, type ReactElement } from 'react';
import { useClientCap } from '@/ui/chain/useClientCap';
import { CHECKLIST } from '@/client/GameClient';
import { useGame, useGameReady } from '@/store/useGame';
import { CheckIcon } from '@/ui/common';
import { MoonIcon, PlayIcon } from '@/ui/icons';
import { HudButton } from '@/ui/kit';
import { LoopStepper } from './LoopMap';
import { NEXT_MISSION, nextMission } from './homeState';
import styles from './home.module.css';

export function Missions({ className, style }: { className?: string; style?: CSSProperties }): ReactElement {
  const ready = useGameReady();
  const s = useGame((g) => g.state);
  const busy = useGame((g) => g.busy);
  const [napping, setNapping] = useState(false);
  const state = ready ? s : null;
  const done = state ? CHECKLIST.filter((c) => state.checklist[c.key]).length : 0;
  const total = CHECKLIST.length;
  const open = nextMission(state?.checklist ?? null);
  const next = open ? NEXT_MISSION[open] : null;
  const canNap = useClientCap('sleep');

  let cta: ReactElement | null = null;
  if (next?.href) {
    cta = (
      <HudButton href={next.href} variant="play" size="sm" icon={<PlayIcon />} className={styles.missionCta}>
        {next.label}
      </HudButton>
    );
  } else if (next && canNap) {
    cta = (
      <HudButton
        variant="ops"
        size="sm"
        icon={<MoonIcon />}
        className={styles.missionCta}
        loading={napping}
        disabled={!state || (busy && !napping)}
        onClick={() => {
          setNapping(true);
          useGame
            .getState()
            .sleep()
            .finally(() => setNapping(false))
            .catch(() => undefined);
        }}
      >
        {next.label}
      </HudButton>
    );
  }

  return (
    <section className={className ? `${styles.missions} ${className}` : styles.missions} aria-labelledby="missions-title" style={style}>
      <span className={styles.missionsNotch} aria-hidden />
      <div className={styles.missionsHead}>
        <h2 id="missions-title" className={styles.missionsTitle}>
          Missions
        </h2>
        <span className={styles.missionsCount} aria-hidden>
          <b>{done}</b>/{total}
        </span>
        <span className={styles.missionsBar} aria-hidden>
          <span style={{ transform: `scaleX(${done / total})` }} />
        </span>
        {cta}
      </div>
      <ul className={styles.check} data-testid="checklist">
        {CHECKLIST.map((c, i) => {
          const ok = !!state?.checklist[c.key];
          return (
            <li key={c.key} data-done={ok || undefined} data-key={c.key} data-next={open === c.key || undefined} style={{ '--i': i } as CSSProperties}>
              <span className={styles.ck} aria-hidden>
                {ok ? <CheckIcon size={14} /> : i + 1}
              </span>
              <span className={styles.ckText}>
                {c.label}
                {ok ? <span className="sr-only"> (done)</span> : null}
              </span>
            </li>
          );
        })}
      </ul>
      <p className={styles.progress} aria-live="polite">
        {state ? (done === total ? 'All done. Nice burrowing!' : `${done} of ${total} done`) : ' '}
      </p>
      <LoopStepper phase={state?.phase ?? null} className={styles.stepper} />
    </section>
  );
}
