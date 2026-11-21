import type { PartDef } from '../ArtKit';
import { mouseParts } from './mouse';
import { moleParts } from './mole';
import { fxParts } from './fx';
import { trapsParts } from './traps';
import { vaultParts } from './vault';
import { tilesParts } from './tiles';
import { replayParts } from './replay';
import { fogParts } from './fog';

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
];
