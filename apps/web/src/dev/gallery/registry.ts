import { mouseEntries, mouseSilhouetteUnits } from '@/art/gallery/mouse';
import { squadEntries, squadSilhouetteUnits } from '@/art/gallery/squad';
import { moleEntries, moleSilhouetteUnits } from '@/art/gallery/mole';
import { fxEntries, fxSilhouetteUnits } from '@/art/gallery/fx';
import { trapsEntries, trapsSilhouetteUnits } from '@/art/gallery/traps';
import { vaultEntries, vaultSilhouetteUnits } from '@/art/gallery/vault';
import { tilesEntries, tilesSilhouetteUnits } from '@/art/gallery/tiles';
import { replayEntries, replaySilhouetteUnits } from '@/art/gallery/replay';
import { fogEntries, fogSilhouetteUnits } from '@/art/gallery/fog';
import { juiceEntries, juiceSilhouetteUnits } from '@/art/gallery/juice';
import { v2GalleryPacks } from '@/art/v2/gallery';
import { burrowEditorGalleryEntries } from '@/ui/burrow/editor/gallery';
import { burrowSealGalleryEntries } from '@/ui/burrow/gallery';
import { p5GalleryEntries } from '@/ui/raid/gallery';
import { upgradesGalleryEntries } from '@/ui/upgrades/gallery';
import { kitGalleryEntries } from '@/ui/kit/gallery';
import type { DomGalleryEntry, GalleryEntry, SilhouetteUnit } from './types';

export const galleryEntries: GalleryEntry[] = [
  ...mouseEntries,
  ...squadEntries,
  ...moleEntries,
  ...fxEntries,
  ...trapsEntries,
  ...vaultEntries,
  ...tilesEntries,
  ...replayEntries,
  ...fogEntries,
  ...juiceEntries,
  // P3 asset packs A–F (docs/PIVOT.md §4), one module each.
  ...v2GalleryPacks.flatMap((p) => p.entries),
];

export const silhouetteUnits: SilhouetteUnit[] = [
  ...mouseSilhouetteUnits,
  ...squadSilhouetteUnits,
  ...moleSilhouetteUnits,
  ...fxSilhouetteUnits,
  ...trapsSilhouetteUnits,
  ...vaultSilhouetteUnits,
  ...tilesSilhouetteUnits,
  ...replaySilhouetteUnits,
  ...fogSilhouetteUnits,
  ...juiceSilhouetteUnits,
  ...v2GalleryPacks.flatMap((p) => p.silhouetteUnits),
];

/** DOM cards (UI kit, audio), rendered after the Pixi sections. */
export const domGalleryEntries: DomGalleryEntry[] = [
  ...v2GalleryPacks.flatMap((p) => p.domEntries),
  // P4 /burrow rig kit (clear-fork tag, palette, budget preview, refusal, manifest slip).
  ...burrowEditorGalleryEntries,
  // /burrow seal finale: the cipher shell closing over the board.
  ...burrowSealGalleryEntries,
  // P5 sniff panel and revenge slip.
  ...p5GalleryEntries,
  // P6 upgrade work orders (kinds, crew, budget, nose) with their UI-kit previews.
  ...upgradesGalleryEntries,
  // P7 shared kit states (ready, loading, not yet), no hatch fills.
  ...kitGalleryEntries,
];

/** Sections in first-seen order. */
export function sections<E extends { section: string }>(entries: readonly E[]): { name: string; entries: E[] }[] {
  const map = new Map<string, E[]>();
  for (const e of entries) {
    const list = map.get(e.section) ?? [];
    list.push(e);
    map.set(e.section, list);
  }
  return [...map].map(([name, list]) => ({ name, entries: list }));
}
