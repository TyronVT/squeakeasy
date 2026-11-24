// The tutorial's practice world. It never touches the GameClient: no wallet, no transactions, the
// same in mock and chain mode. Outcomes still come from the real rules (`resolveRaid`, `answerSniff`,
// `manifestOf`, `issueRevenge`), exactly like the replay scenarios, so the tutorial shows how the game
// really plays. Pure: no React, no Pixi.
//
// P6 (PIVOT §3.3 /tutorial): rules v2 all the way. Nyx stacks frost and posts a manifest; the player
// kits out an ember crew that counters it, sends one scout, and raids. Then they spend their rig
// budget on spikes and ember grates, and Nyx's mostly-frost crew walks into them while they sleep.
import { defenderTrophyDelta, SHIELD_MIN } from '@squeakeasy/rules';
import {
  answerSniff,
  budgetFor,
  budgetOf,
  DEFAULT_RULES,
  FORKS,
  GATE,
  issueRevenge,
  KIND_UNLOCKS,
  LANES,
  manifestOf,
  manifestProblem,
  pieceCount,
  resolveRaid,
  revengeExpiresAt,
  revengeMinutesLeft,
  revengeStatus,
  unlockedElements,
  unlockedKinds,
  UPGRADES,
  whiskerCap,
  type Crew,
  type Element,
  type ForkPiece,
  type Lane,
  type Layout,
  type Manifest,
  type PlacedKind,
  type Route,
  type SniffQuestion,
} from '@squeakeasy/rules/v2';
import type { DefenseReport, RaidResult, RevengeEntry, SniffRecord, TargetSummary } from '@/client/GameClient';
import { placeAt, type EditorTool } from '@/ui/burrow/editor/logic';

/** A brand-new burrow's upgrade levels (index 0 = "level 1" on /upgrades). */
export const LEVELS = { kinds: 0, crew: 0, budget: 0, nose: 0 } as const;
/** What a new player may place: spikes and ember grates. */
export const UNLOCKED_KINDS: readonly PlacedKind[] = unlockedKinds(LEVELS.kinds);
/** What a new player's crew may carry: plain and ember. */
export const CREW_ELEMENTS: readonly Element[] = unlockedElements(LEVELS.crew);
/** Rig points per layout at budget level 1. */
export const RIG_POINTS = budgetFor(LEVELS.budget);
/** Whiskers a new player starts with. */
export const WHISKERS = whiskerCap(LEVELS.nose);

/**
 * The sleeping rival. Fixed, so the tutorial is the same for everyone: Nyx stacks frost vents (plus
 * one spike nobody can counter) and posts that as the manifest. Where each piece sits stays sealed.
 */
const NYX_LAYOUT: Layout = {
  forks: [
    { kind: 'vent', lane: 1 },
    { kind: 'vent', lane: 3 },
    { kind: 'vent', lane: 1 },
    { kind: 'spike', lane: 0 },
    { kind: 'vent', lane: 2 },
    { kind: 'vent', lane: 3 },
  ],
  vault: 2,
};

export const RIVAL = {
  id: 'tutorial:nyx',
  name: 'Nyx',
  layout: NYX_LAYOUT,
  store: 1600,
  vault: 900,
  trophies: 140,
} as const;

/** Nyx's public manifest (what the target card shows). */
export const RIVAL_MANIFEST: Manifest = manifestOf(RIVAL.layout);

/** Nyx as the raid screens see a target: the manifest is public, the rest is sealed. */
export const RIVAL_TARGET: TargetSummary = {
  id: RIVAL.id,
  name: RIVAL.name,
  kind: 'rival',
  trophies: RIVAL.trophies,
  manifest: RIVAL_MANIFEST,
  deckSize: 1,
  shieldUntil: 0,
  cleared: false,
  sniffsLeft: 2,
  sealedHandle: '0x7e5f…a11',
};

/** Rig points Nyx's manifest spends. */
export const RIVAL_POINTS = budgetOf(RIVAL_MANIFEST);
/** Pieces in Nyx's manifest. */
export const RIVAL_PIECES = pieceCount(RIVAL_MANIFEST);

/** The element that counters Nyx's stack (ember melts frost, PIVOT §2.1). */
export const COUNTER_ELEMENT: Element = 'ember';
/** The crew the coach asks for. */
export const COUNTER_CREW: Crew = [COUNTER_ELEMENT, COUNTER_ELEMENT, COUNTER_ELEMENT];
/** A new player's crew before the lesson: three plain mice. */
export const START_CREW: Crew = ['plain', 'plain', 'plain'];

/** The crew step is done once every mouse carries the counter element. */
export function crewCounters(crew: Crew): boolean {
  return crew.every((e) => e === COUNTER_ELEMENT);
}

/** The one sniff of the lesson: a scout down lane 2 through F1–F3 (one whisker). */
export const SCOUT: Extract<SniffQuestion, { family: 'scout' }> = { family: 'scout', lane: 1, from: 0 };

/** The scout's answer, worked out on Nyx's sealed layout by the real rules. */
export function scoutNyx(at = 0): SniffRecord {
  return { question: SCOUT, answer: answerSniff(RIVAL.layout, SCOUT), at };
}

/**
 * The lane the coach's paw suggests at a fork: the scout's lane through the forks it walked (a
 * blocked fork there is most likely frost, which an ember crew walks straight through), else none.
 */
export function suggestedLane(col: number): Lane | null {
  return col >= SCOUT.from && col < SCOUT.from + 3 ? SCOUT.lane : null;
}

/** The player's raid on Nyx: the real rules on Nyx's fixed layout. */
export function raidNyx(route: Route, crew: Crew): RaidResult {
  const outcome = resolveRaid(route, crew, RIVAL.layout, RIVAL.store, RIVAL.vault, 'rival', DEFAULT_RULES);
  const loot = outcome.storeLoot + outcome.vaultLoot;
  return { route, crew, outcome, handles: {}, toStore: loot, toVault: 0 };
}

/** The new player's starting gold (matches a freshly registered burrow). */
export const START = { store: 600, vault: 400, trophies: 0 } as const;

/**
 * The upgrade the tutorial buys: Trap kinds, level 1 → 2, which brings the swinging axe. Practice
 * only (the build timer is sped up and nothing carries into the real game).
 */
export const TUTORIAL_UPGRADE = {
  key: 'kinds' as const,
  /** Level index before the build (0 = "level 1"). */
  level: 0,
  name: UPGRADES.kinds.name,
  cost: UPGRADES.kinds.cost(0),
  minutes: UPGRADES.kinds.minutes(0),
  unlocks: KIND_UNLOCKS[1] as readonly PlacedKind[],
};

/** Shutters after a defense (SPEC §1.1): the burrow can't be raided again for this long. */
export const SHUTTER_MINUTES = SHIELD_MIN;

// ---- Your burrow ----------------------------------------------------------------------------

/** A layout being rigged: one piece per fork (or empty), and the vault once it is hidden. */
export interface Draft {
  forks: ForkPiece[];
  vault: Lane | null;
}

export const EMPTY_DRAFT: Draft = { forks: Array.from({ length: FORKS }, () => ({ kind: 'empty', lane: 0 })), vault: null };

/** The draft as a layout (the vault parked on lane 0 until it is hidden): for the rules' counters. */
function asLayout(draft: Draft): Layout {
  return { forks: draft.forks, vault: draft.vault ?? 0 };
}

/** Public piece counts of the draft. */
export function draftManifest(draft: Draft): Manifest {
  return manifestOf(asLayout(draft));
}

/** Rig points the draft spends. */
export function draftCost(draft: Draft): number {
  return budgetOf(draftManifest(draft));
}

/** Forks holding a piece. */
export function piecesPlaced(draft: Draft): number {
  return draft.forks.filter((f) => f.kind !== 'empty').length;
}

/** The full layout once every fork holds a piece and the vault is hidden, else null. */
export function completeDraft(draft: Draft): Layout | null {
  if (draft.vault === null || piecesPlaced(draft) < FORKS) return null;
  return { forks: draft.forks.map((f) => ({ ...f })), vault: draft.vault };
}

/** Why the draft can't be sealed yet (the rules' plaintext checks first), or null when it can. */
export function draftProblem(draft: Draft): string | null {
  const rules = manifestProblem(draftManifest(draft), LEVELS);
  if (rules) return rules;
  const left = FORKS - piecesPlaced(draft);
  if (left > 0) return `${left} bare ${left === 1 ? 'fork' : 'forks'} left.`;
  if (draft.vault === null) return 'Hide the vault behind a back door.';
  return null;
}

export type DraftEdit = { ok: true; draft: Draft; changed: boolean } | { ok: false; message: string };

/** A tap on (col, lane) with `tool` picked, through the /burrow editor's rules (`placeAt`). */
export function placeInDraft(draft: Draft, col: number, lane: number, tool: EditorTool): DraftEdit {
  if (col === GATE) {
    const l = lane as Lane;
    return { ok: true, draft: { forks: draft.forks, vault: l }, changed: draft.vault !== l };
  }
  const r = placeAt(asLayout(draft), col, lane, tool, { unlocked: UNLOCKED_KINDS, budget: RIG_POINTS });
  if (!r.ok) return { ok: false, message: r.message };
  return { ok: true, draft: { forks: r.layout.forks, vault: draft.vault }, changed: r.changed };
}

/** Fill the bare forks with spikes on random lanes (the cheapest piece always fits). The vault stays the player's to hide. */
export function fillForks(draft: Draft, rand: () => number = Math.random): Draft {
  return {
    forks: draft.forks.map((f) => (f.kind === 'empty' ? { kind: 'spike', lane: Math.floor(rand() * LANES) as Lane } : { ...f })),
    vault: draft.vault,
  };
}

/** First bare fork, then the back door while the vault is unhidden; null when all are done. */
export function nextEmpty(draft: Draft): number | null {
  const i = draft.forks.findIndex((f) => f.kind === 'empty');
  if (i >= 0) return i;
  return draft.vault === null ? GATE : null;
}

// ---- Nyx strikes back -----------------------------------------------------------------------

/** Nyx's raiding crew: frost, iron, frost (Nyx loves frost; the iron mouse shrugs off ember grates). */
export const NYX_CREW: Crew = ['frost', 'iron', 'frost'];

/**
 * Nyx's counter-raid while you sleep: walks straight into your pieces (so the defense replay shows
 * them working) and would have picked the wrong back door. With every fork rigged from spikes and
 * ember grates, Nyx goes down by F3: a grate hits the frost leads twice as hard, the iron mouse
 * counters a grate at F2, and a spike always hits.
 */
export function counterRoute(layout: Layout): Route {
  return [...layout.forks.map((f) => f.lane), ((layout.vault + 1) % LANES) as Lane];
}

/** The revenge token Nyx's raid earns you (rules `issueRevenge`), as it stands at `now`. */
export function revengeFor(raidAt: number, now = raidAt): RevengeEntry {
  const raidId = 'tutorial:nyx-raid';
  const token = issueRevenge({ id: raidId, raider: RIVAL.id, defender: 'you', kind: 'rival', at: raidAt });
  if (!token) throw new Error('a rival raid always earns a revenge token');
  return {
    raidId,
    rivalId: RIVAL.id,
    rivalName: RIVAL.name,
    issuedAt: token.issuedAt,
    expiresAt: revengeExpiresAt(token),
    usedAt: token.usedAt,
    status: revengeStatus(token, now),
    minutesLeft: revengeMinutesLeft(token, now),
  };
}

/** The defense report for Nyx's counter-raid on your sealed `layout`, with your pantry and vault at that moment. */
export function counterRaid(layout: Layout, store: number, vault: number, at: number): DefenseReport {
  const route = counterRoute(layout);
  const outcome = resolveRaid(route, NYX_CREW, layout, store, vault, 'rival', DEFAULT_RULES);
  return {
    attacker: RIVAL.name,
    route,
    crew: NYX_CREW,
    layout,
    manifest: manifestOf(layout),
    slot: 0,
    autoFilled: false,
    outcome,
    at,
    trophyDelta: defenderTrophyDelta(outcome.stars),
    revenge: revengeFor(at),
  };
}

/** "4h", "1h 30m". */
export function hoursLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}
