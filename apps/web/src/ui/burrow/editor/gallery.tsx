'use client';
// /dev/gallery cards for the /burrow piece editor (P4): the empty tag, the palette at each Trap
// kinds level, the rig kit with its budget preview, and the manifest slip. DOM only. Actions are
// static closures, so they drive a tiny module store read through useSyncExternalStore.
// Listed in /dev/gallery once `dev/gallery/registry.ts` adds `burrowEditorGalleryEntries` to `domGalleryEntries`.
import { useSyncExternalStore, type ReactElement } from 'react';
import { budgetFor, manifestOf, unlockedKinds, type Layout } from '@squeakeasy/rules/v2';
import type { DomGalleryEntry } from '@/dev/gallery/types';
import { EraserChip } from './EraserChip';
import { ManifestPreview } from './ManifestPreview';
import { PiecePalette } from './PiecePalette';
import { RigKit } from './RigKit';
import { EDITOR_TOOLS, layoutCost, pendingCost, placeAt, sealProblem, wrapNotes, type EditorTool } from './logic';
import styles from './editor.module.css';

const SECTION = 'Burrow editor (P4)';

interface DemoState {
  kinds: number;
  budgetLevel: number;
  tool: EditorTool;
  layout: Layout;
  /** Fork the "hover" preview is over, or null. */
  hoverCol: number | null;
  /** Last refusal, shown like the page's toast. */
  refused: string | null;
}

const BARE: Layout = { forks: Array.from({ length: 6 }, () => ({ kind: 'empty' as const, lane: 0 as const })), vault: 1 };

const SAMPLE: Layout = {
  forks: [
    { kind: 'spike', lane: 0 },
    { kind: 'grate', lane: 2 },
    { kind: 'empty', lane: 0 },
    { kind: 'guardFrost', lane: 3 },
    { kind: 'axe', lane: 1 },
    { kind: 'empty', lane: 0 },
  ],
  vault: 2,
};

const INITIAL: DemoState = { kinds: 3, budgetLevel: 0, tool: 'guardEmber', layout: SAMPLE, hoverCol: null, refused: null };

let demo: DemoState = INITIAL;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const get = () => demo;
function update(fn: (s: DemoState) => DemoState): void {
  demo = fn(demo);
  for (const l of listeners) l();
}
const useDemo = () => useSyncExternalStore(subscribe, get, get);

const limits = (s: DemoState) => ({ unlocked: unlockedKinds(s.kinds), budget: budgetFor(s.budgetLevel) });

/** Place the picked piece on the first fork it changes (cycling lanes), like a tap on the board. */
function placeNext(s: DemoState): DemoState {
  for (let col = 0; col < 6; col++) {
    for (let lane = 0; lane < 4; lane++) {
      const r = placeAt(s.layout, col, lane, s.tool, limits(s));
      if (!r.ok) return { ...s, refused: r.message };
      if (r.changed) return { ...s, layout: r.layout, refused: null };
    }
  }
  return s;
}

function EraserDemo(): ReactElement {
  const { tool } = useDemo();
  return (
    <div className={styles.demo}>
      <EraserChip selected={tool === 'empty'} onSelect={() => update((s) => ({ ...s, tool: s.tool === 'empty' ? 'spike' : 'empty' }))} />
    </div>
  );
}

function PaletteDemo(): ReactElement {
  const s = useDemo();
  return (
    <div className={styles.demo}>
      <PiecePalette tool={s.tool} unlocked={unlockedKinds(s.kinds)} onSelect={(t) => update((x) => ({ ...x, tool: t }))} />
    </div>
  );
}

function KitDemo(): ReactElement {
  const s = useDemo();
  const used = layoutCost(s.layout);
  return (
    <div className={`${styles.demo} ${styles.demoNarrow}`}>
      <RigKit
        tool={s.tool}
        unlocked={unlockedKinds(s.kinds)}
        onSelect={(t) => update((x) => ({ ...x, tool: t }))}
        used={used}
        total={budgetFor(s.budgetLevel)}
        pending={pendingCost(s.layout, s.tool, s.hoverCol)}
        wrapNotes={wrapNotes(s.layout)}
      />
      {s.refused ? <p className={styles.problem}>{s.refused}</p> : null}
    </div>
  );
}

function ManifestDemo(): ReactElement {
  const s = useDemo();
  const m = manifestOf(s.layout);
  return (
    <div className={`${styles.demo} ${styles.demoNarrow}`}>
      <ManifestPreview
        manifest={m}
        used={layoutCost(s.layout)}
        total={budgetFor(s.budgetLevel)}
        problem={sealProblem(s.layout, { kinds: s.kinds, budget: s.budgetLevel })}
      />
    </div>
  );
}

const cycleTool = (s: DemoState): DemoState => {
  const ix = EDITOR_TOOLS.indexOf(s.tool);
  return { ...s, tool: EDITOR_TOOLS[(ix + 1) % EDITOR_TOOLS.length]! };
};

export const burrowEditorGalleryEntries: readonly DomGalleryEntry[] = [
  {
    id: 'burrow-editor-eraser',
    section: SECTION,
    label: 'Clear fork tag · default / selected',
    width: 200,
    height: 90,
    render: () => <EraserDemo />,
    actions: [{ label: 'Toggle', run: () => update((s) => ({ ...s, tool: s.tool === 'empty' ? 'spike' : 'empty' })) }],
  },
  {
    id: 'burrow-editor-palette',
    section: SECTION,
    label: 'Piece palette · locked by Trap kinds level',
    width: 520,
    height: 220,
    render: () => <PaletteDemo />,
    actions: [
      { label: 'Kinds L0', run: () => update((s) => ({ ...s, kinds: 0 })) },
      { label: 'Kinds L1', run: () => update((s) => ({ ...s, kinds: 1 })) },
      { label: 'Kinds L2', run: () => update((s) => ({ ...s, kinds: 2 })) },
      { label: 'Kinds L3', run: () => update((s) => ({ ...s, kinds: 3 })) },
      { label: 'Next tool', run: () => update(cycleTool) },
    ],
  },
  {
    id: 'burrow-editor-kit',
    section: SECTION,
    label: 'Rig kit · budget preview, refusal, wrap hint',
    width: 400,
    height: 420,
    render: () => <KitDemo />,
    actions: [
      { label: 'Place', run: () => update(placeNext) },
      { label: 'Hover F3', run: () => update((s) => ({ ...s, hoverCol: s.hoverCol === 2 ? null : 2 })) },
      { label: 'Next tool', run: () => update(cycleTool) },
      { label: 'Clear all', run: () => update((s) => ({ ...s, layout: BARE, refused: null })) },
      { label: 'Reset', run: () => update(() => INITIAL) },
    ],
  },
  {
    id: 'burrow-editor-manifest',
    section: SECTION,
    label: 'Manifest slip · ok / problem',
    width: 400,
    height: 260,
    render: () => <ManifestDemo />,
    actions: [
      { label: 'Locked piece', run: () => update((s) => ({ ...s, kinds: 0 })) },
      { label: 'All unlocked', run: () => update((s) => ({ ...s, kinds: 3 })) },
      { label: 'Clear all', run: () => update((s) => ({ ...s, layout: BARE })) },
      { label: 'Reset', run: () => update(() => INITIAL) },
    ],
  },
];
