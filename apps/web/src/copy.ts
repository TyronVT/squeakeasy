// Player-facing copy (SPEC §1.1 voice and glossary: burrow, fork, the back door, pantry, vault,
// crew, bandit camp, shutters; gold is always "gold").
import type { LoopPhase } from '@/client/GameClient';

export const TAGLINE = 'Raid burrows nobody can see into, not even us.';

export interface LoopNode {
  phase: LoopPhase;
  title: string;
  sub: string;
  href: string;
}

/** The home page loop ring, clockwise from the top (prototype NODES). */
export const LOOP_NODES: readonly LoopNode[] = [
  { phase: 'rig', title: 'Rig burrow', sub: '3 hidden layouts', href: '/burrow' },
  { phase: 'bank', title: 'Bank gold', sub: 'pantry ↔ vault', href: '/burrow' },
  { phase: 'raid', title: 'Raid', sub: 'route → 1 tx', href: '/raid' },
  { phase: 'replay', title: 'Replay', sub: '~30 s reveal', href: '/raid' },
  { phase: 'loot', title: 'Loot + stars', sub: 'trophies', href: '/raid' },
  { phase: 'upgrade', title: 'Upgrade', sub: 'timers', href: '/upgrades' },
];

export const LOOP_CORE = {
  title: 'While you’re offline',
  lines: ['rivals raid your sealed burrow', 'and the chain fights them for you,', 'then your shutters drop: free re-rig'],
  /** One sentence for the screen-reader list. */
  sentence: 'While you’re offline, rivals raid your sealed burrow and the chain fights them for you; then your shutters come down and re-rigging is free.',
} as const;

export const RHYTHM: readonly { badge: string; title: string; body: string }[] = [
  { badge: 'Every session', title: 'Minutes', body: 'Re-rig your layouts, bank gold, spend energy on raids, watch the replays.' },
  {
    badge: 'Every day',
    title: 'Come back',
    body: 'Gold piles up in your pantry on its own (no keeper transaction), energy refills, bandit camps re-roll with FHE.rand, upgrade timers land.',
  },
  {
    badge: 'Every week',
    title: 'Climb',
    body: 'Trophy leagues reset but burrows keep their levels. Stretch goal: a Bandit King burrow everyone raids, with only the total damage decrypted.',
  },
];

export type StepKind = 'enc' | 'pub' | 'two';
export const RAID_STEPS: readonly { kind: StepKind; title: string; body: string }[] = [
  { kind: 'enc', title: 'Encrypt the route on your device', body: '7 lane picks → one euint16 + an input proof' },
  { kind: 'pub', title: 'raid() checks in plaintext', body: 'energy, shutters, cooldown, trophy band' },
  { kind: 'enc', title: 'Fight the hidden layout', body: 'route vs the next layout: 6 forks + the back door, same cost every time' },
  { kind: 'enc', title: 'Move the loot', body: 'debit their pantry and vault, credit yours' },
  { kind: 'two', title: 'Replay through the ACL', body: 'only the raider and the defender can decrypt the outcome' },
  { kind: 'pub', title: 'Stars decrypted', body: 'they feed the trophy ledger; nothing else is revealed' },
];
export const STEP_BADGE: Record<StepKind, string> = { enc: 'Encrypted', pub: 'Public', two: 'Two wallets' };

export const WHY_FHE_LEDE =
  'A trap layout has to be all four at once. Commit-reveal breaks reuse, ZK needs the defender online to prove each hit, a VRF can’t hold a layout someone chose, and a game server sees every burrow.';
export const WHY_FHE: readonly { title: string; body: string }[] = [
  { title: 'Fixed before the raid', body: 'No moving traps after seeing the route.' },
  { title: 'Hidden from everyone', body: 'Raiders, the operator and chain observers.' },
  { title: 'Reused across raids', body: 'The same burrow faces many raiders.' },
  { title: 'Checked while you sleep', body: 'No defender online, no live prover.' },
];

/** /upgrades: what one level of each track does (prototype `eff`). */
export const UPGRADES_LEDE =
  'One builder, real timers. The cost comes out of your encrypted balance: the contract publicly decrypts a single “paid” bit, never the balance itself.';

export const LOG_LEDE = 'What a block explorer would show for each call, next to what stays encrypted.';

/* ---------- Home HUD (docs/ui-revision.md: Arknights-style home over the splash) ---------- */

/** The mascot's greeting in the speech bubble next to the player plate; picked by game state. */
export const HOME_GREETING = {
  loading: 'Lanterns on. Waking the crew…',
  fresh: 'Welcome home, boss! The crew dug all night. Rig the burrow before anyone peeks.',
  raided: (attacker: string) => `Boss! ${attacker} snuck in while you slept. The report is on your desk.`,
  building: 'Welcome back, boss. The builder is hammering away, mind the dust.',
  noEnergy: 'Crew is pooped, boss. Energy refills on its own: bank some gold meanwhile.',
  allDone: 'Every mission done, boss. Now go raid like you mean it.',
  idle: 'Welcome back, boss. Pickaxes sharp, traps hidden, nobody can see in.',
} as const;

/** Burrow news ticker: flavour lines between the live ones (never the TAGLINE: it is on screen once). */
export const HOME_NEWS_FLAVOUR: readonly string[] = [
  'Every layout is encrypted: not raiders, not the chain, not us.',
  'Bandit camps re-roll every day with FHE.rand',
  'One raid is one transaction: route in, loot out',
];

/** "How it works" overlay menu tabs. */
export const HOW_TABS = [
  { id: 'loop', label: 'Loop' },
  { id: 'rhythm', label: 'Rhythm' },
  { id: 'tx', label: 'One raid = one tx' },
  { id: 'fhe', label: 'Why FHE' },
] as const;
export type HowTab = (typeof HOW_TABS)[number]['id'];

export const HOME_INTRO =
  'Hide traps in your burrow, tuck your gold behind the back door, and send your crew to raid rivals while they sleep. Every layout is encrypted, so nobody peeks. Not raiders, not the chain, not us.';
