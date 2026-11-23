'use client';
// What rivals will read when this layout is sealed (PIVOT §2.3): the manifest as paper tags on a
// pinned shipping slip, the points it spends, and the reason a seal is refused, if any.
import type { ReactElement } from 'react';
import type { Manifest } from '@squeakeasy/rules/v2';
import { ManifestRow, manifestSummary } from '@/ui/v2';
import styles from './editor.module.css';

export interface ManifestPreviewProps {
  manifest: Manifest;
  /** Rig points it spends and the budget (from the rules). */
  used: number;
  total: number;
  /** `manifestProblem(...)`: why it cannot be sealed, or null. */
  problem: string | null;
  /** Chain observer view: the manifest is public, so it stays readable. */
  observer?: boolean;
  className?: string;
}

export function ManifestPreview({ manifest, used, total, problem, observer, className }: ManifestPreviewProps): ReactElement {
  return (
    <section className={[styles.slip, className].filter(Boolean).join(' ')} aria-labelledby="manifest-heading" data-testid="manifest-preview">
      <span className={styles.slipTack} aria-hidden />
      <h2 id="manifest-heading" className={styles.slipTitle}>
        Manifest
      </h2>
      <p className={styles.slipLede}>
        {observer ? 'Public: what every rival reads.' : 'Rivals read this list when you seal. Never where.'}
      </p>
      <ManifestRow manifest={manifest} showCost label="Manifest preview" />
      <p className={styles.slipSum} data-testid="manifest-text">
        {manifestSummary(manifest)} · {used} of {total} points
      </p>
      {problem ? (
        <p className={styles.problem} data-testid="seal-problem">
          {problem}
        </p>
      ) : null}
    </section>
  );
}
