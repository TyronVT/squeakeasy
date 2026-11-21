'use client';
// /upgrades (SPEC §6, prototype `vUp`): one builder with a progress bar, one card per track.
import { useEffect, type ReactElement } from 'react';
import { UPGRADE_KEYS, UPGRADES, type UpgradeKey } from '@squeakeasy/rules';
import { clockLabel, durationLabel, type PlayerState } from '@/client';
import { UPGRADES_LEDE } from '@/copy';
import { useGame, useGameReady } from '@/store/useGame';
import { CoinIcon, HeartIcon, PadlockIcon } from '@/ui/icons';
import { ClockIcon, Handle, Meter, PickIcon, TrapIcon, focusLost, gold } from '@/ui/common';
import { UPGRADE_BLURB, upgradeEffect, upgradeNow } from './effects';
import styles from './upgrades.module.css';

const ICON: Record<UpgradeKey, ReactElement> = {
  trap: <TrapIcon size={40} />,
  hp: <HeartIcon size={40} />,
  cap: <CoinIcon size={40} />,
  prod: <PickIcon size={40} />,
  slot: <PadlockIcon size={40} />,
};

function Builder({ s }: { s: PlayerState }): ReactElement {
  const b = s.builder;
  if (!b) {
    return (
      <div className={`card ${styles.builder}`} data-testid="builder" tabIndex={-1}>
        <span className={styles.builderIcon}>
          <PickIcon size={44} />
        </span>
        <div>
          <h2 className={styles.builderTitle}>Your builder is free</h2>
          <p className="muted">Pick an upgrade below. One job at a time.</p>
        </div>
      </div>
    );
  }
  const span = Math.max(1, b.done - b.start);
  const frac = (s.now - b.start) / span;
  const left = durationLabel(b.done - s.now);
  return (
    <div className={`card ${styles.builder}`} data-testid="builder" data-busy="" tabIndex={-1}>
      <span className={`${styles.builderIcon} ${styles.digging}`}>
        <PickIcon size={44} />
      </span>
      <div className={styles.builderBody}>
        <h2 className={styles.builderTitle}>
          Building: {UPGRADES[b.key].name} → level {s.levels[b.key] + 2}
        </h2>
        <Meter value={frac} label={`${UPGRADES[b.key].name} upgrade`} valueText={`${left} left`} />
        <p className={styles.builderTimes}>
          <span>Started {clockLabel(b.start)}</span>
          <b>{left} left</b>
          <span>Done {clockLabel(b.done)}</span>
        </p>
        <p className="muted">Use +1h or Sleep 8h up top to fast-forward.</p>
      </div>
    </div>
  );
}

/** Start a build; the button disables itself, so focus moves to the builder card that now shows it. */
async function startUpgrade(k: UpgradeKey): Promise<void> {
  await useGame.getState().upgrade(k);
  requestAnimationFrame(() => {
    if (focusLost()) document.querySelector<HTMLElement>('[data-testid="builder"]')?.focus();
  });
}

function Track({ k, s, busy }: { k: UpgradeKey; s: PlayerState; busy: boolean }): ReactElement {
  const u = UPGRADES[k];
  const l = s.levels[k];
  const maxed = l >= u.max;
  const cost = maxed ? 0 : u.cost(l);
  const building = s.builder?.key === k;
  const poor = s.store + s.vault < cost;
  const label = maxed ? 'Maxed' : building ? 'Building…' : s.builder ? 'Builder busy' : poor ? 'Not enough gold' : 'Upgrade';
  const disabled = maxed || !!s.builder || poor || busy;
  const titleId = `up-${k}`;
  return (
    <article className={`card ${styles.track}`} aria-labelledby={titleId} data-track={k}>
      <div className={styles.trackHead}>
        <span className={styles.trackIcon}>{ICON[k]}</span>
        <div>
          <h3 id={titleId}>{u.name}</h3>
          <span className={styles.level}>
            Level {l + 1} of {u.max + 1}
          </span>
        </div>
      </div>
      <div className={styles.pips} aria-hidden>
        {Array.from({ length: u.max + 1 }, (_, i) => (
          <i key={i} data-on={i <= l || undefined} />
        ))}
      </div>
      <p className={styles.blurb}>{UPGRADE_BLURB[k]}</p>
      <p className={styles.effect}>{maxed ? `Maxed out: ${upgradeNow(k, l)}` : upgradeEffect(k, l)}</p>
      {maxed ? (
        <p className={styles.costRow}>&nbsp;</p>
      ) : (
        <p className={styles.costRow}>
          <span>
            <CoinIcon size={20} /> {gold(cost)}
          </span>
          <span>
            <ClockIcon size={20} /> {durationLabel(u.minutes(l))}
          </span>
        </p>
      )}
      <button type="button" className={maxed || disabled ? 'btn quiet' : 'btn'} disabled={disabled} onClick={() => void startUpgrade(k)}>
        {label}
      </button>
    </article>
  );
}

export function UpgradesView(): ReactElement {
  const ready = useGameReady();
  const s = useGame((g) => g.state);
  const busy = useGame((g) => g.busy);
  const observer = useGame((g) => g.observer);

  useEffect(() => {
    if (ready) void useGame.getState().setPhase('upgrade');
  }, [ready]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Upgrades</h1>
          <p className="lede">{UPGRADES_LEDE}</p>
        </div>
      </div>
      {ready && s ? (
        <>
          <Builder s={s} />
          <p className={styles.balance}>
            {observer ? (
              <>
                You have <Handle value={s.handles.store} label="Pantry" /> + <Handle value={s.handles.vault} label="Vault" /> to spend. The chain
                only ever sees these handles.
              </>
            ) : (
              <>
                You have <b>{gold(s.store + s.vault)}</b> to spend (pantry first, then the vault).
              </>
            )}
          </p>
          <h2 className="sr-only">Upgrade tracks</h2>
          <div className={styles.grid}>
            {UPGRADE_KEYS.map((k) => (
              <Track key={k} k={k} s={s} busy={busy} />
            ))}
          </div>
        </>
      ) : (
        <p className="muted">Opening the workshop…</p>
      )}
    </>
  );
}
