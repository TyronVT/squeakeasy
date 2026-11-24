'use client';
// /dev/gallery card for the /burrow seal finale: the cipher shell closing over a stand-in board.
// DOM only. "Play" bumps a module counter read through useSyncExternalStore, which remounts it.
import { useSyncExternalStore, type ReactElement } from 'react';
import type { DomGalleryEntry } from '@/dev/gallery/types';
import { SealShell } from './SealShell';
import styles from './burrow.module.css';

let plays = 1;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const get = () => plays;
function play(): void {
  plays++;
  for (const l of listeners) l();
}

function SealShellDemo(): ReactElement {
  const n = useSyncExternalStore(subscribe, get, get);
  return (
    <div className={styles.shellDemo}>
      <SealShell key={n} />
    </div>
  );
}

export const burrowSealGalleryEntries: DomGalleryEntry[] = [
  {
    id: 'burrow-seal-shell',
    section: 'Burrow seal',
    label: 'Seal shell · encryption closes over the burrow',
    width: 400,
    height: 260,
    render: () => <SealShellDemo />,
    actions: [{ label: 'Play', run: play }],
  },
];
