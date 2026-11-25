'use client';
// /upgrades (SPEC §6, prototype `vUp`) as a Clash-style workshop menu: the builder bar on top, one
// chunky item card per track, the spendable balance in a footer strip. Paying fires a card flash,
// a coin burst and the store's toast; a finished build stamps "Level up!" on its card.
import { useEffect, useRef, useState, type CSSProperties, type ReactElement } from 'react';
import { UPGRADE_KEYS, UPGRADES, type UpgradeKey } from '@squeakeasy/rules/v2';
import { clockLabel, durationLabel, type PlayerState } from '@/client';
import { UPGRADES_INFO, UPGRADES_LEDE } from '@/copy';
import { useGame, useGameReady } from '@/store/useGame';
import { CoinIcon, PadlockIcon } from '@/ui/icons';
import { ClockIcon, Handle, PickIcon, TrapIcon, VaultIcon, focusLost, gold, goldNum } from '@/ui/common';
import { HudButton, InfoTip, LoadingMice, shake } from '@/ui/kit';
import { ElementIcon, PawGlyph, PieceGlyph, TackGlyph } from '@/ui/v2';
import { MenuRibbon, MenuShade } from './MenuChrome';
import { nextElements, nextKinds, UPGRADE_BLURB, upgradeNow, upgradePreview, upgradeStep } from './effects';
import { UpgradePreview } from './UpgradePreview';
import { burst, popCard } from './fx';
import styles from './upgrades.module.css';

const ART: Record<UpgradeKey, ReactElement> = {
  cap: <CoinIcon size={88} />,
  prod: <PickIcon size={88} />,
  slot: <PadlockIcon size={88} />,
  kinds: <TrapIcon size={88} />,
  crew: <ElementIcon element="ember" size={88} />,
  budget: <TackGlyph size={88} />,
  nose: <PawGlyph size={88} />,
};

/** The card's big picture: the option tracks show what the next level brings (axe, iron medal…). */
function artFor(k: UpgradeKey, l: number): ReactElement {
  if (k === 'kinds') {
    const next = nextKinds(l)[0];
    return next ? <PieceGlyph kind={next} size={88} /> : ART.kinds;
  }
  if (k === 'crew') {
    const next = nextElements(l)[0];
    return next ? <ElementIcon element={next} size={88} /> : ART.crew;
  }
  return ART[k];
}

const builderEl = () => document.querySelector<HTMLElement>('[data-testid="builder"]');
const cardEl = (k: UpgradeKey) => document.querySelector<HTMLElement>(`[data-track="${k}"]`);

/** The builder's job as a glowing progress bar with a lamp-shine (same progressbar semantics as `Meter`). */
function BuildBar({ frac, label, valueText }: { frac: number; label: string; valueText: string }): ReactElement {
  const v = Math.max(0, Math.min(1, frac));
  const pct = Math.round(v * 100);
  return (
    <div
      className={styles.bar}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-valuetext={valueText}
    >
      <span className={styles.barFill} style={{ width: `${Math.max(v * 100, 4)}%` }}>
        <span className={styles.barShine} />
      </span>
      <span className={styles.barTicks} aria-hidden />
      <span className={styles.barPct} aria-hidden>
        {pct}%
      </span>
    </div>
  );
}

function Builder({ s }: { s: PlayerState }): ReactElement {
  const b = s.builder;
  if (!b) {
    return (
      <div className={styles.builder} data-testid="builder" data-state="idle" tabIndex={-1}>
        <span className={styles.builderBadge} aria-hidden>
          <PickIcon size={46} />
        </span>
        <div className={styles.builderBody}>
          <p className={styles.builderKicker}>Builder</p>
          <h2 className={styles.builderTitle}>Your builder is free</h2>
          <p className={styles.builderHint}>Pick an upgrade below. It builds one at a time.</p>
        </div>
        <span className={styles.ready} aria-hidden>
          Ready
        </span>
      </div>
    );
  }
  const span = Math.max(1, b.done - b.start);
  const frac = (s.now - b.start) / span;
  const left = durationLabel(b.done - s.now);
  const name = UPGRADES[b.key].name;
  return (
    <div className={styles.builder} data-testid="builder" data-state="busy" data-busy="" tabIndex={-1}>
      <span className={`${styles.builderBadge} ${styles.builderDig}`} aria-hidden>
        <LoadingMice size={92} />
      </span>
      <div className={styles.builderBody}>
        <p className={styles.builderKicker}>Builder at work</p>
        <h2 className={styles.builderTitle}>
          Building: {name} → level {s.levels[b.key] + 2}
        </h2>
        <BuildBar frac={frac} label={`${name} upgrade`} valueText={`${left} left`} />
        <p className={styles.builderTimes}>
          <span>Started {clockLabel(b.start)}</span>
          <span>Done {clockLabel(b.done)}</span>
        </p>
      </div>
      <div className={styles.timer}>
        <ClockIcon size={30} />
        <p>
          <b>{left}</b> left
        </p>
        <small>+1h or Sleep 8h skips ahead</small>
      </div>
    </div>
  );
}

interface TrackProps {
  k: UpgradeKey;
  s: PlayerState;
  busy: boolean;
  pending: UpgradeKey | null;
  levelUp: boolean;
  index: number;
  onUpgrade(k: UpgradeKey): void;
}

function Track({ k, s, busy, pending, levelUp, index, onUpgrade }: TrackProps): ReactElement {
  const u = UPGRADES[k];
  const l = s.levels[k];
  const maxed = l >= u.max;
  const cost = maxed ? 0 : u.cost(l);
  const step = maxed ? null : upgradeStep(k, l);
  const preview = maxed ? null : upgradePreview(k, l);
  const building = s.builder?.key === k;
  const paying = pending === k;
  const total = s.store + s.vault;
  const poor = total < cost;
  const label = maxed ? 'Maxed' : building ? 'Building…' : s.builder ? 'Builder busy' : poor ? 'Not enough gold' : 'Upgrade';
  const state = maxed ? 'maxed' : building ? 'building' : s.builder ? 'busy' : poor ? 'poor' : 'ready';
  // The building card shows the kit's loading state (sunk face, ink dots, aria-busy) instead of a dead button.
  const disabled = !building && !paying && (maxed || !!s.builder || poor || busy);
  const titleId = `up-${k}`;
  return (
    <article
      className={styles.card}
      aria-labelledby={titleId}
      data-track={k}
      data-state={state}
      data-levelup={levelUp || undefined}
      style={{ '--i': index } as CSSProperties}
    >
      <div className={styles.stage}>
        <h3 id={titleId} className={styles.name}>
          {u.name}
        </h3>
        <span className={styles.level}>
          Level {l + 1} of {u.max + 1}
        </span>
        <span className={styles.art} aria-hidden>
          <span className={styles.artInner}>{artFor(k, l)}</span>
        </span>
        {/* Building: the track's picture gives way to a framed view of the dig, tagged with the time left. */}
        {building && s.builder ? (
          <span className={styles.site} aria-hidden>
            <span className={styles.siteArt}>
              <LoadingMice size={104} />
            </span>
            <span className={styles.siteTag}>Building · {durationLabel(s.builder.done - s.now)}</span>
          </span>
        ) : null}
        {maxed ? (
          <span className={styles.maxStamp} aria-hidden>
            Max
          </span>
        ) : null}
        <span className={styles.pips} aria-hidden>
          {Array.from({ length: u.max + 1 }, (_, i) => (
            <i key={i} data-on={i <= l || undefined} data-next={(!maxed && i === l + 1) || undefined} />
          ))}
        </span>
        <span className={styles.flash} aria-hidden />
        {levelUp ? (
          <span className={styles.levelUp} aria-hidden>
            Level up!
          </span>
        ) : null}
      </div>
      <div className={styles.info}>
        {step ? (
          <>
            <p className={styles.effect} data-testid="upgrade-effect">
              {step.headline}
            </p>
            <p className={styles.detail} data-testid="upgrade-detail">
              {step.detail}
            </p>
            {preview ? <UpgradePreview data={preview} /> : null}
            <p className={styles.now} data-testid="upgrade-now">
              Now: <b>{upgradeNow(k, l)}</b>
            </p>
          </>
        ) : (
          <>
            <p className={styles.effect} data-testid="upgrade-effect">
              Maxed out: {upgradeNow(k, l)}
            </p>
            <p className={styles.blurb}>{UPGRADE_BLURB[k]}</p>
          </>
        )}
        {maxed ? (
          <p className={styles.price} data-maxed="">
            Fully upgraded
          </p>
        ) : (
          <p className={styles.price}>
            <span className={styles.cost} data-short={poor || undefined}>
              <CoinIcon size={22} /> {gold(cost)}
            </span>
            <span className={styles.time}>
              <ClockIcon size={20} /> {durationLabel(u.minutes(l))}
            </span>
          </p>
        )}
        {poor && !maxed && !s.builder ? <p className={styles.short}>Need {gold(cost - total)} more</p> : null}
        <HudButton
          variant={state === 'ready' ? 'play' : 'paper'}
          block
          className={styles.go}
          disabled={disabled}
          loading={building ? 'Building…' : paying ? 'Paying…' : false}
          onClick={() => onUpgrade(k)}
        >
          {label}
        </HudButton>
      </div>
    </article>
  );
}

function Balance({ s, observer }: { s: PlayerState; observer: boolean }): ReactElement {
  return (
    <div className={styles.footer}>
      <p className={styles.footLabel}>To spend</p>
      {observer ? (
        <p className={styles.footText}>
          You have <Handle value={s.handles.store} label="Pantry" /> + <Handle value={s.handles.vault} label="Vault" /> to spend. The chain only ever
          sees these handles.
        </p>
      ) : (
        <p className={styles.footText}>
          <span className={styles.pill}>
            <CoinIcon size={24} />
            <b>{goldNum(s.store)}</b> pantry
          </span>
          <span className={styles.op}>+</span>
          <span className={styles.pill}>
            <VaultIcon size={24} />
            <b>{goldNum(s.vault)}</b> vault
          </span>
          <span className={styles.op}>=</span>
          <span className={`${styles.pill} ${styles.total}`}>
            You have <b>{gold(s.store + s.vault)}</b> to spend
          </span>
          <small className={styles.footNote}>Pantry gold is spent first.</small>
        </p>
      )}
    </div>
  );
}

export function UpgradesView(): ReactElement {
  const ready = useGameReady();
  const s = useGame((g) => g.state);
  const busy = useGame((g) => g.busy);
  const observer = useGame((g) => g.observer);
  const [pending, setPending] = useState<UpgradeKey | null>(null);
  const [levelUp, setLevelUp] = useState<UpgradeKey | null>(null);
  const prevLevels = useRef<PlayerState['levels'] | null>(null);

  useEffect(() => {
    if (ready) void useGame.getState().setPhase('upgrade');
  }, [ready]);

  // A build that lands (time skip, sleep) bumps a level: stamp the card and throw sparks.
  const levels = s?.levels;
  useEffect(() => {
    if (!levels) return;
    const before = prevLevels.current;
    prevLevels.current = levels;
    if (!before) return;
    const up = UPGRADE_KEYS.find((k) => levels[k] > before[k]);
    if (!up) return;
    setLevelUp(up);
    const card = cardEl(up);
    requestAnimationFrame(() => {
      burst(card?.querySelector(`.${styles.art}`) ?? card, 'sparks', 22);
      popCard(card, `.${styles.flash}`, true);
    });
    const t = window.setTimeout(() => setLevelUp(null), 1900);
    return () => window.clearTimeout(t);
  }, [levels]);

  const onUpgrade = async (k: UpgradeKey) => {
    const card = cardEl(k);
    setPending(k);
    const r = await useGame.getState().upgrade(k);
    setPending(null);
    if (!r.ok) {
      shake(card, 6);
      return;
    }
    // Paid: coins fly off the price, the card flashes, the screen thumps.
    burst(card?.querySelector(`.${styles.cost}`) ?? card, 'coins', 12);
    burst(card?.querySelector(`.${styles.art}`) ?? card, 'sparks', 10);
    popCard(card, `.${styles.flash}`);
    shake(undefined, 4);
    // Focus follows the job to the builder bar (its button is now "Building…").
    requestAnimationFrame(() => {
      const a = document.activeElement;
      if (focusLost() || (a && card?.contains(a))) builderEl()?.focus();
    });
  };

  return (
    <div className={styles.view}>
      <MenuShade />
      <MenuRibbon title="Workshop">
        <p>
          {UPGRADES_LEDE}
          <InfoTip label="Paying in secret">{UPGRADES_INFO}</InfoTip>
        </p>
      </MenuRibbon>
      {ready && s ? (
        <>
          <Builder s={s} />
          <h2 className="sr-only">Upgrade tracks</h2>
          <div className={styles.grid}>
            {UPGRADE_KEYS.map((k, i) => (
              <Track key={k} k={k} s={s} busy={busy} pending={pending} levelUp={levelUp === k} index={i} onUpgrade={(key) => void onUpgrade(key)} />
            ))}
          </div>
          <Balance s={s} observer={observer} />
        </>
      ) : (
        <div className={styles.loading}>
          <LoadingMice size={150} tone="ink" label="Opening the workshop…" live />
        </div>
      )}
    </div>
  );
}
