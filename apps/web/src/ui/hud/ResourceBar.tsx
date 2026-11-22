'use client';
// SPEC §6 HUD readouts: pantry, vault, energy, trophies + league. One instance per page (the test ids
// `hud`, `hud-pantry`, `hud-vault`, `hud-energy`, `hud-trophies` live here). On phones it becomes the
// compact strip under the top bar (subtitles go to screen readers only).
import type { ReactElement } from 'react';
import { durationLabel } from '@/client';
import { useGame } from '@/store/useGame';
import { BoltIcon, CoinIcon, TrophyIcon } from '@/ui/icons';
import { Handle, VaultIcon, goldNum } from '@/ui/common';
import { useRegisterChrome } from '@/ui/kit/chrome';
import { ResourcePill } from '@/ui/kit/ResourcePill';
import { useHudState } from './useHudState';
import styles from './hud.module.css';

export interface ResourceBarProps {
  className?: string;
}

export function ResourceBar({ className }: ResourceBarProps): ReactElement {
  useRegisterChrome();
  const s = useHudState();
  const observer = useGame((g) => g.observer);
  const dash = '…';
  return (
    <div className={className ? `${styles.resources} ${className}` : styles.resources} role="group" aria-label="Resources" data-testid="hud">
      <ResourcePill
        className={styles.res}
        icon={<CoinIcon />}
        label="Pantry"
        tone={observer ? 'cipher' : 'gold'}
        value={s ? (observer ? <Handle value={s.handles.store} label="Pantry" /> : s.store) : dash}
        format={goldNum}
        sub={s ? `holds ${goldNum(s.storeCap)}` : undefined}
        testId="hud-pantry"
      />
      <ResourcePill
        className={styles.res}
        icon={<VaultIcon />}
        label="Vault"
        tone={observer ? 'cipher' : 'gold'}
        value={s ? (observer ? <Handle value={s.handles.vault} label="Vault" /> : s.vault) : dash}
        format={goldNum}
        sub={s ? 'behind the back door' : undefined}
        testId="hud-vault"
      />
      <ResourcePill
        className={styles.res}
        icon={<BoltIcon />}
        label="Energy"
        value={s ? `${s.energy}/${s.energyMax}` : dash}
        sub={s ? (s.energyNextIn != null ? `+1 in ${durationLabel(s.energyNextIn)}` : 'full') : undefined}
        testId="hud-energy"
      />
      <ResourcePill
        className={`${styles.res} ${styles.resTrophies}`}
        icon={<TrophyIcon />}
        label="Trophies"
        value={s ? s.trophies : dash}
        sub={s ? s.league : undefined}
        testId="hud-trophies"
      />
    </div>
  );
}
