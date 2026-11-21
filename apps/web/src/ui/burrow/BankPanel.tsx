'use client';
import { useState, type ReactElement } from 'react';
import type { PlayerState } from '@/client';
import { useGame } from '@/store/useGame';
import { Handle, VaultIcon, goldNum, refocusAfter } from '@/ui/common';
import { CoinIcon } from '@/ui/icons';
import styles from './burrow.module.css';

export interface BankPanelProps {
  state: PlayerState;
  observer: boolean;
  busy: boolean;
}

const MIN = 50;
const MAX = 1000;
const STEP = 50;

/** Pantry ↔ vault (SPEC §6 /burrow, prototype `bankCard`). The amount is encrypted; the chain clamps it. */
export function BankPanel({ state, observer, busy }: BankPanelProps): ReactElement {
  const [amount, setAmount] = useState(200);
  const bank = useGame((s) => s.bank);
  const setPhase = useGame((s) => s.setPhase);

  const move = (dir: 'toVault' | 'toStore', btn: HTMLButtonElement) => {
    refocusAfter(
      btn,
      setPhase('bank').then(() => bank(dir, amount)),
    );
  };

  return (
    <section className={styles.card} aria-labelledby="bank-heading" data-testid="bank-panel">
      <h2 id="bank-heading" className={styles.cardTitle}>
        Bank your gold
      </h2>
      <div className={styles.balances}>
        <div className={styles.balance}>
          <span className={styles.balanceLabel}>
            <CoinIcon size={20} /> Pantry
          </span>
          <b data-testid="bank-pantry">{observer ? <Handle value={state.handles.store} label="Pantry" /> : goldNum(state.store)}</b>
          <small>Raiders take ⅛ per fork they survive</small>
        </div>
        <div className={styles.balance}>
          <span className={styles.balanceLabel}>
            <VaultIcon size={20} /> Vault
          </span>
          <b data-testid="bank-vault">{observer ? <Handle value={state.handles.vault} label="Vault" /> : goldNum(state.vault)}</b>
          <small>They take half, only through the right back door</small>
        </div>
      </div>
      <label className={styles.range}>
        <span>
          Amount <b data-testid="bank-amount">{amount}</b>
        </span>
        <input
          type="range"
          min={MIN}
          max={MAX}
          step={STEP}
          value={amount}
          onChange={(e) => setAmount(Number(e.target.value))}
          aria-valuetext={`${amount} gold`}
        />
      </label>
      <div className={styles.row}>
        <button type="button" className={styles.button} disabled={busy} onClick={(e) => move('toVault', e.currentTarget)}>
          Pantry → vault
        </button>
        <button type="button" className={styles.button} disabled={busy} onClick={(e) => move('toStore', e.currentTarget)}>
          Vault → pantry
        </button>
      </div>
      <p className={styles.muted}>
        The amount is encrypted. <code>FHE.select</code> clamps it to your balance, so the transaction never reverts on a
        secret.
      </p>
    </section>
  );
}

export default BankPanel;
