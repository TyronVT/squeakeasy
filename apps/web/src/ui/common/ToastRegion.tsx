'use client';
import { useEffect, useState, type CSSProperties, type ReactElement } from 'react';
import { useGame, type Toast } from '@/store/useGame';
import { CheckIcon } from './glyphs';
import { EmoteExclaimIcon, EmoteDotsIcon } from '@/ui/icons';
import styles from './common.module.css';

const SHOW_MS = 2600;
/** How long a wallet prompt stays unanswered before the note shows (a popup usually opens well before). */
export const WALLET_NOTE_DELAY_MS = 2500;
export const WALLET_NOTE = 'Your wallet is waiting on you. No window? Click its icon in the browser toolbar.';

/** True once the wallet has had a prompt open for a moment (chain mode only). */
function useWalletWaiting(): boolean {
  const waiting = useGame((s) => !!s.chain?.walletWaiting);
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!waiting) {
      setLate(false);
      return;
    }
    const t = window.setTimeout(() => setLate(true), WALLET_NOTE_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [waiting]);
  return waiting && late;
}

/**
 * Toasts from `useGame.toast`, in a polite live region; each one hides after ~2.6 s.
 * Game toasts (docs/ui-revision.md "Shapes and materials"): a tear-off receipt that prints in under
 * the top bar, with a round icon medallion and a dashed perforation burning down for the time it stays.
 * While a wallet prompt sits unanswered, a receipt without a fuse stays up to say where to look
 * (some wallets queue a request behind their toolbar icon instead of opening a window).
 */
export function ToastRegion(): ReactElement {
  const toast = useGame((s) => s.toast);
  const [shown, setShown] = useState<Toast | null>(null);
  const walletWaiting = useWalletWaiting();

  useEffect(() => {
    if (!toast) return;
    setShown(toast);
    const t = window.setTimeout(() => setShown((cur) => (cur?.id === toast.id ? null : cur)), SHOW_MS);
    return () => window.clearTimeout(t);
  }, [toast]);

  return (
    <div className={styles.toastRegion} role="status" aria-live="polite" aria-atomic="true">
      {shown ? (
        <div key={shown.id} className={styles.toast} data-tone={shown.tone} data-testid="toast" style={{ '--toast-ms': `${SHOW_MS}ms` } as CSSProperties}>
          <span className={styles.toastIcon}>
            {shown.tone === 'good' ? <CheckIcon size={20} /> : shown.tone === 'bad' ? <EmoteExclaimIcon size={24} /> : <EmoteDotsIcon size={24} />}
          </span>
          <span className={styles.toastText}>{shown.text}</span>
          <span className={styles.toastFuse} aria-hidden />
        </div>
      ) : walletWaiting ? (
        <div className={styles.toast} data-tone="info" data-testid="wallet-waiting">
          <span className={styles.toastIcon}>
            <EmoteDotsIcon size={24} />
          </span>
          <span className={styles.toastText}>{WALLET_NOTE}</span>
        </div>
      ) : null}
    </div>
  );
}
