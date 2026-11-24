'use client';
// A small picture of what the next level brings, drawn with the P3 UI kit (PIVOT §4 pack E): the
// paper piece tags a `kinds` level adds to the rig kit, the element medals a `crew` level adds to the
// crew picker, the brass tacks a `budget` level presses into the strip, the whiskers a `nose` level
// grows. Decorative: the card's headline already says it in words.
import type { ReactElement } from 'react';
import { ELEMENT_LABEL } from '@/art/v2/contracts';
import { BudgetPips, ElementIcon, PieceChip, WhiskerCounter } from '@/ui/v2';
import type { UpgradePreviewData } from './effects';
import styles from './upgrades.module.css';

export function UpgradePreview({ data }: { data: UpgradePreviewData }): ReactElement {
  return (
    <div className={styles.preview} data-preview={data.kind} aria-hidden>
      <span className={styles.previewTag}>New</span>
      {data.kind === 'pieces'
        ? data.pieces.map((k) => <PieceChip key={k} kind={k} showCost />)
        : data.kind === 'elements'
          ? data.elements.map((e) => (
              <span key={e} className={styles.medal} data-element={e}>
                <ElementIcon element={e} size={26} />
                <span>{ELEMENT_LABEL[e]} mice</span>
              </span>
            ))
          : data.kind === 'budget'
            ? <BudgetPips used={data.from} total={data.to} pending={data.to - data.from} />
            : <WhiskerCounter have={data.from} max={data.to} />}
    </div>
  );
}
