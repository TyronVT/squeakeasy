'use client';
// /dev/gallery cards for P5 (PIVOT §2.5, §2.6): the /raid sniff panel and the defense report's
// revenge slip, each with play buttons. DOM only (the slip mounts pack D's stamp on its own tiny
// canvas). Actions are static closures, so they drive a module store read through useSyncExternalStore.
// Listed in /dev/gallery through `domGalleryEntries` in `dev/gallery/registry.ts`.
import { useSyncExternalStore, type ReactElement } from 'react';
import { answerSniff, emptyManifest, REVENGE_TTL_MIN, SNIFFS_PER_SEAL, sniffCost, WHISKERS_MAX, type Layout, type SniffQuestion } from '@squeakeasy/rules/v2';
import type { RevengeEntry, SniffRecord, TargetSummary } from '@/client/GameClient';
import type { DomGalleryEntry } from '@/dev/gallery/types';
import { RevengeSlip } from '@/ui/burrow/RevengeSlip';
import { SniffPanel } from './SniffPanel';

const SECTION = 'Sniff + revenge (P5)';

/** The sealed layout the demo panel answers from (a gallery stand-in for the contract). */
const SAMPLE: Layout = {
  forks: [
    { kind: 'spike', lane: 1 },
    { kind: 'grate', lane: 2 },
    { kind: 'empty', lane: 0 },
    { kind: 'guardFrost', lane: 3 },
    { kind: 'axe', lane: 1 },
    { kind: 'empty', lane: 0 },
  ],
  vault: 2,
};

const TARGET: TargetSummary = {
  id: 'gallery',
  name: 'nyx.eth',
  kind: 'rival',
  trophies: 160,
  manifest: { ...emptyManifest(), spike: 1, grate: 1, guardFrost: 1, axe: 1 },
  deckSize: 3,
  shieldUntil: 0,
  cleared: false,
  sniffsLeft: SNIFFS_PER_SEAL,
  sealedHandle: '0x5eed…f00d',
};

interface Demo {
  whiskers: number;
  spent: number;
  answers: SniffRecord[];
  /** Bumped to remount the slip (replays the stamp). */
  stampKey: number;
  status: RevengeEntry['status'];
}

const INITIAL: Demo = { whiskers: WHISKERS_MAX, spent: 0, answers: [], stampKey: 0, status: 'ready' };
let demo: Demo = INITIAL;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const get = () => demo;
function update(fn: (s: Demo) => Demo): void {
  demo = fn(demo);
  for (const l of listeners) l();
}
const useDemo = () => useSyncExternalStore(subscribe, get, get);

/** Answer a question from the sample layout, the way the contract would (minus the encryption). */
function answer(s: Demo, q: SniffQuestion): Demo {
  const cost = sniffCost(q);
  const record: SniffRecord = { question: q, answer: answerSniff(SAMPLE, q), at: 480 + s.answers.length };
  return { ...s, whiskers: Math.max(0, s.whiskers - cost), spent: s.spent + cost, answers: [...s.answers, record] };
}

function SniffDemo(): ReactElement {
  const s = useDemo();
  return (
    <div style={{ width: 420, maxWidth: '100%' }}>
      <SniffPanel
        target={{ ...TARGET, sniffsLeft: Math.max(0, SNIFFS_PER_SEAL - s.spent) }}
        whiskers={s.whiskers}
        whiskersMax={WHISKERS_MAX}
        whiskersNextIn={s.whiskers >= WHISKERS_MAX ? null : 200}
        answers={s.answers}
        onAsk={async (q) => {
          update((d) => answer(d, q));
          return demo.answers[demo.answers.length - 1]!;
        }}
      />
    </div>
  );
}

function RevengeDemo(): ReactElement {
  const s = useDemo();
  const entry: RevengeEntry = {
    raidId: `gallery-${s.stampKey}`,
    rivalId: 'p1',
    rivalName: 'nyx.eth',
    issuedAt: 480,
    expiresAt: 480 + REVENGE_TTL_MIN,
    usedAt: s.status === 'used' ? 900 : null,
    status: s.status,
    minutesLeft: s.status === 'ready' ? 1270 : 0,
  };
  return (
    <div style={{ width: 380, maxWidth: '100%' }}>
      <RevengeSlip key={entry.raidId} entry={entry} />
    </div>
  );
}

export const p5GalleryEntries: DomGalleryEntry[] = [
  {
    id: 'p5-sniff-panel',
    section: SECTION,
    label: 'Sniff panel (scouts, vault question, whiskers, answers)',
    width: 440,
    height: 720,
    render: () => <SniffDemo />,
    actions: [
      { label: 'Scout lane 2, F1–F3', run: () => update((d) => (d.spent < SNIFFS_PER_SEAL && d.whiskers > 0 ? answer(d, { family: 'scout', lane: 1, from: 0 }) : d)) },
      { label: 'Ask the vault', run: () => update((d) => (d.spent === 0 && d.whiskers >= 2 ? answer(d, { family: 'vaultUpper' }) : d)) },
      { label: 'Out of whiskers', run: () => update((d) => ({ ...d, whiskers: 0 })) },
      { label: 'Reset', run: () => update((d) => ({ ...INITIAL, stampKey: d.stampKey, status: d.status })) },
    ],
  },
  {
    id: 'p5-revenge-slip',
    section: SECTION,
    label: 'Revenge slip (stamp, countdown, used, gone cold)',
    width: 400,
    height: 220,
    render: () => <RevengeDemo />,
    actions: [
      { label: 'Stamp it', run: () => update((d) => ({ ...d, status: 'ready', stampKey: d.stampKey + 1 })) },
      { label: 'Used', run: () => update((d) => ({ ...d, status: 'used' })) },
      { label: 'Gone cold', run: () => update((d) => ({ ...d, status: 'expired' })) },
    ],
  },
];
