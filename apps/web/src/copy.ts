// Player-facing copy (voice and glossary: burrow, fork, the back door, pantry, vault,
// crew, bandit camp, shutters; gold is always "gold").
import type { LoopPhase } from '@/client/GameClient';

export const TAGLINE = 'Raid burrows nobody can see into, not even us.';
/** Shown on home and on the connect-wallet screen. */
export const DISCLAIMER = 'This project is not audited, endorsed or operated by Zama. Use at your own risk.';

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
  { phase: 'raid', title: 'Raid', sub: 'crew + route', href: '/raid' },
  { phase: 'replay', title: 'Replay', sub: '~30 s reveal', href: '/raid' },
  { phase: 'loot', title: 'Loot + stars', sub: 'trophies', href: '/raid' },
  { phase: 'upgrade', title: 'Upgrade', sub: 'timers', href: '/upgrades' },
];

export const LOOP_CORE = {
  title: 'While you’re offline',
  lines: ['rivals raid your sealed burrow', 'and your traps fight them off,', 'then your shutters drop: free re-rig'],
  /** One sentence for the screen-reader list. */
  sentence: 'While you’re offline, rivals raid your sealed burrow and your traps fight them off; then your shutters come down and re-rigging is free.',
} as const;

/** `info` holds the technical side for the card's [i] button. */
export const RHYTHM: readonly { badge: string; title: string; body: string; info?: string }[] = [
  { badge: 'Every session', title: 'Minutes', body: 'Re-rig your layouts, bank gold, spend energy on raids, watch the replays.' },
  {
    badge: 'Every day',
    title: 'Come back',
    body: 'Gold piles up in your pantry on its own, energy refills, new bandit camps move in and upgrade timers finish.',
    info: 'Nobody sends a transaction for this: the contract works out your gold and energy the next time you play. Bandit camp layouts are rolled with FHE.rand, so nobody knows them in advance.',
  },
  {
    badge: 'Every week',
    title: 'Climb',
    body: 'Trophy leagues reset, but burrows keep their levels. Coming later: a Bandit King burrow that everyone raids together.',
    info: 'Stretch goal. Only the Bandit King’s total damage would ever be decrypted.',
  },
];

/* ---------- "Why you're safe" tab: game terms up front, the FHE detail behind [i] ---------- */

export const SAFE_LEDE =
  'Your burrow is yours to defend. Rivals can raid it whenever your shutters are up, but they go in blind and only find your traps by walking into them.';

/** What happens inside one raid, for the heading's [i]. */
export const SAFE_RAID_STEPS: readonly string[] = [
  'Your 7 lane picks and your crew are encrypted on your device into one euint32 with an input proof.',
  'raid() checks energy, shutters, cooldown and trophy band in plaintext.',
  'The contract fights the encrypted route against the next encrypted layout: 6 forks and the back door, at the same cost whatever happens.',
  'Loot moves between the encrypted pantries and vaults.',
  'Only the raider and the defender can decrypt the outcome for their replays.',
  'The stars are publicly decrypted for the trophy ledger. Nothing else is revealed.',
];

export const SAFE_POINTS: readonly { title: string; body: string; info: string }[] = [
  {
    title: 'Traps are locked in',
    body: 'A sealed layout can’t change during a raid. Nobody gets to move traps after seeing a route.',
    info: 'The layout is stored on chain before the raid starts, and the raid is fought against that stored value.',
  },
  {
    title: 'Nobody sees your layout',
    body: 'Rivals go in blind. Their crew learns only the lanes it walks, and a sniff answers one small question, for the sniffer alone.',
    info: 'Layouts are encrypted with FHE and only your wallet can decrypt them. Raiders, chain observers and the game’s developers can’t read them. A sniff’s question is public; its answer is decrypted for the asker only.',
  },
  {
    title: 'Layouts keep working',
    body: 'The same burrow defends raid after raid. Your layouts take turns, so what raiders learn goes stale.',
    info: 'This is why commit-reveal doesn’t fit: revealing a layout after one raid would burn it.',
  },
  {
    title: 'Your traps fight while you sleep',
    body: 'You don’t have to be online. Raids on your burrow play out on their own and you get a report.',
    info: 'The contract resolves the raid inside the raider’s transaction. A ZK design would need you online to prove each hit, a VRF can’t hold a layout you chose, and a game server would see every burrow.',
  },
];

/** /upgrades: what one level of each track does (prototype `eff`). */
export const UPGRADES_LEDE =
  'Your builder works on one upgrade at a time, and each takes 1 to 8 hours of game time. Rivals can’t see how much gold you have, even when you pay.';
export const UPGRADES_INFO =
  'The cost comes out of your encrypted balance. The contract publicly decrypts a single “paid” bit, never the balance itself.';

export const LOG_LEDE = 'Everything your burrow has done, and what a rival could see of it.';
export const LOG_INFO =
  'Each row is a contract call as a block explorer shows it. Encrypted values appear only as handles, and the last column says which wallets can decrypt them.';

/* ---------- Home HUD ---------- */

/** The mascot's greeting in the speech bubble next to the player plate; picked by game state. */
export const HOME_GREETING = {
  loading: 'Lanterns on. Waking the crew…',
  fresh: 'Welcome home, boss! The crew dug all night. Rig the burrow before anyone peeks.',
  raided: (attacker: string) => `Boss! ${attacker} snuck in while you slept. The report is on your desk.`,
  building: 'Welcome back, boss. The builder is hammering away, mind the dust.',
  noEnergy: 'Crew is pooped, boss. Energy refills on its own: bank some gold meanwhile.',
  allDone: 'Every mission done, boss. Now go raid like you mean it.',
  idle: 'Welcome back, boss. The crew is ready, and only you know where the traps are.',
} as const;

/** Burrow news ticker: flavour lines between the live ones (never the TAGLINE: it is on screen once). */
export const HOME_NEWS_FLAVOUR: readonly string[] = [
  'Raiders only learn the lanes they walk, and your layouts take turns',
  'New bandit camps move in every day',
  'Seal your layouts and raiders go in blind',
];

/** "How it works" overlay menu tabs. */
export const HOW_TABS = [
  { id: 'loop', label: 'Loop' },
  { id: 'rhythm', label: 'Rhythm' },
  { id: 'safe', label: 'Why you’re safe' },
] as const;
export type HowTab = (typeof HOW_TABS)[number]['id'];

export const HOME_INTRO =
  'Rig your burrow with traps and guards, tuck your gold behind the back door, and send your crew to raid rivals while they sleep. Your burrow is sealed, so raiders never see a trap until they walk into it.';
export const HOME_INTRO_INFO =
  'Layouts are encrypted on your device before they reach the chain, and only your wallet can decrypt them. Raiders, chain observers and the game’s developers can’t read them.';
