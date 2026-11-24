// Baked parts of the P3 asset packs (docs/PIVOT.md §4). Each pack owns its own module; this index
// only lists them, so packs never edit a shared file. `art/parts/index.ts` appends `v2Parts`.
import type { PartDef } from '@/art/ArtKit';
import { packAParts } from './hazards/parts';
import { packBParts } from './guards/parts';
import { packCParts } from './crew/parts';
import { packDParts } from './fx/parts';

export const v2Parts: readonly PartDef[] = [...packAParts, ...packBParts, ...packCParts, ...packDParts];
