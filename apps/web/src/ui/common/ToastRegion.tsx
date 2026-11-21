'use client';
import { useEffect, useState, type ReactElement } from 'react';
import { useGame, type Toast } from '@/store/useGame';
import { CheckIcon } from './glyphs';
import { EmoteExclaimIcon, EmoteDotsIcon } from '@/ui/icons';
import styles from './common.module.css';

const SHOW_MS = 2600;

/** Toasts from `useGame.toast`, in a polite live region; each one hides after ~2.6 s. */
export function ToastRegion(): ReactElement {
  const toast = useGame((s) => s.toast);
  const [shown, setShown] = useState<Toast | null>(null);

  useEffect(() => {
    if (!toast) return;
    setShown(toast);
    const t = window.setTimeout(() => setShown((cur) => (cur?.id === toast.id ? null : cur)), SHOW_MS);
    return () => window.clearTimeout(t);
  }, [toast]);

  return (
    <div className={styles.toastRegion} role="status" aria-live="polite" aria-atomic="true">
      {shown ? (
        <div key={shown.id} className={styles.toast} data-tone={shown.tone} data-testid="toast">
          <span className={styles.toastIcon}>
            {shown.tone === 'good' ? <CheckIcon size={18} /> : shown.tone === 'bad' ? <EmoteExclaimIcon size={22} /> : <EmoteDotsIcon size={22} />}
          </span>
          <span>{shown.text}</span>
        </div>
      ) : null}
    </div>
  );
}
