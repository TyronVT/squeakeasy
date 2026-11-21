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
import type { GalleryEntry, SilhouetteUnit } from './types';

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
];

/** Sections in first-seen order. */
export function sections(entries: readonly GalleryEntry[]): { name: string; entries: GalleryEntry[] }[] {
  const map = new Map<string, GalleryEntry[]>();
  for (const e of entries) {
    const list = map.get(e.section) ?? [];
    list.push(e);
    map.set(e.section, list);
  }
  return [...map].map(([name, list]) => ({ name, entries: list }));
}
