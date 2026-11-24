'use client';
// /dev/gallery cards for P6 upgrades (PIVOT §2.7): the work-order text and the UI-kit preview of the
// next level for the four option tracks (kinds, crew, budget, nose). Actions step the level, so every
// preview state can be seen. Listed in /dev/gallery through `domGalleryEntries` in `dev/gallery/registry.ts`.
import { useSyncExternalStore, type ReactElement } from 'react';
import { UPGRADES, type UpgradeKey } from '@squeakeasy/rules/v2';
import type { DomGalleryEntry } from '@/dev/gallery/types';
import { upgradeNow, upgradePreview, upgradeStep } from './effects';
import { UpgradePreview } from './UpgradePreview';
import styles from './upgrades.module.css';

const SECTION = 'Upgrades (P6)';
const TRACKS = ['kinds', 'crew', 'budget', 'nose'] as const satisfies readonly UpgradeKey[];
type Track = (typeof TRACKS)[number];

let levels: Record<Track, number> = { kinds: 0, crew: 0, budget: 0, nose: 0 };
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const get = () => levels;
function setLevel(k: Track, l: number): void {
  levels = { ...levels, [k]: l };
  for (const fn of listeners) fn();
}

function WorkOrder({ k }: { k: Track }): ReactElement {
  const l = useSyncExternalStore(subscribe, get, get)[k];
  const maxed = l >= UPGRADES[k].max;
  const step = maxed ? null : upgradeStep(k, l);
  const preview = maxed ? null : upgradePreview(k, l);
  return (
    <div className={styles.info} style={{ width: 300, maxWidth: '100%' }}>
      <p className={styles.now}>
        {UPGRADES[k].name}, level {l + 1} of {UPGRADES[k].max + 1}
      </p>
      {step ? (
        <>
          <p className={styles.effect}>{step.headline}</p>
          <p className={styles.detail}>{step.detail}</p>
          {preview ? <UpgradePreview key={`${k}-${l}`} data={preview} /> : null}
        </>
      ) : (
        <p className={styles.effect}>Maxed out</p>
      )}
      <p className={styles.now}>
        Now: <b>{upgradeNow(k, l)}</b>
      </p>
    </div>
  );
}

export const upgradesGalleryEntries: DomGalleryEntry[] = TRACKS.map((k) => ({
  id: `p6-upgrade-${k}`,
  section: SECTION,
  label: `${UPGRADES[k].name}: next level, in words and pieces`,
  width: 320,
  height: 260,
  render: () => <WorkOrder k={k} />,
  actions: [
    { label: 'Next level', run: () => setLevel(k, Math.min(UPGRADES[k].max, levels[k] + 1)) },
    { label: 'Back to level 1', run: () => setLevel(k, 0) },
  ],
}));
