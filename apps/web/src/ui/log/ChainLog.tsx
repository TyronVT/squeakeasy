'use client';
// /log (SPEC §6, prototype `vLog`): what a block explorer shows per call vs what stays encrypted.
import type { ReactElement } from 'react';
import { clockLabel } from '@/client';
import { LOG_LEDE } from '@/copy';
import { useGame, useGameReady } from '@/store/useGame';
import { HandleText, LockGlyph } from '@/ui/common';
import styles from './log.module.css';

const COLS = ['Time', 'Call', 'Public', 'Encrypted handles', 'Who can decrypt'] as const;

export function ChainLog(): ReactElement {
  const ready = useGameReady();
  const log = useGame((g) => g.log);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Chain log</h1>
          <p className="lede">{LOG_LEDE}</p>
        </div>
        <p className={styles.legend}>
          <span className={styles.legendChip}>
            <LockGlyph /> 0x…
          </span>
          = a sealed value. Only the wallets on the right can decrypt it.
        </p>
      </div>
      {!ready ? (
        <p className="muted">Reading the chain…</p>
      ) : (
        <div className={styles.wrap}>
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
            <tbody>
              {log.map((e, i) => (
                <tr key={`${log.length - i}`}>
                  <td data-l={COLS[0]} className={styles.time}>
                    {clockLabel(e.at)}
                  </td>
                  <td data-l={COLS[1]}>
                    <code className={styles.call}>{e.call}</code>
                  </td>
                  <td data-l={COLS[2]}>{e.publicData}</td>
                  <td data-l={COLS[3]} className={styles.enc}>
                    {e.encrypted === '—' ? (
                      <>
                        <span aria-hidden>—</span>
                        <span className="sr-only">none</span>
                      </>
                    ) : (
                      <HandleText text={e.encrypted} />
                    )}
                  </td>
                  <td data-l={COLS[4]}>{e.whoCanDecrypt}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
