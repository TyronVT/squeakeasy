import type { PartDef } from '../ArtKit';
import { mouseParts } from './mouse';
import { moleParts } from './mole';
import { fxParts } from './fx';
import { trapsParts } from './traps';
import { vaultParts } from './vault';
import { tilesParts } from './tiles';
import { replayParts } from './replay';
import { fogParts } from './fog';
import { v2Parts } from '../v2/parts';

/** Every baked part in the game. ArtKit bakes this list once. */
export const allParts: readonly PartDef[] = [
  ...mouseParts,
  ...moleParts,
  ...fxParts,
  ...trapsParts,
  ...vaultParts,
  ...tilesParts,
  ...replayParts,
  ...fogParts,
  // P3 asset packs A–D (docs/PIVOT.md §4).
  ...v2Parts,
];
