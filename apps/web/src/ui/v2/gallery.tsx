'use client';
// Pack E (UI kit, DOM) gallery entries. Owned by pack E; listed in art/v2/gallery.ts.
// Every component in every state, with "▶" actions wired through a small module store
// (galleryStore.ts) and useSyncExternalStore, since gallery actions are static closures.
import { useSyncExternalStore, type ReactElement } from 'react';
import { ELEMENTS, LANES, PLACED_KINDS, type Lane } from '@squeakeasy/rules/v2';
import { ELEMENT_LABEL, type DomGalleryEntry, type GalleryPack, type ScoutHalf, type UiState } from '@/art/v2/contracts';
import { BudgetPips } from './BudgetPips';
import { CrewSlotCard } from './CrewSlotCard';
import { ElementIcon } from './ElementIcon';
import { ManifestRow } from './ManifestRow';
import { PieceChip } from './PieceChip';
import { ScoutPickerChip } from './ScoutPickerChip';
import { WhiskerCounter } from './WhiskerCounter';
import { DEMO_MANIFESTS, getDemo, reducers, subscribeDemo, updateDemo, type KitDemoState } from './galleryStore';
import styles from './uiKitV2.module.css';

const SECTION = 'UI kit v2';
const SLOTS = [0, 1, 2] as const;
const HALVES: readonly ScoutHalf[] = [0, 3];
const LANE_LIST = Array.from({ length: LANES }, (_, i) => i as Lane);

function useDemo(): KitDemoState {
  return useSyncExternalStore(subscribeDemo, getDemo, getDemo);
}

const act = (label: string, fn: (s: KitDemoState) => KitDemoState) => ({ label, run: () => updateDemo(fn) });
const replay = act('Replay', reducers.replay);

// ---------------------------------------------------------------------------------------------
// Demo components (hooks live here, never in `render`)
// ---------------------------------------------------------------------------------------------

function ElementIconsDemo(): ReactElement {
  const { iconSize } = useDemo();
  return (
    <div className={styles.demoRow}>
      {ELEMENTS.map((el) => (
        <span key={el} className={styles.demoCol}>
          <ElementIcon element={el} size={iconSize} />
          <span className={styles.demoCaption}>{ELEMENT_LABEL[el]}</span>
        </span>
      ))}
    </div>
  );
}

function PieceChipsDemo({ state }: { state: UiState }): ReactElement {
  const { pick, nonce } = useDemo();
  return (
    <div key={nonce} className={styles.demoRow}>
      {PLACED_KINDS.map((k) => (
        <PieceChip
          key={k}
          kind={k}
          showCost
          state={state === 'default' && pick === k ? 'selected' : state}
          onSelect={(kind) => updateDemo((s) => reducers.pickPiece(s, kind))}
        />
      ))}
    </div>
  );
}

function ManifestDemo(): ReactElement {
  const { manifestIx } = useDemo();
  return (
    <div className={styles.demoRow}>
      <ManifestRow manifest={DEMO_MANIFESTS[manifestIx]!} label="Manifest of the sample burrow" />
    </div>
  );
}

function BudgetDemo(): ReactElement {
  const { budgetUsed, budgetTotal, budgetPending } = useDemo();
  return <BudgetPips used={budgetUsed} total={budgetTotal} pending={budgetPending} />;
}

function WhiskersDemo(): ReactElement {
  const { whiskers, whiskerSpend } = useDemo();
  return <WhiskerCounter have={whiskers} max={3} spend={whiskerSpend} />;
}

const FIXED_CREW: Readonly<Record<Exclude<UiState, 'default'>, KitDemoState['crew']>> = {
  selected: ['iron', 'ember', 'plain'],
  locked: ['frost', 'iron', null],
};

function CrewSlotsDemo({ state }: { state: UiState }): ReactElement {
  const demo = useDemo();
  const crew = state === 'default' ? demo.crew : FIXED_CREW[state];
  return (
    <div key={demo.nonce} className={styles.demoRow}>
      {SLOTS.map((i) => (
        <CrewSlotCard
          key={i}
          index={i}
          element={crew[i]}
          state={state === 'default' && demo.slot === i ? 'selected' : state}
          onSelect={(slot) => updateDemo((s) => reducers.pickSlot(s, slot))}
        />
      ))}
    </div>
  );
}

function ScoutChipsDemo({ state }: { state: UiState }): ReactElement {
  const { scout, nonce } = useDemo();
  return (
    <div key={nonce} className={styles.demoRow}>
      {HALVES.flatMap((from) =>
        LANE_LIST.map((lane) => {
          const picked = scout != null && scout.lane === lane && scout.from === from;
          return (
            <ScoutPickerChip
              key={`${lane}-${from}`}
              lane={lane}
              from={from}
              state={state === 'default' && picked ? 'selected' : state}
              onSelect={(l, f) => updateDemo((s) => reducers.pickScout(s, l, f))}
            />
          );
        }),
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Entries
// ---------------------------------------------------------------------------------------------

const STATE_NOTE: Readonly<Record<UiState, string>> = {
  default: 'default, tap to pick',
  selected: 'selected',
  locked: 'locked, hover or focus for why',
};

function stateEntries(
  idBase: string,
  label: string,
  size: { width: number; height: number },
  Demo: (p: { state: UiState }) => ReactElement,
): DomGalleryEntry[] {
  return (['default', 'selected', 'locked'] as const).map((state) => ({
    id: `${idBase}-${state}`,
    section: SECTION,
    label: `${label} (${STATE_NOTE[state]})`,
    ...size,
    render: () => <Demo state={state} />,
    actions: state === 'default' ? [act('Clear pick', reducers.clearPick)] : [replay],
  }));
}

const domEntries: DomGalleryEntry[] = [
  {
    id: 'ui2-element-icons',
    section: SECTION,
    label: 'Element icons',
    width: 300,
    height: 110,
    render: () => <ElementIconsDemo />,
    actions: [act('Size 16 / 32 / 48', reducers.toggleIconSize)],
  },
  ...stateEntries('ui2-piece-chips', 'Piece chips', { width: 600, height: 190 }, PieceChipsDemo),
  {
    id: 'ui2-manifest-row',
    section: SECTION,
    label: 'Manifest row',
    width: 600,
    height: 130,
    render: () => <ManifestDemo />,
    actions: [act('Next manifest', reducers.nextManifest)],
  },
  {
    id: 'ui2-budget-pips',
    section: SECTION,
    label: 'Budget pips (used, hollow preview, overspend)',
    width: 380,
    height: 110,
    render: () => <BudgetDemo />,
    actions: [act('Add piece', reducers.addPiece), act('Preview guard', reducers.togglePreview), act('Clear', reducers.clearBudget)],
  },
  {
    id: 'ui2-whiskers',
    section: SECTION,
    label: 'Whisker counter (spend preview)',
    width: 260,
    height: 110,
    render: () => <WhiskersDemo />,
    actions: [act('Spend', reducers.spendWhiskers), act('Scout / vault question', reducers.toggleVault), act('Refill', reducers.refill)],
  },
  ...stateEntries('ui2-crew-slots', 'Crew slot cards', { width: 460, height: 250 }, CrewSlotsDemo).map((e) =>
    e.id.endsWith('-default') ? { ...e, actions: [act('Next element', reducers.nextElement), ...(e.actions ?? [])] } : e,
  ),
  ...stateEntries('ui2-scout-chips', 'Scout picker chips', { width: 560, height: 170 }, ScoutChipsDemo),
];

export const packE: GalleryPack = { id: 'E', entries: [], silhouetteUnits: [], domEntries };
