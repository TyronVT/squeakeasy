'use client';
// The rig kit's palette: a paper tag per piece (UI kit PieceChip, with its cost), locked tags for
// pieces the Trap kinds upgrade has not brought yet, and the empty tag that clears a fork.
import type { ReactElement } from 'react';
import { PLACED_KINDS, type PlacedKind } from '@squeakeasy/rules/v2';
import { PieceChip, pieceLockReason } from '@/ui/v2';
import { EraserChip } from './EraserChip';
import type { EditorTool } from './logic';
import styles from './editor.module.css';

export interface PiecePaletteProps {
  /** The picked tool. */
  tool: EditorTool;
  /** `PlayerState.unlockedKinds`. */
  unlocked: readonly PlacedKind[];
  onSelect(tool: EditorTool): void;
  className?: string;
}

export function PiecePalette({ tool, unlocked, onSelect, className }: PiecePaletteProps): ReactElement {
  return (
    <div className={[styles.palette, className].filter(Boolean).join(' ')} role="group" aria-label="Pieces" data-testid="piece-palette">
      {PLACED_KINDS.map((kind) => {
        const locked = !unlocked.includes(kind);
        return (
          <PieceChip
            key={kind}
            kind={kind}
            showCost
            state={locked ? 'locked' : tool === kind ? 'selected' : 'default'}
            lockedReason={pieceLockReason(kind)}
            onSelect={onSelect}
          />
        );
      })}
      <EraserChip selected={tool === 'empty'} onSelect={() => onSelect('empty')} />
    </div>
  );
}
