'use client';
import { useMemo, useSyncExternalStore } from 'react';
import type { PlayerState } from '@/client';
import { useGame, useGameReady } from '@/store/useGame';

/**
 * Compact HUD (More sheet): narrow phones and landscape phones (short screens). Keep in step with
 * the phone block in hud.module.css.
 */
export const PHONE_QUERY = '(max-width: 759.98px), (max-height: 499.98px)';

function subscribePhone(cb: () => void): () => void {
  const mq = window.matchMedia(PHONE_QUERY);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}

/** Phone layout? `false` on the server and during hydration (only ARIA/focus depend on it; CSS does the layout). */
export function usePhone(): boolean {
  return useSyncExternalStore(
    subscribePhone,
    () => window.matchMedia(PHONE_QUERY).matches,
    () => false,
  );
}

/**
 * The player snapshot the HUD shows (null until the game has loaded). During a raid replay the
 * HUD keeps the pre-raid gold and trophies (`hudHold`), so it doesn't give the ending away.
 */
export function useHudState(): PlayerState | null {
  const ready = useGameReady();
  const settled = useGame((g) => g.state);
  const hold = useGame((g) => g.hudHold);
  const s = useMemo(() => (settled && hold ? { ...settled, ...hold } : settled), [settled, hold]);
  return ready ? s : null;
}
