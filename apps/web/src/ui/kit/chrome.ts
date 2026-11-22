'use client';
// Who draws the HUD chrome on this page? ScreenFrame (TopBar) and Home (ResourceBar) register here;
// the layout-level Hud shows a fallback bar only on pages where nobody did (screens not yet moved
// onto the kit, /dev pages), so every page has exactly one set of HUD readouts.
import { createContext, useContext, useEffect, useSyncExternalStore } from 'react';

let owners = 0;
const listeners = new Set<() => void>();
const emit = () => {
  for (const l of listeners) l();
};

/** True inside the layout's fallback bar (its readouts must not count as page chrome). */
export const FallbackChrome = createContext(false);

/** Register the calling component as this page's HUD chrome while it is mounted. */
export function useRegisterChrome(): void {
  const fallback = useContext(FallbackChrome);
  useEffect(() => {
    if (fallback) return;
    owners++;
    emit();
    return () => {
      owners--;
      emit();
    };
  }, [fallback]);
}

/** Number of mounted chrome owners (0 on the server and during hydration). */
export function useChromeOwners(): number {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => owners,
    () => 0,
  );
}
