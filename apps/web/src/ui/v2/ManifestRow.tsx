'use client';
import type { ReactElement } from 'react';
import type { Manifest } from '@squeakeasy/rules/v2';
import type { PlacedKind, UiState } from '@/art/v2/contracts';
import { PieceChip } from './PieceChip';
import { manifestEntries } from './logic';
import styles from './uiKitV2.module.css';

export interface ManifestRowProps {
  manifest: Manifest;
  /** Show each kind's cost pips. */
  showCost?: boolean;
  /** List name for screen readers (default "Manifest"). */
  label?: string;
  /** Highlight one kind (e.g. the one a sniff asks about). */
  selected?: PlacedKind | null;
  /** Makes each tag a button. */
  onSelect?(kind: PlacedKind): void;
}

/** The public piece count of a sealed burrow, as a row of paper tags (zero counts left out). */
export function ManifestRow({ manifest, showCost, label = 'Manifest', selected, onSelect }: ManifestRowProps): ReactElement {
  const items = manifestEntries(manifest);
  if (items.length === 0) {
    return (
      <p className={styles.manifestEmpty}>
        <span className="sr-only">{label}: </span>Nothing rigged yet
      </p>
    );
  }
  return (
    <ul className={styles.manifest} aria-label={label}>
      {items.map(({ kind, count }) => {
        const state: UiState = selected === kind ? 'selected' : 'default';
        return (
          <li key={kind}>
            <PieceChip kind={kind} count={count} state={state} showCost={showCost} onSelect={onSelect} />
          </li>
        );
      })}
    </ul>
  );
}
