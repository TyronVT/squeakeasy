'use client';
// /log (SPEC §6, prototype `vLog`): what a block explorer shows per call vs what stays encrypted,
// as a terminal-style HUD feed inside the ledger menu. Still a real <table> (one row per call,
// newest first) so screen readers get the column headers; rows slide in as they land.
import { useState, type CSSProperties, type ReactElement } from 'react';
import { clockLabel, type ChainLogEntry } from '@/client';
import { LOG_INFO, LOG_LEDE } from '@/copy';
import { useGame, useGameReady } from '@/store/useGame';
import { HandleText, LockGlyph } from '@/ui/common';
import { InfoTip, LoadingMice, useFeedback } from '@/ui/kit';
import { MenuRibbon, MenuShade } from '@/ui/upgrades/MenuChrome';
import { callKind, type CallKind } from './callKind';
import styles from './log.module.css';

const COLS = ['Time', 'Call', 'Public', 'Encrypted handles', 'Who can decrypt'] as const;

type Filter = 'all' | 'raids' | 'burrow' | 'build';

const FILTERS: { id: Filter; label: string; match(k: CallKind): boolean }[] = [
  { id: 'all', label: 'All', match: () => true },
  { id: 'raids', label: 'Raids', match: (k) => k === 'raid' || k === 'defend' },
  { id: 'burrow', label: 'Burrow', match: (k) => k === 'burrow' },
  { id: 'build', label: 'Builder', match: (k) => k === 'build' },
];

const EMPTY: Record<Filter, string> = {
  // LoadingMice adds its own animated dots.
  all: 'Play a turn and calls land here',
  raids: 'No raids on the chain yet',
  burrow: 'No burrow calls yet',
  build: 'No builder calls yet',
};

function Row({ e, i }: { e: ChainLogEntry; i: number }): ReactElement {
  return (
    <tr data-kind={callKind(e.call)} style={{ '--i': Math.min(i, 14) } as CSSProperties}>
      <td data-l={COLS[0]} className={styles.time}>
        {clockLabel(e.at)}
      </td>
      <td data-l={COLS[1]}>
        <code className={styles.call}>{e.call}</code>
      </td>
      <td data-l={COLS[2]} className={styles.pub}>
        {e.publicData}
      </td>
      <td data-l={COLS[3]} className={styles.enc}>
        {e.encrypted === '—' ? (
          <>
            <span aria-hidden className={styles.none}>
              —
            </span>
            <span className="sr-only">none</span>
          </>
        ) : (
          <HandleText text={e.encrypted} />
        )}
      </td>
      <td data-l={COLS[4]} className={styles.who}>
        {e.whoCanDecrypt}
      </td>
    </tr>
  );
}

export function ChainLog(): ReactElement {
  const ready = useGameReady();
  const log = useGame((g) => g.log);
  const [filter, setFilter] = useState<Filter>('all');
  const fb = useFeedback();
  const f = FILTERS.find((x) => x.id === filter) ?? FILTERS[0]!;
  // Keys count from the oldest call, so they stay put as new calls land on top (and those slide in).
  const rows = log.map((e, at) => ({ e, key: log.length - at })).filter((r) => f.match(callKind(r.e.call)));

  return (
    <div className={styles.view}>
      <MenuShade />
      <MenuRibbon title="Ledger">
        <p>
          {LOG_LEDE}
          <InfoTip label="Reading the ledger">{LOG_INFO}</InfoTip>
        </p>
        <p className={styles.legend}>
          <span className={styles.legendChip}>
            <LockGlyph /> 0x…
          </span>
          = a sealed value. Only the wallets on the right can decrypt it.
        </p>
      </MenuRibbon>
      {!ready ? (
        <div className={styles.loading}>
          <LoadingMice size={150} tone="ink" label="Reading the chain…" live />
        </div>
      ) : (
        <div className={styles.terminal}>
          <div className={styles.termBar}>
            <span className={styles.lights} aria-hidden>
              <i />
              <i />
              <i />
            </span>
            <span className={styles.termTitle}>
              <span aria-hidden>chain://</span>squeakeasy
            </span>
            <span className={styles.live}>
              <span className={styles.liveDot} aria-hidden />
              Live · {log.length} {log.length === 1 ? 'call' : 'calls'}
            </span>
          </div>
          <div className={styles.filters} role="group" aria-label="Filter calls">
            {FILTERS.map((x) => {
              const n = x.id === 'all' ? log.length : log.filter((e) => x.match(callKind(e.call))).length;
              return (
                <button
                  key={x.id}
                  type="button"
                  className={styles.filter}
                  aria-pressed={filter === x.id}
                  onPointerEnter={(ev) => {
                    if (ev.pointerType === 'mouse') fb.hover();
                  }}
                  onClick={() => {
                    if (filter !== x.id) fb.press('tap');
                    setFilter(x.id);
                  }}
                >
                  {x.label}
                  <span className={styles.count}>{n}</span>
                </button>
              );
            })}
          </div>
          {rows.length > 0 ? (
            <div className={styles.feed}>
              <table className={styles.table} data-testid="chain-log">
                <caption className="sr-only">Chain log, newest first</caption>
                <thead>
                  <tr>
                    {COLS.map((c) => (
                      <th key={c} scope="col">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody key={filter}>
                  {rows.map((r, i) => (
                    <Row key={r.key} e={r.e} i={i} />
                  ))}
                </tbody>
              </table>
              <p className={styles.cursor} aria-hidden>
                <span>&gt;</span> waiting for the next block<i />
              </p>
            </div>
          ) : (
            <div className={styles.empty}>
              <LoadingMice size={130} label={EMPTY[filter]} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
