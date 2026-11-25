'use client';
// HUD settings disclosure: wallet (chain mode), theme, mock raid speed, reduced motion, graphics, sound, reset
// (with a confirm step; only when the client can reset).
// Restyled as a HUD panel (docs/ui-revision.md); names and behaviour unchanged.
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactElement } from 'react';
import { chainMode } from '@/client';
import { useGame, type GraphicsMode } from '@/store/useGame';
import { SoundControls } from '@/ui/audio/SoundControls';
import { shortAddress } from '@/ui/chain/format';
import { useClientCap } from '@/ui/chain/useClientCap';
import { GearIcon } from '@/ui/common';
import { HudButton } from '@/ui/kit/HudButton';
import { switchTheme, useResolvedTheme } from '@/ui/kit/theme';
import type { ThemeSetting } from '@/ui/kit/themeCore';
import { SettingMouse, type MouseKind } from './SettingMouse';
import styles from './hud.module.css';

interface TileProps {
  /** Radio group name. */
  group: string;
  checked: boolean;
  onChange(input: HTMLInputElement): void;
  /** Visible label. */
  title: string;
  /** Read after the title, not shown ("Auto" + " (match device)"). */
  titleMore?: string;
  hint: string;
  icon: ReactElement;
}

/**
 * One choice as a picture button: a mouse icon over its label. The real radio covers the tile
 * (invisible), so native arrow keys, `check()` and labels all still work. Its accessible name is the
 * title; the hint is its description (aria-describedby).
 */
function Tile({ group, checked, onChange, title, titleMore, hint, icon }: TileProps): ReactElement {
  const id = useId();
  return (
    <label className={styles.tile}>
      <input
        className={styles.tileInput}
        type="radio"
        name={group}
        checked={checked}
        onChange={(e) => onChange(e.target)}
        aria-labelledby={`${id}-t`}
        aria-describedby={`${id}-h`}
      />
      <span className={styles.tileFace}>
        <span className={styles.tileIcon} aria-hidden>
          {icon}
        </span>
        <b id={`${id}-t`}>
          {title}
          {titleMore ? <span className="sr-only">{titleMore}</span> : null}
        </b>
        <small id={`${id}-h`} className="sr-only">
          {hint}
        </small>
      </span>
    </label>
  );
}

interface Choice<V extends string> {
  value: V;
  title: string;
  titleMore?: string;
  hint: string;
  icon: MouseKind;
}

/** A row of picture buttons (one radio group) with the picked one's hint written underneath. */
function Tiles<V extends string>({
  group,
  value,
  choices,
  onPick,
}: {
  group: string;
  value: V;
  choices: readonly Choice<V>[];
  onPick(value: V, input: HTMLInputElement): void;
}): ReactElement {
  const picked = choices.find((c) => c.value === value);
  return (
    <>
      <div className={styles.tiles} data-cols={choices.length}>
        {choices.map((c) => (
          <Tile
            key={c.value}
            group={group}
            checked={c.value === value}
            onChange={(input) => onPick(c.value, input)}
            title={c.title}
            titleMore={c.titleMore}
            hint={c.hint}
            icon={<SettingMouse kind={c.icon} />}
          />
        ))}
      </div>
      {/* Each radio already carries its hint as its description. */}
      <p className={styles.tileHint} aria-hidden>
        {picked?.hint}
      </p>
    </>
  );
}

interface ToggleProps {
  checked: boolean;
  onChange(checked: boolean): void;
  title: string;
  hint: string;
  icon: ReactElement;
}

/** An on/off setting as one wide picture button (a checkbox underneath). */
function Toggle({ checked, onChange, title, hint, icon }: ToggleProps): ReactElement {
  const id = useId();
  return (
    <label className={`${styles.tile} ${styles.toggle}`}>
      <input
        className={styles.tileInput}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        aria-labelledby={`${id}-t`}
        aria-describedby={`${id}-h`}
      />
      <span className={styles.tileFace}>
        <span className={styles.tileIcon} aria-hidden>
          {icon}
        </span>
        <span className={styles.toggleText}>
          <b id={`${id}-t`}>{title}</b>
          <small id={`${id}-h`}>{hint}</small>
        </span>
        <span className={styles.toggleState} aria-hidden>
          {checked ? 'On' : 'Off'}
        </span>
      </span>
    </label>
  );
}

export function Settings(): ReactElement {
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const panelId = useId();
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const latency = useGame((s) => s.latency);
  const reduced = useGame((s) => s.reducedMotionSetting);
  const reducedOS = useGame((s) => s.reducedMotionOS);
  const graphics = useGame((s) => s.graphics);
  const lowPowerDetected = useGame((s) => s.lowPowerDetected);
  const busy = useGame((s) => s.busy);
  const theme = useGame((s) => s.theme);
  const painted = useResolvedTheme();
  const mock = chainMode() === 'mock';
  const canReset = useClientCap('reset');
  const chain = useGame((s) => s.chain);

  useEffect(() => {
    if (!open) {
      setConfirming(false);
      return;
    }
    const onDown = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // Capture phase + defaultPrevented: on phones this panel sits inside the HUD's "More" sheet,
        // and one Escape should close only the innermost layer.
        e.preventDefault();
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  // The dropdown hangs under the gear, which sits at different heights per screen (top bar, Home's
  // side cluster): cap it to the space actually left below it so every row can scroll into view.
  // Phones show it inline in the More sheet (position: static), which scrolls on its own.
  useLayoutEffect(() => {
    const el = panel.current;
    if (!open || !el) return;
    const fit = () => {
      el.style.maxHeight = '';
      if (getComputedStyle(el).position !== 'absolute') return;
      const room = window.innerHeight - 16;
      const cap = Math.max(200, Math.floor(room - el.getBoundingClientRect().top));
      el.style.maxHeight = `${cap}px`;
      // max-height excludes padding/border (and the drop-in animation offsets it): trim the rest.
      const over = el.getBoundingClientRect().bottom - room;
      if (over > 0) el.style.maxHeight = `${Math.max(200, cap - Math.ceil(over))}px`;
    };
    fit();
    // The drop-in animation scales the panel while it runs: fit again once it has landed.
    el.addEventListener('animationend', fit);
    window.addEventListener('resize', fit);
    return () => {
      el.removeEventListener('animationend', fit);
      window.removeEventListener('resize', fit);
    };
  }, [open]);

  return (
    <div className={styles.settings} ref={wrap}>
      <HudButton
        ref={button}
        size="sm"
        variant="ink"
        className={styles.gear}
        icon={<GearIcon size={22} />}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
      >
        <span className={styles.gearLabel}>Settings</span>
      </HudButton>
      <div ref={panel} id={panelId} className={styles.panel} hidden={!open} role="group" aria-label="Settings">
        <p className={styles.panelTitle} aria-hidden>
          Settings
        </p>
        <div className={styles.field}>
          <span className={styles.fieldTitle}>Tutorial</span>
          <HudButton size="sm" variant="paper" href="/tutorial" testId="settings-tutorial" onClick={() => setOpen(false)}>
            Replay Heist school
          </HudButton>
        </div>
        {chain?.status === 'ready' && chain.address ? (
          <div className={`${styles.field} ${styles.walletField}`} role="group" aria-labelledby={`${panelId}-wallet`}>
            <span id={`${panelId}-wallet`} className={styles.fieldTitle}>
              Wallet
            </span>
            <p>
              <code title={chain.address}>{shortAddress(chain.address)}</code> on <b>{chain.chainName}</b>
              {chain.name ? <> · {chain.name}</> : null}
            </p>
            <HudButton
              size="sm"
              variant="paper"
              sound="back"
              disabled={busy}
              onClick={async () => {
                setOpen(false);
                await useGame.getState().disconnectWallet();
              }}
            >
              Disconnect
            </HudButton>
          </div>
        ) : null}
        <fieldset className={styles.field}>
          <legend>Theme</legend>
          <Tiles<ThemeSetting>
            group={`${panelId}-theme`}
            value={theme}
            onPick={(value, input) => switchTheme(value, input)}
            choices={[
              { value: 'auto', title: 'Auto', titleMore: ' (match device)', hint: `Follows your device: ${painted} right now.`, icon: 'themeAuto' },
              { value: 'light', title: 'Light', hint: 'Daylight burrow.', icon: 'themeLight' },
              { value: 'dark', title: 'Dark', hint: 'Lantern-lit tunnels.', icon: 'themeDark' },
            ]}
          />
        </fieldset>
        {mock ? (
          <fieldset className={styles.field}>
            <legend>Raid speed (mock chain)</legend>
            <Tiles<typeof latency>
              group={`${panelId}-lat`}
              value={latency}
              onPick={(value) => useGame.getState().setLatency(value)}
              choices={[
                { value: 'fast', title: 'Fast', hint: '0.6 s per step.', icon: 'speedFast' },
                { value: 'sepolia', title: 'Like Sepolia', hint: 'About 12 s per step.', icon: 'speedSlow' },
              ]}
            />
          </fieldset>
        ) : null}
        <div className={styles.field}>
          <span className={styles.fieldTitle} aria-hidden>
            Motion
          </span>
          <Toggle
            checked={reduced}
            onChange={(on) => useGame.getState().setReducedMotion(on)}
            title="Reduce motion"
            hint={reducedOS ? 'Your system already asks for less motion.' : 'No shake or zooms.'}
            icon={<SettingMouse kind={reduced || reducedOS ? 'motionCalm' : 'motionFull'} />}
          />
        </div>
        <fieldset className={styles.field}>
          <legend>Graphics</legend>
          <Tiles<GraphicsMode>
            group={`${panelId}-gfx`}
            value={graphics}
            onPick={(value) => useGame.getState().setGraphics(value)}
            choices={[
              {
                value: 'auto',
                title: 'Auto',
                hint: lowPowerDetected ? 'Low power is on: frames were slow.' : 'Switches to low power if frames get slow.',
                icon: 'gfxAuto',
              },
              { value: 'full', title: 'Full', hint: 'Paper grain, every particle.', icon: 'gfxFull' },
              { value: 'low', title: 'Low power', hint: 'Fewer particles, lower resolution.', icon: 'gfxLow' },
            ]}
          />
        </fieldset>
        <div className={styles.field}>
          <span className={styles.fieldTitle}>Sound</span>
          <SoundControls />
        </div>
        {canReset ? (
          <div className={styles.field}>
            {confirming ? (
              <div className={styles.confirm} role="group" aria-label="Confirm reset">
                <p>Start over with a fresh burrow? Gold, layouts, upgrades and the log are wiped.</p>
                <div className={styles.confirmRow}>
                  <HudButton
                    size="sm"
                    variant="danger"
                    loading={busy}
                    onClick={async () => {
                      await useGame.getState().reset();
                      setOpen(false);
                      button.current?.focus();
                    }}
                  >
                    Yes, reset
                  </HudButton>
                  <HudButton size="sm" variant="paper" sound="back" onClick={() => setConfirming(false)}>
                    Keep playing
                  </HudButton>
                </div>
              </div>
            ) : (
              <HudButton size="sm" variant="paper" onClick={() => setConfirming(true)}>
                Reset game…
              </HudButton>
            )}
          </div>
        ) : null}
      </div>
      {/* The dossier's folder tab (shown only while the panel is open, see hud.module.css). */}
      <span className={styles.panelTab} aria-hidden />
    </div>
  );
}
