// UI kit v2 (docs/PIVOT.md §4, pack E): DOM controls for elements, pieces, budget, whiskers, crew and scouts.
export { ElementIcon } from './ElementIcon';
export { PieceChip, CostPips, type PieceChipExtraProps } from './PieceChip';
export { ManifestRow, type ManifestRowProps } from './ManifestRow';
export { BudgetPips } from './BudgetPips';
export { WhiskerCounter } from './WhiskerCounter';
export { CrewSlotCard, type CrewSlotCardExtraProps } from './CrewSlotCard';
export { ScoutPickerChip, type ScoutPickerChipExtraProps } from './ScoutPickerChip';
export { PieceGlyph, PawGlyph, KnotGlyph, TackGlyph } from './glyphs';
export * from './logic';
export type {
  BudgetPipsProps,
  CrewSlotCardProps,
  ElementIconProps,
  PieceChipProps,
  ScoutPickerChipProps,
  UiState,
  WhiskerCounterProps,
} from '@/art/v2/contracts';
