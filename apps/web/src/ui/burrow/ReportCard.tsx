'use client';
import type { ReactElement } from 'react';
import { clockLabel, type DefenseReport } from '@/client';
import { fakeHandle } from '@/client/handles';
import { Handle, Stars, goldNum, signed } from '@/ui/common';
import { PlayIcon } from '@/ui/icons';
import { HudButton, HudPanel, InfoTip } from '@/ui/kit';
import styles from './burrow.module.css';

export interface ReportCardProps {
  report: DefenseReport;
  observer: boolean;
  /** The replay of this report is on the stage. */
  watching: boolean;
  disabled?: boolean;
  onWatch(): void;
}

/** "defended" (no stars), "vaulted" (the vault cracked) or "raided" (pantry loss only). */
export function reportOutcome(report: DefenseReport): 'defended' | 'raided' | 'vaulted' {
  const o = report.outcome;
  return o.stars === 0 ? 'defended' : o.vaulted ? 'vaulted' : 'raided';
}

const STAMP = {
  defended: 'Defended',
  raided: 'Pantry raided',
  vaulted: 'Vault cracked',
} as const;

/**
 * Last defense report (SPEC §6 /burrow, prototype `reportCard`) as an incoming-transmission HUD panel:
 * it slams in from the side with a stamp of the outcome. `key` it by the report so a new raid replays
 * the entrance.
 */
export function ReportCard({ report, observer, watching, disabled, onWatch }: ReportCardProps): ReactElement {
  const o = report.outcome;
  const survived = o.hpAfter.filter((h) => h > 0).length;
  const outcome = reportOutcome(report);
  const amount = (n: number, kind: string, label: string) =>
    observer ? <Handle value={fakeHandle(`${report.at}:${n}`, kind)} label={label} /> : <b className={styles.goldNum}>{goldNum(n)}</b>;

  return (
    <HudPanel
      title={`${report.attacker} raided you · ${clockLabel(report.at)}`}
      titleAs="h2"
      kicker="Raid report"
      tone="glass"
      accent={outcome === 'defended' ? 'play' : 'glow'}
      enter={false}
      className={styles.report}
      data-outcome={outcome}
      testId="report-card"
      tabIndex={-1}
    >
      <span className={styles.reportScan} aria-hidden />
      <span className={styles.reportStamp} aria-hidden>
        {STAMP[outcome]}
      </span>
      {o.stars > 0 ? (
        <>
          <Stars count={o.stars} />
          <p>
            They survived {survived} of 6 forks
            {o.vaulted ? ' and cracked your vault' : ''}: −{amount(o.storeLoot, 'loot', 'Pantry loss')} pantry
            {o.vaultLoot > 0 ? <>, −{amount(o.vaultLoot, 'vaultLoot', 'Vault loss')} vault</> : null}. Trophies {signed(report.trophyDelta)}
            .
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
      <p className={styles.fine}>
        Layout {report.slot + 1} defended
        {report.autoFilled ? ' (the slot was empty, so a random layout stood in)' : ''}. You can watch their whole route; they only
        learned the lanes they walked.
        <InfoTip label="Who sees the replay">
          The raid outcome is encrypted and shared with two wallets only: yours and the raider&apos;s. Your copy decrypts their full
          route; theirs shows only how far their crew got.
        </InfoTip>
      </p>
      <HudButton
        variant="play"
        size="lg"
        block
        icon={<PlayIcon />}
        onClick={onWatch}
        disabled={disabled || watching}
        className={styles.watch}
      >
        {watching ? 'Playing above' : 'Watch the replay'}
      </HudButton>
    </HudPanel>
  );
}

export default ReportCard;
