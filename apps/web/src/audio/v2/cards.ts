// Pack F: the data behind the "Audio v2" gallery cards. Runtime-pure (no React, no howler), so the
// unit tests can check it in node.
import { SFX_CUE, SFX_V2_NAMES, type SfxV2Name } from '@/art/v2/contracts';
import { SFX_BRIEF } from '@/audio/names';

/** Sounds that also get a "Play ×3 rising" button (each repeat a whole tone higher). */
export const RISING_SFX: readonly SfxV2Name[] = ['clang', 'sizzle'];

/** Gap between the rising repeats, in ms (a little shorter than the shortest of them, clang). */
export const RISING_GAP_MS = 240;

/** Playback rates for `count` repeats, each a whole tone (2 semitones) above the last. */
export function risingRates(count = 3, semitones = 2): number[] {
  return Array.from({ length: count }, (_, i) => 2 ** ((i * semitones) / 12));
}

export interface SfxV2Card {
  name: SfxV2Name;
  /** Gallery entry id: `sfx2-<name>`. */
  id: string;
  use: string;
  seconds: number;
  /** The `SFX_CUE` moments that play this sound (P4 wires them). */
  cues: string[];
  rising: boolean;
}

/** One card per `SFX_V2_NAMES` entry, in contract order. */
export const SFX_V2_CARDS: readonly SfxV2Card[] = SFX_V2_NAMES.map((name) => ({
  name,
  id: `sfx2-${name}`,
  use: SFX_BRIEF[name].use,
  seconds: SFX_BRIEF[name].seconds,
  cues: Object.entries(SFX_CUE)
    .filter(([, n]) => n === name)
    .map(([cue]) => cue),
  rising: RISING_SFX.includes(name),
}));
