'use client';
// /dev/gallery cards for the shared kit's three button states (P7 freeze polish): ready, loading
// (sunk face, ink wash, ink dots) and "not yet" (flattened, dimmed, pencilled dashed edge). No hatch
// fills anywhere (CLAUDE.md). "Next state" steps every card; listed through `domGalleryEntries`.
import { useSyncExternalStore, type ReactElement } from 'react';
import type { DomGalleryEntry } from '@/dev/gallery/types';
import { MOUSE_KINDS, SettingMouse } from '@/ui/hud/SettingMouse';
import { HudButton, type ButtonVariant } from './HudButton';
import { HudTile } from './HudTile';
import { InkDots } from './InkDots';

const SECTION = 'UI kit states (P7)';
const STATES = ['ready', 'loading', 'not yet'] as const;
type KitState = (typeof STATES)[number];

let state: KitState = 'ready';
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const get = () => state;
function step(): void {
  state = STATES[(STATES.indexOf(state) + 1) % STATES.length]!;
  for (const fn of listeners) fn();
}
function reset(): void {
  state = 'ready';
  for (const fn of listeners) fn();
}

function Buttons({ variants }: { variants: readonly ButtonVariant[] }): ReactElement {
  const s = useSyncExternalStore(subscribe, get, get);
  return (
    <div style={{ display: 'grid', gap: 10, justifyItems: 'center' }}>
      {variants.map((v) => (
        <HudButton key={v} variant={v} size="sm" sound={false} loading={s === 'loading'} disabled={s === 'not yet'}>
          {v}: {s}
        </HudButton>
      ))}
    </div>
  );
}

function Tile(): ReactElement {
  const s = useSyncExternalStore(subscribe, get, get);
  return (
    <div style={{ width: 260 }}>
      <HudTile label="Raid" sub={s} variant="play" size="sm" sound={false} loading={s === 'loading' ? 'Sniffing' : false} disabled={s === 'not yet'} />
    </div>
  );
}

/** Every Settings picture-button mouse, on the paper they sit on. */
function SettingMice(): ReactElement {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, auto)', gap: 10, padding: 10, borderRadius: 8, background: 'var(--ui-paper)' }}>
      {MOUSE_KINDS.map((k) => (
        <span key={k} title={k}>
          <SettingMouse kind={k} size={40} />
        </span>
      ))}
    </div>
  );
}

const actions = [
  { label: 'Next state', run: step },
  { label: 'Back to ready', run: reset },
];

export const kitGalleryEntries: DomGalleryEntry[] = [
  { id: 'kit-buttons-light', section: SECTION, label: 'Buttons: paper, play, ink', width: 220, height: 190, render: () => <Buttons variants={['paper', 'play', 'ink']} />, actions },
  { id: 'kit-buttons-dark', section: SECTION, label: 'Buttons: ops, danger, ghost', width: 220, height: 190, render: () => <Buttons variants={['ops', 'danger', 'ghost']} />, actions },
  { id: 'kit-tile', section: SECTION, label: 'Tile: ready, loading, not yet', width: 280, height: 110, render: () => <Tile />, actions },
  { id: 'kit-setting-mice', section: SECTION, label: 'Settings mice: theme, speed, motion, graphics', width: 360, height: 130, render: () => <SettingMice /> },
  { id: 'kit-ink-dots', section: SECTION, label: 'Ink dots (busy mark)', width: 120, height: 60, render: () => <InkDots size={24} /> },
];
