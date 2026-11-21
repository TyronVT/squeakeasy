'use client';
// "How it works" overlay menu (Clash treasure-panel style): the loop ring, the play rhythm, the
// one-raid-one-transaction strip and why only FHE fits (SPEC §1, §4). Copy lives in src/copy.ts.
import type { CSSProperties, ReactElement } from 'react';
import { HOME_INTRO, HOW_TABS, RAID_STEPS, RHYTHM, STEP_BADGE, WHY_FHE, WHY_FHE_LEDE, type HowTab } from '@/copy';
import { useGame, useGameReady } from '@/store/useGame';
import { ClockIcon, LockGlyph } from '@/ui/common';
import { InfoIcon, PadlockIcon, PlayIcon } from '@/ui/icons';
import { HudButton, MenuSheet } from '@/ui/kit';
import { LoopRing } from './LoopMap';
import styles from './how.module.css';

const ICONS: Record<HowTab, ReactElement> = {
  loop: <PlayIcon />,
  rhythm: <ClockIcon size={22} />,
  tx: <InfoIcon />,
  fhe: <PadlockIcon size={22} />,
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
        <HudButton variant="play" icon={<PlayIcon />} onClick={onClose}>
          Got it
        </HudButton>
      }
    >
      {tab === 'loop' ? (
        <div className={styles.pane}>
          <h3 className={styles.h}>The loop: hide a burrow, raid sleeping ones</h3>
          <p className={styles.lede}>{HOME_INTRO}</p>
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
                <p>{r.body}</p>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {tab === 'tx' ? (
        <div className={styles.pane}>
          <h3 className={styles.h}>One raid is one transaction</h3>
          <ol className={styles.seq}>
            {RAID_STEPS.map((s, i) => (
              <li key={s.title} className={`card ${styles.card} ${styles.seqCard}`} style={{ '--i': i } as CSSProperties}>
                <span className={styles.seqNum} aria-hidden>
                  {i + 1}
                </span>
                <span className={`badge ${s.kind}`}>
                  {s.kind === 'enc' ? <LockGlyph /> : null}
                  {STEP_BADGE[s.kind]}
                </span>
                <b>{s.title}</b>
                <span className="muted">{s.body}</span>
              </li>
            ))}
          </ol>
        </div>
      ) : null}

      {tab === 'fhe' ? (
        <div className={styles.pane}>
          <h3 className={styles.h}>Why only FHE</h3>
          <p className={styles.lede}>{WHY_FHE_LEDE}</p>
          <div className={styles.fhe}>
            {WHY_FHE.map((w, i) => (
              <div key={w.title} className={`card ${styles.card}`} style={{ '--i': i } as CSSProperties}>
                <b className={styles.fheTitle}>{w.title}</b>
                <p className="muted">{w.body}</p>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </MenuSheet>
  );
}
