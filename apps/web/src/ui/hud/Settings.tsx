'use client';
// HUD settings disclosure: wallet (chain mode), theme, mock raid speed, reduced motion, sound, reset
// (with a confirm step; only when the client can reset).
// Restyled as a HUD panel (docs/ui-revision.md); names and behaviour unchanged.
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactElement } from 'react';
import { chainMode } from '@/client';
import { useGame } from '@/store/useGame';
import { SoundControls } from '@/ui/audio/SoundControls';
import { shortAddress } from '@/ui/chain/format';
import { useClientCap } from '@/ui/chain/useClientCap';
import { GearIcon } from '@/ui/common';
import { HudButton } from '@/ui/kit/HudButton';
import { switchTheme, useResolvedTheme } from '@/ui/kit/theme';
import type { ThemeSetting } from '@/ui/kit/themeCore';
import styles from './hud.module.css';

interface OptionProps {
  type: 'radio' | 'checkbox';
  /** Radio group name. */
  group?: string;
  checked: boolean;
  onChange(checked: boolean, input: HTMLInputElement): void;
  title: string;
  hint: string;
  /** Hint on the same line as the title (the raid speed radios). */
  inline?: boolean;
}

/**
 * One settings choice. Its accessible name is just the title; the hint is its description
 * (aria-describedby), so "Wobbly hand-drawn lines" isn't also named "…reduced motion".
 */
function Option({ type, group, checked, onChange, title, hint, inline }: OptionProps): ReactElement {
  const id = useId();
  return (
    <label className={inline ? styles.radio : styles.check}>
      <input
        type={type}
        name={group}
        checked={checked}
        onChange={(e) => onChange(e.target.checked, e.target)}
        aria-labelledby={`${id}-t`}
        aria-describedby={`${id}-h`}
      />
      <span>
        <b id={`${id}-t`}>{title}</b>
        {inline ? ' ' : null}
        <small id={`${id}-h`}>{hint}</small>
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
  const wobble = useGame((s) => s.wobble);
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
          {(
            [
              ['auto', 'Auto (match device)', `Follows your device: ${painted} right now.`],
              ['light', 'Light', 'Daylight burrow.'],
              ['dark', 'Dark', 'Lantern-lit tunnels.'],
            ] as const satisfies readonly (readonly [ThemeSetting, string, string])[]
          ).map(([value, label, hint]) => (
            <Option
              key={value}
              type="radio"
              group={`${panelId}-theme`}
              checked={theme === value}
              onChange={(_, input) => switchTheme(value, input)}
              title={label}
              hint={hint}
            />
          ))}
        </fieldset>
        {mock ? (
          <fieldset className={styles.field}>
            <legend>Raid speed (mock chain)</legend>
            <Option
              type="radio"
              group={`${panelId}-lat`}
              inline
              checked={latency === 'fast'}
              onChange={() => useGame.getState().setLatency('fast')}
              title="Fast"
              hint="0.6 s per step"
            />
            <Option
              type="radio"
              group={`${panelId}-lat`}
              inline
              checked={latency === 'sepolia'}
              onChange={() => useGame.getState().setLatency('sepolia')}
              title="Like Sepolia"
              hint="about 12 s per step"
            />
          </fieldset>
        ) : null}
        <div className={styles.field}>
          <Option
            type="checkbox"
            checked={reduced}
            onChange={(on) => useGame.getState().setReducedMotion(on)}
            title="Reduce motion"
            hint={reducedOS ? 'Your system already asks for less motion.' : 'No shake, zooms or wobble.'}
          />
        </div>
        <fieldset className={styles.field}>
          <legend>Graphics</legend>
          {(
            [
              ['auto', 'Auto', 'Switches to low power if frames get slow.'],
              ['full', 'Full', 'Wobbly lines, paper grain, every particle.'],
              ['low', 'Low power', 'Plain lines, fewer particles, lower resolution.'],
            ] as const
          ).map(([value, label, hint]) => (
            <Option
              key={value}
              type="radio"
              group={`${panelId}-gfx`}
              checked={graphics === value}
              onChange={() => useGame.getState().setGraphics(value)}
              title={label}
              hint={value === 'auto' && lowPowerDetected ? 'Low power is on: frames were slow.' : hint}
            />
          ))}
        </fieldset>
        <div className={styles.field}>
          <Option
            type="checkbox"
            checked={wobble}
            onChange={(on) => useGame.getState().setWobble(on)}
            title="Wobbly hand-drawn lines"
            hint="Off in low power and reduced motion."
          />
        </div>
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
