'use client';
import type { ReactElement } from 'react';
import { clockLabel, type DefenseReport } from '@/client';
import { fakeHandle } from '@/client/handles';
import { Handle, Stars, goldNum, signed } from '@/ui/common';
import styles from './burrow.module.css';

export interface ReportCardProps {
  report: DefenseReport;
  observer: boolean;
  /** The replay of this report is on the stage. */
  watching: boolean;
  disabled?: boolean;
  onWatch(): void;
}

/** Last defense report (SPEC §6 /burrow, prototype `reportCard`). */
export function ReportCard({ report, observer, watching, disabled, onWatch }: ReportCardProps): ReactElement {
  const o = report.outcome;
  const survived = o.hpAfter.filter((h) => h > 0).length;
  const amount = (n: number, kind: string, label: string) =>
    observer ? <Handle value={fakeHandle(`${report.at}:${n}`, kind)} label={label} /> : <b>{goldNum(n)}</b>;

  return (
    <section className={styles.card} aria-labelledby="report-heading" data-testid="report-card" tabIndex={-1}>
      <h2 id="report-heading" className={styles.cardTitle}>
        {report.attacker} raided you · {clockLabel(report.at)}
      </h2>
      {o.stars > 0 ? (
        <>
          <Stars count={o.stars} />
          <p>
            They survived {survived} of 6 forks{o.vaulted ? ' and cracked your vault' : ''}: −{amount(o.storeLoot, 'loot', 'Pantry loss')}{' '}
            pantry
            {o.vaultLoot > 0 ? (
              <>
                , −{amount(o.vaultLoot, 'vaultLoot', 'Vault loss')} vault
              </>
            ) : null}
            . Trophies {signed(report.trophyDelta)}.
          </p>
        </>
      ) : (
        <>
          <Stars count={0} />
          <p>
            <b>Defended.</b> Your traps stopped them. Trophies {signed(report.trophyDelta)}.
          </p>
        </>
      )}
      <p className={styles.muted}>
        Layout {report.slot + 1} defended
        {report.autoFilled ? ' (the slot was empty, so the contract auto-filled a random one)' : ''}. You can decrypt their
        whole route; they only learned the lanes they walked.
      </p>
      <div className={styles.row}>
        <button type="button" className={styles.primary} onClick={onWatch} disabled={disabled || watching}>
          {watching ? 'Playing above' : 'Watch the replay'}
        </button>
      </div>
    </section>
  );
}

export default ReportCard;
