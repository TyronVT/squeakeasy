'use client';
// "How it works" overlay menu (Clash treasure-panel style): the loop ring, the play rhythm and why
// your burrow is safe (SPEC §1, §4). Game terms on screen; the FHE detail sits behind [i] buttons.
// Copy lives in src/copy.ts.
import type { CSSProperties, ReactElement } from 'react';
import { HOME_INTRO, HOME_INTRO_INFO, HOW_TABS, RHYTHM, SAFE_LEDE, SAFE_POINTS, SAFE_RAID_STEPS, type HowTab } from '@/copy';
import { useGame, useGameReady } from '@/store/useGame';
import { ClockIcon } from '@/ui/common';
import { PadlockIcon, PlayIcon } from '@/ui/icons';
import { HudButton, InfoTip, MenuSheet } from '@/ui/kit';
import { LoopRing } from './LoopMap';
import styles from './how.module.css';

const ICONS: Record<HowTab, ReactElement> = {
  loop: <PlayIcon />,
  rhythm: <ClockIcon size={22} />,
  safe: <PadlockIcon size={22} />,
};

export interface HowItWorksProps {
  open: boolean;
  tab: HowTab;
  onTab(tab: HowTab): void;
  onClose(): void;
}

export function HowItWorks({ open, tab, onTab, onClose }: HowItWorksProps): ReactElement {
  const ready = useGameReady();
  const phase = useGame((g) => g.state?.phase ?? null);
  return (
    <MenuSheet
      open={open}
      onClose={onClose}
      title="How it works"
      kicker="Burrow briefing"
      tabs={HOW_TABS.map((t) => ({ id: t.id, label: t.label, icon: ICONS[t.id] }))}
      activeTab={tab}
      onTab={(id) => onTab(id as HowTab)}
      testId="how-it-works"
      footer={
        <>
          <HudButton variant="ops" href="/tutorial" testId="how-tutorial">
            Play the tutorial
          </HudButton>
          <HudButton variant="play" icon={<PlayIcon />} onClick={onClose}>
            Got it
          </HudButton>
        </>
      }
    >
      {tab === 'loop' ? (
        <div className={styles.pane}>
          <h3 className={styles.h}>The loop: hide a burrow, raid sleeping ones</h3>
          <p className={styles.lede}>
            {HOME_INTRO}
            <InfoTip label="How your burrow is sealed">{HOME_INTRO_INFO}</InfoTip>
          </p>
          <LoopRing phase={ready ? phase : null} />
        </div>
      ) : null}

      {tab === 'rhythm' ? (
        <div className={styles.pane}>
          <h3 className={styles.h}>How often you play</h3>
          <div className={styles.grid3}>
            {RHYTHM.map((r, i) => (
              <div key={r.badge} className={`card ${styles.card}`} style={{ '--i': i } as CSSProperties}>
                <span className="badge">{r.badge}</span>
                <h4 className={styles.cardTitle}>{r.title}</h4>
                <p>
                  {r.body}
                  {r.info ? <InfoTip label={`${r.badge}: under the hood`}>{r.info}</InfoTip> : null}
                </p>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {tab === 'safe' ? (
        <div className={styles.pane}>
          <h3 className={styles.h}>
            Why your burrow is safe
            <InfoTip label="What happens in a raid" steps={SAFE_RAID_STEPS} />
          </h3>
          <p className={styles.lede}>{SAFE_LEDE}</p>
          <div className={styles.fhe}>
            {SAFE_POINTS.map((w, i) => (
              <div key={w.title} className={`card ${styles.card}`} style={{ '--i': i } as CSSProperties}>
                <b className={styles.fheTitle}>{w.title}</b>
                <p className="muted">
                  {w.body}
                  <InfoTip label={w.title}>{w.info}</InfoTip>
                </p>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </MenuSheet>
  );
}
