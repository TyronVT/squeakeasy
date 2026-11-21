import type { Container, Ticker } from 'pixi.js';
import type { ArtKit } from '@/art/ArtKit';

export interface GallerySettings {
  /** Read at action time: reduced-motion variants (SPEC §9.6). */
  reducedMotion: boolean;
}

export interface GalleryCtx {
  kit: ArtKit;
  ticker: Ticker;
  settings: Readonly<GallerySettings>;
}

export interface GalleryAction {
  /** Button label, e.g. "Trigger", "Open", "Pop up". */
  label: string;
  run(): void;
}

export interface GalleryItem {
  /** Placed with its origin at the slot's bottom-centre "ground" point (12 px above the slot bottom). */
  view: Container;
  actions?: GalleryAction[];
  /** Kill tweens / listeners. The gallery destroys `view` itself. */
  destroy?(): void;
}

export interface GalleryEntry {
  /** Unique, kebab-case: "mouse-leader", "trap-spike-triggered". */
  id: string;
  /** Section heading the card is grouped under. */
  section: string;
  label: string;
  /** Slot size in CSS px (default 160 x 140). */
  width?: number;
  height?: number;
  create(ctx: GalleryCtx): GalleryItem;
}

/** A character for the 32 px silhouette check (SPEC §7.3). Origin at the feet, ~UNIT tall at scale 1. */
export interface SilhouetteUnit {
  id: string;
  label: string;
  create(kit: ArtKit): Container;
}
