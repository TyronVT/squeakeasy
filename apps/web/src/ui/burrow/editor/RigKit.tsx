'use client';
// The rig kit (PIVOT §2.2): a wooden tray holding the piece palette, the budget strip (used points,
// plus a hollow preview of what the picked piece would add) and a one-line hint. Counts come from
// the rules (`budgetOf(manifestOf(draft))`); this only shows them.
import type { ReactElement } from 'react';
import type { PlacedKind } from '@squeakeasy/rules/v2';
import { BudgetPips } from '@/ui/v2';
import { PiecePalette } from './PiecePalette';
import { toolHint, type EditorTool } from './logic';
import styles from './editor.module.css';

export interface RigKitProps {
  tool: EditorTool;
  unlocked: readonly PlacedKind[];
  onSelect(tool: EditorTool): void;
  /** Rig points the draft spends. */
  used: number;
  /** `PlayerState.rigBudget`. */
  total: number;
  /** Points the picked piece would add (`pendingCost`). */
  pending: number;
  /** Guards that wrap from lane 4 to lane 1 (`wrapNotes`). */
  wrapNotes?: readonly string[];
  /** Layout: `rail` (wide screens) or `strip` (sticky over the stage on phones). */
  variant?: 'rail' | 'strip';
  className?: string;
}

export function RigKit({ tool, unlocked, onSelect, used, total, pending, wrapNotes = [], variant = 'rail', className }: RigKitProps): ReactElement {
  return (
    <section
      className={[styles.kit, className].filter(Boolean).join(' ')}
      data-variant={variant}
      aria-labelledby="rig-kit-heading"
      data-testid="rig-kit"
    >
      <div className={styles.kitHead}>
        <h2 id="rig-kit-heading" className={styles.kitTitle}>
          Rig kit
        </h2>
        <span data-testid="budget-pips">
          <BudgetPips used={used} total={total} pending={pending} />
        </span>
      </div>
      <PiecePalette tool={tool} unlocked={unlocked} onSelect={onSelect} className={styles.kitPalette} />
      <p className={styles.hint} data-testid="tool-hint">
        {toolHint(tool)}
      </p>
      {wrapNotes.length > 0 ? (
        <ul className={styles.wraps} aria-label="Guards that wrap round" data-testid="wrap-notes">
          {wrapNotes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
