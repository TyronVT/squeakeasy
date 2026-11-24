'use client';
import type { ReactElement } from 'react';
import { clockLabel, type DefenseReport } from '@/client';
import { fakeHandle } from '@/client/handles';
import { Handle, Stars, goldNum, signed } from '@/ui/common';
import { PlayIcon } from '@/ui/icons';
import { HudButton, HudPanel, InfoTip } from '@/ui/kit';
import { ELEMENT_LABEL } from '@/art/v2/contracts';
import { ElementIcon, ManifestRow, leadsLabel, leadsSpoken } from '@/ui/v2';
import replay from '@/ui/replay/replay.module.css';
import { RevengeSlip } from './RevengeSlip';
import styles from './burrow.module.css';

export interface ReportCardProps {
  report: DefenseReport;
  observer: boolean;
  /** The replay of this report is on the stage. */
  watching: boolean;
  disabled?: boolean;
  onWatch(): void;
  /** Heist school: the revenge slip shows its token but starts no raid. */
  practice?: boolean;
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
export function ReportCard({ report, observer, watching, disabled, onWatch, practice = false }: ReportCardProps): ReactElement {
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
            <b>Defended.</b> Your pieces stopped them. Trophies {signed(report.trophyDelta)}.
          </p>
        </>
      )}
      <div className={replay.reportV2}>
        <section className={replay.reportCrew} aria-labelledby={`report-crew-${report.at}`}>
          <h3 id={`report-crew-${report.at}`} className={replay.reportLabel}>
            Their crew
          </h3>
          {observer ? (
            <Handle value={fakeHandle(`${report.at}`, 'crew')} label="Attacker crew" />
          ) : (
            <ol className={replay.crewRow} data-testid="report-crew">
              {report.crew.map((el, i) => (
                <li key={i} className={replay.crewTag} data-element={el}>
                  <ElementIcon element={el} size={22} />
                  <span className={replay.crewName}>{ELEMENT_LABEL[el]}</span>
                  <span className={replay.crewLeads} aria-hidden>
                    {leadsLabel(i as 0 | 1 | 2).replace('leads ', '')}
                  </span>
                  <span className="sr-only">, mouse {i + 1}, {leadsSpoken(i as 0 | 1 | 2)}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
        <section className={replay.reportCrew} aria-labelledby={`report-manifest-${report.at}`} data-testid="report-manifest">
          <h3 id={`report-manifest-${report.at}`} className={replay.reportLabel}>
            Layout {report.slot + 1} manifest
          </h3>
          <ManifestRow manifest={report.manifest} label={`Layout ${report.slot + 1} manifest`} />
        </section>
      </div>
      {report.revenge ? <RevengeSlip entry={report.revenge} disabled={disabled} practice={practice} /> : null}
      <p className={styles.fine}>
        Layout {report.slot + 1} defended
        {report.autoFilled ? ' (the slot was empty, so a random layout stood in)' : ''}. You can watch their whole route; they only
        learned the lanes they walked, and only what their crew&apos;s matchups gave away.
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
