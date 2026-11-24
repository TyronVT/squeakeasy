'use client';
// Pack F (audio, DOM play buttons) gallery entries. Owned by pack F; listed in art/v2/gallery.ts.
// One card per new sound. Audio unlocks on the first pointer / key gesture on the page (sfx.ts), so
// a Play pressed before that is dropped silently; the card says so until the sound is awake.
import { useEffect, useSyncExternalStore } from 'react';
import type { DomGalleryEntry, GalleryPack } from '@/art/v2/contracts';
import { sfx } from '@/audio/sfx';
import type { GalleryAction } from '@/dev/gallery/types';
import { RISING_GAP_MS, SFX_V2_CARDS, risingRates, type SfxV2Card } from './cards';

const SECTION = 'Audio v2';

const subscribe = (fn: () => void) => sfx.subscribe(fn);
const isUnlocked = () => sfx.unlocked;
const serverUnlocked = () => false;

function SfxCardView({ card }: { card: SfxV2Card }) {
  // Idempotent: the first card to mount starts listening for the unlocking gesture.
  useEffect(() => {
    sfx.init();
  }, []);
  const awake = useSyncExternalStore(subscribe, isUnlocked, serverUnlocked);
  return (
    <div
      data-sfx={card.name}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        padding: '6px 8px',
        width: '100%',
        color: 'var(--ui-ink)',
        fontSize: '0.75rem',
        lineHeight: 1.3,
        textAlign: 'left',
      }}
    >
      <span style={{ display: 'flex', justifyContent: 'space-between', gap: 6, fontWeight: 700, fontSize: '0.85rem' }}>
        <code>{card.name}</code>
        <span>{card.seconds.toFixed(2)} s</span>
      </span>
      <span>{card.use}</span>
      {card.cues.length > 0 && <span style={{ color: 'var(--ink-soft)' }}>for: {card.cues.join(', ')}</span>}
      <span style={{ color: 'var(--ink-soft)', fontStyle: 'italic' }}>{awake ? 'sound awake' : 'click or press a key to wake the sound'}</span>
    </div>
  );
}

function playRising(card: SfxV2Card): void {
  risingRates(3).forEach((rate, i) => {
    setTimeout(() => sfx.play(card.name, { rate }), i * RISING_GAP_MS);
  });
}

function actionsFor(card: SfxV2Card): GalleryAction[] {
  const actions: GalleryAction[] = [{ label: 'Play', run: () => sfx.play(card.name) }];
  if (card.rising) actions.push({ label: 'Play ×3 rising', run: () => playRising(card) });
  return actions;
}

export const sfxV2DomEntries: readonly DomGalleryEntry[] = SFX_V2_CARDS.map((card) => ({
  id: card.id,
  section: SECTION,
  label: card.name,
  width: 200,
  height: 130,
  render: () => <SfxCardView card={card} />,
  actions: actionsFor(card),
}));

export const packF: GalleryPack = { id: 'F', entries: [], silhouetteUnits: [], domEntries: sfxV2DomEntries };
