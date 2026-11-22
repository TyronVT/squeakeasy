'use client';
// Chain mode (M8): which wallet is playing and on which chain. Read-only chip in the system cluster;
// Disconnect lives in Settings. Not rendered on the mock.
import type { ReactElement } from 'react';
import { useGame } from '@/store/useGame';
import { shortAddress } from '@/ui/chain/format';
import { WalletIcon } from '@/ui/chain/WalletIcon';
import styles from './hud.module.css';

export function WalletChip(): ReactElement | null {
  const chain = useGame((g) => g.chain);
  if (chain?.status !== 'ready' || !chain.address) return null;
  return (
    <div className={styles.wallet} role="group" aria-label="Wallet" data-testid="hud-wallet">
      <span className={styles.walletIcon} aria-hidden>
        <WalletIcon size={22} />
      </span>
      <span className={styles.walletMain}>
        <b className={styles.walletAddr} title={chain.address}>
          <span aria-hidden>{shortAddress(chain.address)}</span>
          <span className="sr-only">{chain.address}</span>
        </b>
        <span className={styles.walletChain}>
          <span className={styles.walletDot} aria-hidden />
          {chain.chainName}
        </span>
      </span>
    </div>
  );
}
