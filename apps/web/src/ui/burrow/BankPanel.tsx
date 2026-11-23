'use client';
import { useState, type CSSProperties, type ReactElement } from 'react';
import type { PlayerState } from '@/client';
import { useGame } from '@/store/useGame';
import { Handle, VaultIcon, goldNum, refocusAfter } from '@/ui/common';
import { CoinIcon } from '@/ui/icons';
import { HudButton, HudPanel, InfoTip, useCountUp } from '@/ui/kit';
import styles from './burrow.module.css';

export interface BankPanelProps {
  state: PlayerState;
  observer: boolean;
  busy: boolean;
  /** Stagger index for the HUD entrance. */
  enter?: number;
}

const MIN = 50;
const MAX = 1000;
const STEP = 50;

/** A balance that counts up/down when it changes (count-up respects reduced motion). */
function Amount({ value }: { value: number }): ReactElement {
  const shown = useCountUp(value);
  return <>{goldNum(shown)}</>;
}

/** Pantry ↔ vault (SPEC §6 /burrow, prototype `bankCard`). The amount is encrypted; the chain clamps it. */
export function BankPanel({ state, observer, busy, enter = 0 }: BankPanelProps): ReactElement {
  const [amount, setAmount] = useState(200);
  const [moving, setMoving] = useState<'toVault' | 'toStore' | null>(null);
  const bank = useGame((s) => s.bank);
  const setPhase = useGame((s) => s.setPhase);

  const move = (dir: 'toVault' | 'toStore', btn: HTMLButtonElement) => {
    setMoving(dir);
    const work = setPhase('bank').then(() => bank(dir, amount));
    refocusAfter(btn, work);
    const done = () => setMoving(null);
    work.then(done, done);
  };

  const fill = ((amount - MIN) / (MAX - MIN)) * 100;

  return (
    <HudPanel
      title="Bank your gold"
      kicker="Vault ops"
      tone="glass"
      accent="glow"
      enter={enter}
      testId="bank-panel"
      className={styles.bankPanel}
    >
      <div className={styles.balances}>
        <div className={styles.balance}>
          <span className={styles.balanceLabel}>
            <CoinIcon size={20} /> Pantry
          </span>
          <b data-testid="bank-pantry" className={styles.goldNum}>
            {observer ? <Handle value={state.handles.store} label="Pantry" /> : <Amount value={state.store} />}
          </b>
          <small>Raiders take ⅛ per fork they survive</small>
        </div>
        <div className={styles.balance} data-vault="">
          <span className={styles.balanceLabel}>
            <VaultIcon size={20} /> Vault
          </span>
          <b data-testid="bank-vault" className={styles.goldNum}>
            {observer ? <Handle value={state.handles.vault} label="Vault" /> : <Amount value={state.vault} />}
          </b>
          <small>They take half, only through the right back door</small>
        </div>
      </div>
      <label className={styles.range}>
        <span className={styles.rangeHead}>
          Amount <b data-testid="bank-amount">{amount}</b>
        </span>
        <input
          type="range"
          min={MIN}
          max={MAX}
          step={STEP}
          value={amount}
          style={{ '--fill': `${fill}%` } as CSSProperties}
          onChange={(e) => setAmount(Number(e.target.value))}
          aria-valuetext={`${amount} gold`}
        />
      </label>
      <div className={styles.bankRow}>
        <HudButton
          variant="paper"
          size="md"
          block
          icon={<VaultIcon size={20} />}
          disabled={busy && moving !== 'toVault'}
          loading={moving === 'toVault'}
          onClick={(e) => move('toVault', e.currentTarget as HTMLButtonElement)}
        >
          Pantry → vault
        </HudButton>
        <HudButton
          variant="ink"
          size="md"
          block
          icon={<CoinIcon size={20} />}
          disabled={busy && moving !== 'toStore'}
          loading={moving === 'toStore'}
          onClick={(e) => move('toStore', e.currentTarget as HTMLButtonElement)}
        >
          Vault → pantry
        </HudButton>
      </div>
      <p className={styles.fine}>
        Nobody can see how much you move. If you ask for more than you have, it moves what you have.
        <InfoTip label="Sealed amounts">
          The amount is encrypted. <code>FHE.min</code> clamps it to your balance, so the transaction never reverts on a secret.
        </InfoTip>
      </p>
    </HudPanel>
  );
}

export default BankPanel;
