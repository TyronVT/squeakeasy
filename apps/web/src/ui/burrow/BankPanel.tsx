'use client';
import { useId, useState, type CSSProperties, type ReactElement } from 'react';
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
/** Quick picks: a share of the pantry (the last one empties it). */
const SHARES = [25, 50, 75, 100] as const;

/** A balance that counts up/down when it changes (count-up respects reduced motion). */
function Amount({ value }: { value: number }): ReactElement {
  const shown = useCountUp(value);
  return <>{goldNum(shown)}</>;
}

/** Pantry ↔ vault (SPEC §6 /burrow, prototype `bankCard`). The amount is encrypted; the chain clamps it. */
export function BankPanel({ state, observer, busy, enter = 0 }: BankPanelProps): ReactElement {
  const [amount, setAmount] = useState(200);
  // What is typed in the amount box (may be empty mid-edit); `amount` is the last valid number.
  const [draft, setDraft] = useState('200');
  const amountId = useId();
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

  // The slider reaches as far as the fuller of the two balances (never below the old 1,000 span). The
  // observer view shows handles only, so it keeps the fixed span and no pantry shares.
  const cap = observer ? MAX : Math.max(MAX, Math.ceil(Math.max(state.store, state.vault) / STEP) * STEP);
  const pick = (n: number) => {
    const v = Math.max(1, Math.min(cap, Math.round(n)));
    setAmount(v);
    setDraft(String(v));
  };
  const slider = Math.max(MIN, Math.min(cap, amount));
  const fill = ((slider - MIN) / (cap - MIN)) * 100;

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
      <div className={styles.range}>
        <div className={styles.rangeHead}>
          <label htmlFor={amountId}>Amount</label>
          <span className={styles.amountBox}>
            <CoinIcon size={20} />
            <input
              id={amountId}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              size={6}
              value={draft}
              data-testid="bank-amount"
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                setDraft(digits);
                const n = Number(digits);
                if (digits && n >= 1) setAmount(Math.min(cap, n));
              }}
              onBlur={() => setDraft(String(amount))}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                e.preventDefault();
                pick(amount + (e.key === 'ArrowUp' ? STEP : -STEP));
              }}
            />
          </span>
        </div>
        <input
          type="range"
          min={MIN}
          max={cap}
          step={STEP}
          value={slider}
          style={{ '--fill': `${fill}%` } as CSSProperties}
          onChange={(e) => pick(Number(e.target.value))}
          aria-label="Amount slider"
          aria-valuetext={`${amount} gold`}
        />
        <div className={styles.shares} role="group" aria-label="Share of your pantry">
          {SHARES.map((share) => (
            <HudButton
              key={share}
              variant="ghost"
              size="sm"
              block
              disabled={observer || state.store < 1}
              aria-label={share === 100 ? 'Max: all of your pantry' : `${share}% of your pantry`}
              onClick={() => pick(Math.floor((state.store * share) / 100))}
            >
              {share === 100 ? 'Max' : `${share}%`}
            </HudButton>
          ))}
        </div>
      </div>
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
