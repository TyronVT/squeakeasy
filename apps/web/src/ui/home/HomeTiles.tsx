'use client';
// The Arknights tile cluster: a giant RAID slab with the energy count big (the "sanity" readout),
// then My burrow, Upgrades, Chain log and How it works. Each tile sits in a `slot` that adds the
// home-only idle glint and the fly-in from the right (home.module.css); hover, press, ripple and
// sound come from the kit's HudTile.
import { UPGRADES } from '@squeakeasy/rules/v2';
import { useSyncExternalStore, type CSSProperties, type ReactElement } from 'react';
import { durationLabel } from '@/client';
import { useGame } from '@/store/useGame';
import { BurrowTabIcon, LogTabIcon, RaidTabIcon, UpgradeTabIcon } from '@/ui/hud/tabIcons';
import { useHudState } from '@/ui/hud';
import { InfoIcon, PlayIcon } from '@/ui/icons';
import { Badge, HudTile } from '@/ui/kit';
import styles from './home.module.css';

const at = (i: number) => ({ '--i': i }) as CSSProperties;

/** Landscape phones: the RAID slab is too narrow for the big energy count (home.module.css). */
const SHORT_QUERY = '(min-width: 760px) and (max-height: 520px)';
function useShortLandscape(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(SHORT_QUERY);
      mq.addEventListener('change', cb);
      return () => mq.removeEventListener('change', cb);
    },
    () => window.matchMedia(SHORT_QUERY).matches,
    () => false,
  );
}

export function HomeTiles({ onHowItWorks }: { onHowItWorks(): void }): ReactElement {
  const s = useHudState();
  const observer = useGame((g) => g.observer);
  const short = useShortLandscape();
  const energy = s ? s.energy : null;
  const raidSub = !s
    ? 'Waking the crew…'
    : s.energy > 0
      ? `${s.energy} energy · 1 per raid`
      : `0 energy · +1 in ${durationLabel(s.energyNextIn ?? 0)}`;

  const sealed = s ? s.deck.filter((d) => d.saved).length : 0;
  const burrowSub = !s
    ? 'Rig traps, bank gold'
    : s.reportUnseen
      ? 'New raid report!'
      : sealed > 0
        ? `${sealed} of ${s.deck.length} layouts sealed`
        : 'Rig traps, seal a layout';

  const job = s?.builder ?? null;
  const frac = s && job ? Math.max(0, Math.min(1, (s.now - job.start) / Math.max(1, job.done - job.start))) : 0;
  const upgradesSub =
    s && job ? (
      <span className={styles.buildSub}>
        <span className={styles.subLine}>
          Building: {UPGRADES[job.key].name} · {durationLabel(Math.max(0, job.done - s.now))} left
        </span>
        <span className={styles.buildBar} aria-hidden>
          <span style={{ transform: `scaleX(${frac})` }} />
        </span>
      </span>
    ) : (
      <span className={styles.subLine}>Builder free</span>
    );

  return (
    <nav className={styles.tiles} aria-label="Home menu">
      <div className={`${styles.slot} ${styles.raidSlot}`} style={at(0)} data-empty={s && s.energy === 0 ? '' : undefined}>
        <HudTile
          className={styles.tile}
          style={at(0)}
          variant="play"
          size="xl"
          href="/raid"
          label="Raid"
          sub={<span className={styles.subLine}>{raidSub}</span>}
          icon={<PlayIcon />}
          art={<RaidTabIcon />}
          // The big number repeats the sub line ("5 energy"), so it stays out of the link's name.
          count={short ? undefined : <span aria-hidden>{energy ?? '…'}</span>}
          countLabel={short ? undefined : <span aria-hidden>Energy / {s?.energyMax ?? 5}</span>}
          index="01"
          testId="home-raid"
        />
      </div>
      <div className={`${styles.slot} ${styles.burrowSlot}`} style={at(1)}>
        <span className={styles.glint} aria-hidden />
        <HudTile
          className={styles.tile}
          style={at(1)}
          variant="paper"
          size="md"
          href="/burrow"
          label="My burrow"
          sub={<span className={styles.subLine}>{burrowSub}</span>}
          art={<BurrowTabIcon />}
          index="02"
          testId="home-burrow"
          badge={s?.reportUnseen ? <Badge testId="nav-report-pill" srLabel="(new raid report)" /> : undefined}
        />
      </div>
      <div className={`${styles.slot} ${styles.upSlot}`} style={at(2)}>
        <span className={styles.glint} aria-hidden />
        <HudTile
          className={styles.tile}
          style={at(2)}
          variant="ops"
          size="md"
          href="/upgrades"
          label="Upgrades"
          sub={upgradesSub}
          art={<UpgradeTabIcon />}
          index="03"
          testId="home-upgrades"
          data-busy-builder={job ? '' : undefined}
        />
      </div>
      <div className={`${styles.slot} ${styles.logSlot}`} style={at(3)}>
        <span className={styles.glint} aria-hidden />
        <HudTile
          className={styles.tile}
          style={at(3)}
          variant="ink"
          size="sm"
          href="/log"
          label="Chain log"
          sub={<span className={styles.subLine}>{observer ? 'Observer view on' : 'What rivals can see'}</span>}
          art={<LogTabIcon />}
          index="04"
          testId="home-log"
        />
      </div>
      <div className={`${styles.slot} ${styles.howSlot}`} style={at(4)}>
        <span className={styles.glint} aria-hidden />
        <HudTile
          className={styles.tile}
          style={at(4)}
          variant="ink"
          size="sm"
          label="How it works"
          sub={<span className={styles.subLine}>Loop · rhythm · why FHE</span>}
          art={<InfoIcon />}
          index="05"
          testId="home-how"
          aria-haspopup="dialog"
          onClick={onHowItWorks}
        />
      </div>
    </nav>
  );
}
