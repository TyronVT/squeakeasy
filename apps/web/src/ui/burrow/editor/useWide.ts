'use client';
import { useSyncExternalStore } from 'react';

/** The wide HUD layout (fixed stage + right rail). Keep in sync with WIDE_MQ in Burrow.tsx and burrow.module.css. */
export const WIDE_MQ = '(min-width: 1100px) and (min-aspect-ratio: 1/1)';

function subscribe(fn: () => void): () => void {
  const mq = window.matchMedia(WIDE_MQ);
  mq.addEventListener('change', fn);
  return () => mq.removeEventListener('change', fn);
}

/** True on the wide layout: the rig kit sits in the ops rail; narrower, it rides above the stage. */
export function useWide(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(WIDE_MQ).matches,
    () => false,
  );
}
