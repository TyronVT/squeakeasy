'use client';
// /dev/gallery cards for P5 (PIVOT §2.5, §2.6): the /raid sniff panel and the defense report's
// revenge slip, each with play buttons. DOM only (the slip mounts pack D's stamp on its own tiny
// canvas). Actions are static closures, so they drive a module store read through useSyncExternalStore.
// Listed in /dev/gallery through `domGalleryEntries` in `dev/gallery/registry.ts`.
import { useSyncExternalStore, type ReactElement } from 'react';
import { answerSniff, emptyManifest, REVENGE_TTL_MIN, SNIFFS_PER_SEAL, sniffCost, WHISKERS_MAX, type Layout, type SniffQuestion } from '@squeakeasy/rules/v2';
import type { PlayerState, RevengeEntry, SniffOnYou, SniffRecord, TargetSummary } from '@/client/GameClient';
import type { DomGalleryEntry } from '@/dev/gallery/types';
import { RevengeSlip } from '@/ui/burrow/RevengeSlip';
import { SniffedNote } from '@/ui/burrow/SniffedNote';
import { SniffPanel } from './SniffPanel';
import { sniffClosedReason } from './sniffCopy';
import { TargetList } from './TargetList';
import styles from './raid.module.css';

const SECTION = 'Sniff + revenge (P5)';
const SECTION_P7 = 'Sniff + revenge, freeze calls (P7)';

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
  /** P7 cards: rivals' sniffs on you, the target card's grudge and shutters, the closed sniff note. */
  sniffedBy: SniffOnYou[];
  grudge: boolean;
  shuttered: boolean;
  closed: 'camp' | 'shutters';
}

const INITIAL: Demo = {
  whiskers: WHISKERS_MAX,
  spent: 0,
  answers: [],
  stampKey: 0,
  status: 'ready',
  sniffedBy: [],
  grudge: true,
  shuttered: true,
  closed: 'shutters',
};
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

/** Gallery clock: Day 1 · 14:00. */
const NOW = 840;

function sniffOnYou(s: Demo, question: SniffQuestion): Demo {
  const at = NOW - 10 + s.sniffedBy.length;
  return { ...s, sniffedBy: [{ byId: 'p1', byName: 'nyx.eth', question, at, slot: 0 }, ...s.sniffedBy].slice(0, 5) };
}

function SniffedDemo(): ReactElement {
  const s = useDemo();
  return (
    <div style={{ width: 360, maxWidth: '100%' }}>
      {s.sniffedBy.length ? <SniffedNote sniffs={s.sniffedBy} enter={false} /> : <p>Nobody has sniffed you lately. Press a button.</p>}
    </div>
  );
}

function grudgeEntry(): RevengeEntry {
  return { raidId: 'gallery-card', rivalId: TARGET.id, rivalName: TARGET.name, issuedAt: 480, expiresAt: 480 + REVENGE_TTL_MIN, usedAt: null, status: 'ready', minutesLeft: 1080 };
}

function CardDemo(): ReactElement {
  const s = useDemo();
  const state = { trophies: 150, energy: 3, now: NOW, revenge: s.grudge ? [grudgeEntry()] : [] } as unknown as PlayerState;
  const target: TargetSummary = { ...TARGET, shieldUntil: s.shuttered ? NOW + 200 : 0 };
  return (
    <div style={{ width: 340, maxWidth: '100%' }}>
      <TargetList state={state} targets={[target]} intel={new Set()} busy={false} onRaid={() => undefined} onRevenge={() => undefined} />
    </div>
  );
}

function ClosedDemo(): ReactElement {
  const s = useDemo();
  const target: TargetSummary = s.closed === 'camp' ? { ...TARGET, kind: 'camp', sniffable: false } : { ...TARGET, shieldUntil: NOW + 225 };
  return (
    <div style={{ width: 380, maxWidth: '100%' }}>
      <p className={styles.sniffClosed}>{sniffClosedReason(target, NOW)}</p>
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
  {
    id: 'p7-sniffed-note',
    section: SECTION_P7,
    label: '"Noses at your door" on /burrow (rivals’ sniffs on you)',
    width: 380,
    height: 340,
    render: () => <SniffedDemo />,
    actions: [
      { label: 'Rival scouts', run: () => update((d) => sniffOnYou(d, { family: 'scout', lane: 2, from: 3 })) },
      { label: 'Rival asks the vault', run: () => update((d) => sniffOnYou(d, { family: 'vaultUpper' })) },
      { label: 'Clear', run: () => update((d) => ({ ...d, sniffedBy: [] })) },
    ],
  },
  {
    id: 'p7-target-revenge',
    section: SECTION_P7,
    label: 'Rival card with a grudge (revenge from /raid)',
    width: 360,
    height: 760,
    render: () => <CardDemo />,
    actions: [
      { label: 'Grudge on / off', run: () => update((d) => ({ ...d, grudge: !d.grudge })) },
      { label: 'Shutters on / off', run: () => update((d) => ({ ...d, shuttered: !d.shuttered })) },
    ],
  },
  {
    id: 'p7-sniff-closed',
    section: SECTION_P7,
    label: 'No sniffing here (camp, shutters down)',
    width: 400,
    height: 120,
    render: () => <ClosedDemo />,
    actions: [
      { label: 'Shutters down', run: () => update((d) => ({ ...d, closed: 'shutters' })) },
      { label: 'Camp', run: () => update((d) => ({ ...d, closed: 'camp' })) },
    ],
  },
];
