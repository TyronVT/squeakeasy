'use client';
// Dev-only showcase of the HUD kit: every component, variant and state on one screen, for tuning
// the look with screenshots. `?menu=1` shows the menu variant of ScreenFrame. The Theme panel
// switches Auto / Light / Dark (the same setting as the HUD's Settings panel).
import { useState, type ReactElement } from 'react';
import { BoltIcon, CoinIcon, HeartIcon, PadlockIcon, PlayIcon, TrophyIcon, InfoIcon, MoonIcon } from '@/ui/icons';
import { PickIcon, TrapIcon, VaultIcon, GearIcon } from '@/ui/common';
import { MascotMark } from '@/ui/Wordmark';
import { BurrowTabIcon, RaidTabIcon, UpgradeTabIcon, LogTabIcon } from '@/ui/hud/tabIcons';
import { PlayerPlate } from '@/ui/hud';
import { useGame } from '@/store/useGame';
import {
  Badge,
  HudButton,
  HudPanel,
  HudTabs,
  HudTile,
  IconButton,
  LoadingMice,
  Marquee,
  MenuSheet,
  ResourcePill,
  ScreenFrame,
  Spinner,
  shake,
  switchTheme,
  tabPanelProps,
  useResolvedTheme,
  type ThemeSetting,
} from '@/ui/kit';
import styles from './kit.module.css';

const TABS = [
  { id: 'gems', label: 'Traps', icon: <TrapIcon /> },
  { id: 'res', label: 'Vault', icon: <VaultIcon /> },
  { id: 'up', label: 'Builder', icon: <PickIcon />, badge: <Badge>2</Badge> },
];

export default function KitShowcase({ menu }: { menu: boolean }): ReactElement {
  const [gold, setGold] = useState(1250);
  const [sheet, setSheet] = useState(false);
  const [tab, setTab] = useState('gems');
  const [pageTab, setPageTab] = useState('gems');
  const [busy, setBusy] = useState(false);
  const theme = useGame((s) => s.theme);
  const painted = useResolvedTheme();

  const fakeLoad = () => {
    setBusy(true);
    window.setTimeout(() => setBusy(false), 1800);
  };

  const content = (
    <div className={styles.grid}>
      <HudPanel title="Theme" kicker={`Painted: ${painted}`} className={styles.wide} accent="glow" enter={0}>
        <div className={styles.row} role="group" aria-label="Kit theme">
          {(['auto', 'light', 'dark'] as const satisfies readonly ThemeSetting[]).map((t) => (
            <HudButton key={t} size="sm" variant={t === 'light' ? 'paper' : 'ink'} aria-pressed={theme === t} onClick={(e) => switchTheme(t, e.currentTarget)}>
              {t === 'auto' ? 'Auto (match device)' : t === 'light' ? 'Light' : 'Dark'}
            </HudButton>
          ))}
          <HudButton size="sm" variant="ghost" onClick={() => useGame.getState().say('Gold moved into your vault', 'good')}>
            Good toast
          </HudButton>
          <HudButton size="sm" variant="ghost" onClick={() => useGame.getState().say('Your shutters were down', 'bad')}>
            Bad toast
          </HudButton>
          <HudButton size="sm" variant="ghost" onClick={() => useGame.getState().say('Upgrade started')}>
            Info toast
          </HudButton>
        </div>
      </HudPanel>
      <HudPanel title="HudTile" kicker="Arknights slabs" className={styles.wide} enter={0}>
        <div className={styles.tiles}>
          <HudTile variant="play" size="xl" label="Raid" sub="1 energy · pick a target" icon={<PlayIcon />} art={<RaidTabIcon />} className={styles.tileXl} testId="kit-play" />
          <HudTile variant="paper" size="lg" label="My burrow" sub="Rig traps, seal the layout" art={<BurrowTabIcon />} badge={<Badge srLabel="(new raid report)" />} index="01" />
          <HudTile variant="ops" size="lg" label="Upgrades" sub="Builder free" art={<UpgradeTabIcon />} index="02" />
          <HudTile variant="ink" size="md" label="Chain log" sub="What the chain sees" art={<LogTabIcon />} icon={<LogTabIcon />} />
          <HudTile variant="paper" size="md" label="Energy" count={5} countLabel="Energy / 5" sub="+1 in 2h" />
          <HudTile variant="paper" size="md" label="Locked" sub="Needs level 3" disabled art={<PadlockIcon />} />
          <HudTile variant="ops" size="md" label="Sealing" loading="Sealing…" />
          <HudTile variant="play" size="md" label="Loading" loading />
          <HudTile variant="ink" size="sm" label="Small ink" sub="sm size" icon={<GearIcon />} />
          <HudTile variant="paper" size="sm" label="Small paper" href="/upgrades" />
        </div>
      </HudPanel>

      <HudPanel title="HudButton" kicker="Actions" enter={1}>
        <div className={styles.row}>
          <HudButton variant="play" size="lg" icon={<PlayIcon />}>
            Launch raid · 1 energy
          </HudButton>
        </div>
        <div className={styles.row}>
          <HudButton variant="ink">Ink</HudButton>
          <HudButton variant="paper">Paper</HudButton>
          <HudButton variant="ops">Ops</HudButton>
          <HudButton variant="danger">Danger</HudButton>
          <HudButton variant="ghost">Ghost</HudButton>
        </div>
        <div className={styles.row}>
          <HudButton size="sm" icon={<MoonIcon />}>
            Sleep 8h
          </HudButton>
          <HudButton size="sm" variant="paper" loading={busy} onClick={fakeLoad}>
            Click to load
          </HudButton>
          <HudButton size="sm" variant="ops" loading="Sealing…">
            Encrypt &amp; seal
          </HudButton>
          <HudButton size="sm" disabled>
            Disabled
          </HudButton>
          <HudButton size="sm" variant="paper" href="/log">
            Link
          </HudButton>
        </div>
      </HudPanel>

      <HudPanel title="IconButton + Badge" kicker="Sockets" tone="paper" accent="ops" enter={2}>
        <div className={styles.row}>
          <IconButton label="Settings" icon={<GearIcon />} />
          <IconButton label="Info" icon={<InfoIcon />} variant="ink" />
          <IconButton label="Raid (5 energy)" icon={<RaidTabIcon />} variant="ops" badge={<Badge tone="glow">5</Badge>} />
          <IconButton label="Play" icon={<PlayIcon />} variant="play" size="lg" />
          <IconButton label="Hex" icon={<HeartIcon />} shape="hex" variant="paper" />
          <IconButton label="Loading" icon={<HeartIcon />} loading />
          <IconButton label="Disabled" icon={<HeartIcon />} disabled />
        </div>
        <div className={styles.row}>
          <Badge>3</Badge>
          <Badge srLabel="(alert)" />
          <Badge tone="glow">12</Badge>
          <Badge tone="ink" wiggle={false}>
            New
          </Badge>
          <Spinner />
          <span style={{ color: 'var(--ui-ink)' }}>
            <Spinner size={28} />
          </span>
        </div>
      </HudPanel>

      <HudPanel title="ResourcePill" kicker="Readouts" enter={3}>
        <div className={styles.row}>
          <ResourcePill icon={<CoinIcon />} label="Pantry" tone="gold" value={gold} sub="holds 2,000" onPlus={() => setGold((g) => g + 120)} />
          <ResourcePill icon={<BoltIcon />} label="Energy" value="5/5" sub="full" />
          <ResourcePill icon={<TrophyIcon />} label="Trophies" value={120} sub="Bronze league" />
        </div>
        <div className={styles.row}>
          <HudButton size="sm" variant="paper" onClick={() => setGold((g) => g + 340)}>
            +340 gold
          </HudButton>
          <HudButton size="sm" variant="danger" onClick={() => setGold((g) => Math.max(0, g - 210))}>
            −210 gold
          </HudButton>
          <HudButton size="sm" onClick={() => shake(undefined, 10)}>
            Shake screen
          </HudButton>
        </div>
        <PlayerPlate />
      </HudPanel>

      <HudPanel title="Marquee + LoadingMice" kicker="Ambient" tone="paper" accent="play" className={styles.wide} enter={4}>
        <Marquee
          items={[
            <span key="1">Bandit camp 3 lost 412 gold to a sneaky squad</span>,
            <span key="2">Your builder finished the trap upgrade</span>,
            <span key="3">Shutters are up: raiders can get in</span>,
            <span key="4">New league season starts tomorrow</span>,
          ]}
          label="Burrow news"
        />
        <div className={styles.row}>
          <span className={styles.inkBox}>
            <LoadingMice label="Digging to the raid" />
          </span>
          <LoadingMice label="Loading upgrades" tone="ink" size={100} />
          <HudButton variant="ops" onClick={() => setSheet(true)} icon={<InfoIcon />}>
            Open MenuSheet
          </HudButton>
          <HudButton variant="paper" href={menu ? '/dev/kit' : '/dev/kit?menu=1'}>
            {menu ? 'Immersive frame' : 'Menu frame'}
          </HudButton>
        </div>
      </HudPanel>
    </div>
  );

  return (
    <>
      <ScreenFrame
        title="HUD kit"
        kicker="Dev showcase"
        variant={menu ? 'menu' : 'immersive'}
        tabs={menu ? <HudTabs tabs={TABS} active={pageTab} onChange={setPageTab} idPrefix="kit-page" label="Kit sections" /> : undefined}
      >
        {menu ? <div {...tabPanelProps('kit-page', pageTab)}>{content}</div> : content}
      </ScreenFrame>
      <MenuSheet
        open={sheet}
        onClose={() => setSheet(false)}
        title="How it works"
        kicker="Squeakeasy"
        tabs={TABS}
        activeTab={tab}
        onTab={setTab}
        footer={
          <HudButton variant="play" onClick={() => setSheet(false)}>
            Got it
          </HudButton>
        }
      >
        <div className={styles.sheetBody}>
          <MascotMark size={72} />
          <p>
            Tab <b>{tab}</b>. Hide traps in your burrow, tuck your gold behind the back door, and raid rivals while they sleep. Every layout is
            encrypted.
          </p>
          <HudButton variant="ink">Focusable inside</HudButton>
        </div>
      </MenuSheet>
    </>
  );
}
