'use client';
// Gallery entries of the P3 asset packs (docs/PIVOT.md §4). Each pack owns its own module; this
// index only lists them, so packs never edit a shared file. `dev/gallery/registry.ts` reads it.
import type { GalleryPack } from './contracts';
import { packA } from './hazards/gallery';
import { packB } from './guards/gallery';
import { packC } from './crew/gallery';
import { packD } from './fx/gallery';
import { packE } from '@/ui/v2/gallery';
import { packF } from '@/audio/v2/gallery';

export const v2GalleryPacks: readonly GalleryPack[] = [packA, packB, packC, packD, packE, packF];
