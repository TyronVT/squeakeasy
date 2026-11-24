# Squeakeasy — Frontend & Visuals Spec (PixiJS)

> Spec for Claude Code. Build the playable web client for **Squeakeasy**, our Zama Season 5 (Confidential Gaming) entry: cute mice raid other players' hidden, FHE-encrypted burrows while the owners are offline.
>
> The concept doc and prototype still use the working title "Tunnel Raiders". Treat it as the same game; use **Squeakeasy** everywhere new (§1.1).
>
> **Deadline:** submission Dec 14, 2026 (AoE). **Feature freeze:** Dec 10.
> **Reference files to keep in the repo:** `docs/concept.md` (game design + contract sketch), `docs/prototype.html` (working HTML prototype of the rules and screens), `docs/art-research.md` (style research). When this spec and those files disagree, **this spec wins**.

---

## 0. How to work on this (read first)

- Work **one milestone at a time** (§13), in order. Each milestone ends with typecheck, lint, tests and the milestone's acceptance checks passing. Then update `docs/PROGRESS.md` (what's done, what's next, open questions) and stop for review.
- **Never invent library APIs.** PixiJS v8, GSAP 3 and Zama FHEVM APIs change between versions. Check the installed package's types or official docs before using a call, especially anything `FHE.*`, `@zama-fhe/*`, Pixi `Graphics`, `Application.init`, `generateTexture`.
- All game rules live in one pure TypeScript package (§4). UI and scene code **never** recompute game outcomes themselves; they render what the `GameClient` returns.
- Everything must run in **mock mode** with no wallet or chain (`NEXT_PUBLIC_CHAIN_MODE=mock`, the default). Chain integration is the last milestone.
- Keep the art 100% **procedural** (drawn with Pixi `Graphics` from the style tokens in §7). No image downloads, no AI-generated assets, no third-party sprite packs. The only external media are CC0 sound files (§10).
- If something in this spec is impossible or clearly wrong, write the problem and a proposed fix in `docs/PROGRESS.md` under **Open questions** instead of silently deviating.

---

## 1. Goals and non-goals

**Goals**
1. A cute, readable, side-view "ant farm" tunnel scene with procedurally animated mouse raiders, traps, a mole bouncer and a cipher-locked vault.
2. A 25–30 s raid **replay** compiled from a raid result into one seekable GSAP timeline, with pause, 1x/2x, skip.
3. Visual storytelling of encryption: sealed lanes, decrypt-on-step reveals, unwalked lanes **stay sealed**.
4. Full game loop screens (tunnel editor, bank, target list, route picker, replay, upgrades, chain log) on desktop and phone portrait.
5. A `GameClient` interface with a mock implementation now and an FHEVM implementation later.

**Non-goals (do not build)**
- Real-time or reflex gameplay (the "runner" skin is out of scope).
- Any wagering, token stakes, loot boxes or randomized pre-reveal effects (see §9.4).
- 3D, sprite-sheet pipelines, Spine, Rive (may be added after freeze, not before).
- Backend accounts or databases. The NestJS keeper is a separate spec.

### 1.1 Name, voice and terms
- **Name:** Squeakeasy (one word, capital S only). Pun on "speakeasy": a hidden place you need to know how to get into.
- **Tagline:** "Raid burrows nobody can see into, not even us." Use on the home page, `<meta name="description">`, README and the demo video end card.
- **Wordmark:** "Squeakeasy" in Fredoka 600, `uiInk`, preceded by a small mascot mark: a round mouse head (two ears `mouseFur`/`mouseEar`) peeking over a `cipher` padlock. Build it as inline SVG from the art tokens, not an image file. Use it in the HUD, favicon (`app/icon.svg`) and the demo video title card.
- **Page titles:** `Squeakeasy · <Page>` (e.g. `Squeakeasy · My burrow`).
- **Package names:** `@squeakeasy/rules`, `@squeakeasy/web`; contracts dir `packages/contracts` (contract names `SqueakeasyGame`, `SqueakeasyLeague` — confirm with the contract dev).
- **Player-facing glossary** (UI copy only; code identifiers may keep `tunnel`):

| Code term | UI term |
|---|---|
| tunnel / base | **burrow** ("My burrow") |
| layout / deck slot | **layout** ("Layout 2") |
| fork / column | **fork** (F1–F6) |
| gate | **the back door** (hides the vault) |
| store | **pantry** (exposed gold) |
| vault | **vault** |
| squad | **crew** |
| camp | **bandit camp** |
| shield | **shutters** ("Shutters down for 3h 20m") |

- **Voice:** warm, short, a little mischievous ("Your crew slipped past 4 forks and nicked 612 gold"). Never imply real money; gold is always "gold", never tokens or cUSDT.

---

## 2. Stack

| Concern | Choice | Notes |
|---|---|---|
| Framework | Next.js 15 (App Router), React 19, TypeScript `strict` | pnpm workspaces |
| Renderer | **PixiJS v8**, used **imperatively** (no `@pixi/react`) | one `Application` per page that needs it |
| Animation | **GSAP 3** (free incl. plugins) | tween Pixi display objects directly (`x`, `y`, `rotation`, `alpha`, `scale` object) |
| UI motion | CSS transitions/keyframes | no Motion/Framer dependency unless needed |
| State | Zustand | game state only; never per-frame scene state |
| Audio | howler.js | CC0 files in `apps/web/public/sfx` |
| Fonts | Fredoka (headings, numbers) + Nunito (body), via `next/font/google` | both SIL OFL |
| Tests | Vitest (rules, compiler), Playwright (smoke + screenshots) | |
| Chain (M8) | Zama FHEVM on Sepolia, Zama's React/relayer SDK (verify current package name; the old relayer SDK is deprecated) | |

**Next.js rule:** every file that imports `pixi.js` or `gsap` is a client module, and canvas components are mounted with `next/dynamic(() => import(...), { ssr: false })`. Pixi must never be imported on the server.

---

## 3. Repo layout

```
/
├─ docs/                    concept.md, prototype.html, art-research.md, PROGRESS.md
├─ packages/
│  └─ rules/                pure TS: types, constants, resolveRaid, derive helpers (no deps)
├─ apps/
│  └─ web/
│     ├─ app/
│     │  ├─ layout.tsx      fonts, theme, <Hud/>
│     │  ├─ page.tsx        Loop map (home)
│     │  ├─ burrow/page.tsx
│     │  ├─ raid/page.tsx   target list → route → replay → result
│     │  ├─ upgrades/page.tsx
│     │  ├─ log/page.tsx
│     │  └─ dev/gallery/page.tsx   art + animation gallery (dev only)
│     ├─ src/
│     │  ├─ client/         GameClient.ts, MockGameClient.ts, FhevmGameClient.ts, index.ts
│     │  ├─ store/          useGame.ts (Zustand)
│     │  ├─ scene/          PixiStage.tsx, TunnelScene.ts, layout.ts, camera.ts, juice.ts, fog.ts, input.ts
│     │  ├─ art/            tokens.ts, ArtKit.ts, parts/*.ts, Mouse.ts, Mole.ts, Trap.ts, Vault.ts, tiles.ts, boil.ts
│     │  ├─ replay/         types.ts, derive.ts, compile.ts, beats/*.ts, ReplayController.ts, a11yLog.ts
│     │  ├─ audio/          sfx.ts
│     │  └─ ui/             DOM components (panels, buttons, ReplayControls, ResultCard …)
│     └─ public/sfx/        *.ogg + CREDITS.md
```

---

## 4. Game rules (`packages/rules`)

> **Amended after the P1 gate (PIVOT §3.3)** for rules v2 ("Crews & Kinds") as shipped in P1–P6. The game runs on `@squeakeasy/rules/v2` (`packages/rules/src/v2/`). The package root `@squeakeasy/rules` keeps v1 (trap and squad-HP levels, `Layout = Lane[]`, half the vault) for the `v0-baseline` contract, and the economy, stars and trophy tables both versions share. The original v1 text of this section is in git history.

**Constants** (`src/v2/constants.ts`; values from the final balance round, `docs/balance/report.md` round 5):
```ts
// Shared with v1 (src/constants.ts): FORKS = 6, GATE = 6, COLUMNS = 7, LANES = 4, STORE_SLICE_DIV = 8, TROPHY,
// STORE_CAP, PRODUCTION_PER_HOUR, ENERGY_MAX = 5, ENERGY_REGEN_MIN = 120, SHIELD_MIN = 240, RERIG_FEE = 50, BASE_DECK = 3.
export const CREW_HP = 100;                     // a constant: no upgrade raises HP or damage
export const PIECE_DAMAGE = 50, GUARD_DAMAGE = 35, WEAK_MULTIPLIER = 2;
export const RIG_BUDGET = 12, BUDGET_PER_LEVEL = 1;
export const PIECE_COST = { spike: 1, grate: 2, axe: 2, vent: 2, guardEmber: 3, guardIron: 3, guardFrost: 3 };
export const VAULT_LOOT_DIV = 4;                // a vaulted raid takes a quarter of the vault (v1: half)
export const BEATS = { frost: 'iron', ember: 'frost', iron: 'ember' };
export const DEFAULT_RULES: RulesConfig = {
  crewHp: 100, pieceDamage: 50, guardDamage: 35, weakMultiplier: 2,
  cost: PIECE_COST, baseBudget: 12, hitDropsSlice: true, vaultLootDiv: 4,
};
export const WHISKERS_MAX = 3, WHISKERS_PER_NOSE = 1, WHISKER_REGEN_MIN = 240;
export const WHISKERS_PER_SNIFF = 1, WHISKERS_PER_VAULT_SNIFF = 2, SNIFFS_PER_SEAL = 2;
export const REVENGE_TTL_MIN = 1440, RAID_ENERGY_COST = 1, REVENGE_ENERGY_COST = 0;
```
`UPGRADES` has the keys `cap`, `prod`, `slot`, `kinds`, `crew`, `budget`, `nose` (`trap` and `hp` are gone). `KIND_UNLOCKS`: spike + ember grate, then axe, frost vent, the three guards. `CREW_UNLOCKS`: plain + ember, then iron, frost. Costs step by track (e.g. `kinds` 300, 600), except the `kinds` level that unlocks guards: `GUARD_UNLOCK_COST` = 1,500 gold (owner's call, 2026-11-24); the contract's `upgradeCost` matches.

**Types**
```ts
export type Element = 'plain' | 'ember' | 'iron' | 'frost';
export type PieceKind = 'empty' | 'spike' | 'grate' | 'axe' | 'vent' | 'guardEmber' | 'guardIron' | 'guardFrost';
export interface ForkPiece { kind: PieceKind; lane: Lane }
export interface Layout { forks: ForkPiece[] /* length 6 */; vault: Lane }
export type Route = Lane[];                          // length 7, as in v1
export type Crew = readonly [Element, Element, Element]; // mouse i leads forks i and i + 3
export type Manifest = Record<PlacedKind, number>;   // public piece counts
export type ForkEvent = 'clear' | 'hit' | 'weak' | 'countered';
export interface RaidOutcome {
  hpStart: number;
  hpAfter: number[];       // length 6, saturating (never below 0)
  forkEvents: ForkEvent[]; // length 6, 'clear' for every fork after the crew fell
  storeSlice: number;      // floor(defenderStore / 8) at raid time
  storeLoot: number;
  vaulted: boolean;
  vaultLoot: number;
  stars: 0 | 1 | 2 | 3;    // public
  trophyDelta: number;     // from the raider's perspective
}
export type SniffQuestion = { family: 'scout'; lane: Lane; from: 0 | 3 } | { family: 'vaultUpper' };
```

**`resolveRaid(route, crew, layout, store, vault, kind = 'rival', cfg = DEFAULT_RULES): RaidOutcome`**:
- `layout` is the effective layout, `effectiveLayout(layout, manifest)`: a layout that does not match its manifest defends as six empty forks, vault lane kept.
- Per fork `j`, the lead is `crew[j % 3]`. A piece covers its own lane; a guard also covers the next one (3 wraps to 0). Not covered: `clear`, no damage. Covered: base damage 35 for a guard, else 50. Lead against the piece's element: the lead beats it → `countered`, no damage; it beats the lead → `weak`, damage × 2; otherwise `hit`. Plain never counters and is never weak.
- HP saturates at 0. After the crew falls, events read `clear` and HP stays 0.
- A fork pays `storeSlice` when the crew still stands after it and, with `hitDropsSlice`, it did no damage (a hit costs that fork's slice even if the crew survives).
- `vaulted = hpAfter[5] > 0 && route[6] === layout.vault`; `vaultLoot = vaulted ? floor(vault / 4) : 0`.
- Stars and trophies are unchanged from v1: `stars = vaulted ? 3 : forksSurvived === 6 ? 2 : forksSurvived >= 3 ? 1 : 0`; vs a rival `stars ? 10 * stars : -5`, vs a camp `2 * stars`; the defender of a rival raid `stars ? -8 * stars : +6`.

**Manifests, sniffs, whiskers, revenge:**
- `manifestOf`, `budgetOf`, `budgetFor` (12 + 1 per `budget` level), `manifestProblem` (the plaintext seal checks, in the contract's order: whole counts, at most 6 pieces, unlocked kinds, budget), `effectiveLayout`, `unlockedKinds`, `unlockedElements`, `crewAllowed`.
- `answerSniff`: a scout returns a 3-bit mask, bit `i` set when fork `from + i` covers `lane` (any piece; a guard on either of its lanes); `vaultUpper` returns 1 when the vault is in lane 0 or 1. `sniffCost` (scout 1 whisker, vault 2), `sniffProblem`, `packSniff` (one byte), `describeSniff`, `describeSniffAnswer`.
- Whiskers (`whiskerCap` = 3 + `nose` level, `whiskersAt`, `settleWhiskers`, `spendWhiskers`) regrow one per 240 game minutes, settled lazily like energy.
- Revenge (`issueRevenge`, `revengeStatus`, `revengeProblem`, `useRevenge`): a rival raid gives its defender one token against that raider, valid 1,440 game minutes, single use. Camps and revenge raids earn none. `raidEnergyCost(true)` is 0 and `shuttersBlock(…, true)` is false.

**Packing (PIVOT §3.1):** `packLayout` → `euint32` (fork `j` at bits `5j..5j+4`, lane in the low 2 bits and a 3-bit kind code above it: element in the low two, guard in the high bit, guard + plain = empty; vault lane at bits 30–31). `packRoute(route, crew)` → 20 bits (column `j` at bits `2j..2j+1`, mouse `i`'s element at bits `14+2i..15+2i`). `packForkEvents` (2 bits per fork: 0 clear, 1 hit, 2 weak, 3 countered). `packManifest` (3 bits per placed kind, 21 bits of plaintext calldata).

**Derivation helpers (the privacy rule).** The client only ever knows `hpAfter` and `forkEvents`, not the layout. `reached(o, j)`, `gateReached(o)`, `eventAt(o, j)` (null for the gate and unreached forks), `damageAt`, `lootAt` (sums to `storeLoot`), `hitSource` (guard vs piece, told apart by damage) and `revealedCells(o, route)` (walked cells of reached columns only). The rule (PIVOT §2.9, §3.2): **nothing the raider can decrypt reveals a lane the route did not walk, or any fork after the crew fell, except what the raider's own sniff answers say.** A guard hit says a guard covers the walked lane, not which of its two spots (that lane or the one before it) it stands on.

**Tests (Vitest):** every branch of `resolveRaid`; pack round-trips; the stars table; the privacy property test (twin layouts that differ only on unwalked lanes, after the fall, or in which covering spot a guard stands give identical outcomes); the sniff property test (an answer depends only on what it asks about); the upgrade tables pinned to PIVOT §2.7. The balance simulation lives in `packages/rules/sim` (PIVOT §5) and writes `docs/balance/`.

---

## 5. GameClient

> **Amended after the P1 gate (PIVOT §3.3)** for the v2 client as shipped in P4–P6 (`apps/web/src/client/GameClient.ts`; types from `@squeakeasy/rules/v2`).

```ts
export interface GameClient {
  getState(): Promise<PlayerState>;               // balances decrypted for the owner; whiskers, revenge tokens,
                                                  // rigBudget, unlockedKinds, crewElements, deck of {layout, manifest, saved}
  sealLayout(slot: number, layout: Layout, manifest: Manifest): Promise<TxReceipt>;
  bank(dir: 'toVault' | 'toStore', amount: number): Promise<TxReceipt>;
  listTargets(): Promise<TargetSummary[]>;         // name, kind, trophies, manifest (of the slot that defends next),
                                                  // deckSize, shieldUntil, cleared, sniffsLeft, sniffable?, sealedHandle
  raid(targetId: string, route: Route, crew: Crew, onProgress?: (s: RaidStage) => void): Promise<RaidResult>;
  sniff(targetId: string, question: SniffQuestion): Promise<SniffReceipt>;   // answer for the asker only
  revenge(raidId: string, route: Route, crew: Crew, onProgress?: (s: RaidStage) => void): Promise<RaidResult>;
  startUpgrade(key: UpgradeKey): Promise<TxReceipt>;
  getLog(): Promise<ChainLogEntry[]>;
  getIntel(targetId: string): Promise<IntelDot[]>;       // own walked cells only (rules v2 revealedCells)
  getSniffs(targetId: string): Promise<SniffRecord[]>;   // own answers on the seal that defends next
  markReportSeen(): Promise<void>;
  setPhase(phase: LoopPhase): Promise<void>;
  // mock only: advanceTime?, simulateIncomingRaid?, sleep?, reset?
  // chain only: session?, connect?, registerPlayer?, disconnect?, onSessionChange?
}
export type RaidStage = 'encrypting' | 'submitted' | 'computing' | 'decrypting' | 'done';
export interface RaidResult { route: Route; crew: Crew; outcome: RaidOutcome; handles: Record<string, string>; toStore: number; toVault: number; revenge?: boolean }
export interface DefenseReport { attacker: string; route: Route; crew: Crew; layout: Layout; manifest: Manifest; slot: number; autoFilled: boolean; outcome: RaidOutcome; at: number; trophyDelta: number; revenge?: RevengeEntry | null }
export interface SniffRecord { question: SniffQuestion; answer: SniffAnswer; at: number }  // SniffReceipt adds whiskers, sniffsLeft, handle, tx
```

`sealLayout` fails (`ok: false`) on a locked piece or an over-budget manifest; a layout that does not match its manifest is accepted but defends nothing. `raid` and `revenge` throw with a player-facing message (energy, shutters, a locked crew element, a used, expired or replaced token, a revert). A revenge raid costs no energy and ignores the rival's shutters. Only the newest token per rival counts: a newer raid by the same rival replaces the older one (rules v2 `newestRevenge`, `revengeProblem` with the token list), and `getState().revenge` lists one token per rival at most. `sniff` spends whiskers (scout 1, vault 2) within `SNIFFS_PER_SEAL` per seal; it is refused on camps and while the target's shutters are down, a revenge raid's target included (rules v2 `sniffProblem` with `shieldUntil`). `getState().sniffsOnYou` lists rivals' recent sniffs on the player (who, what, which slot, when; never the answer).

**MockGameClient** runs rules v2 with `DEFAULT_RULES` and keeps the prototype's simulation (time model, lazy production, energy, shutters, rotating decks, camps refreshed daily, rival re-rigs, chain log with fake handles). Every layout carries a manifest valid for its owner; three mock rivals (stacker, random, guards styles) raid you while you sleep, sniff you first (always before the first raid on you, then 60% of the time, on a separate random stream), and each raid earns a revenge token; camps get 6, 8 and 10 rig points. Whiskers regrow in game time and sniffs are counted per target per seal. It emits `RaidStage` progress with delays of **600 ms** each (`mockLatency: 'fast' | 'sepolia'`; `sepolia` uses ~12 s per stage). State persists to `localStorage` (`squeakeasy.mock.v2`) behind try/catch, with a "Reset" in settings.

`getClient()` returns the mock or the FHEVM client based on `NEXT_PUBLIC_CHAIN_MODE` (§12).

---

## 6. Screens (DOM + one Pixi scene)

DOM for all chrome; **Pixi only for the tunnel scene** (`TunnelScene` in one of four modes: `edit`, `route`, `replay`, `report`).

| Route | Content |
|---|---|
| `/` Home | Wordmark + tagline hero, then the loop ring (SVG, DOM) with the current phase highlighted; demo checklist (seal a layout, move gold to vault, raid, get raided while asleep, finish an upgrade); "One raid = one transaction" strip; "Why only FHE" cards. Port from the prototype. |
| `/burrow` ("My burrow") | Layout slot tabs (3, +1 locked); `TunnelScene` in `edit` mode; Randomize / Discard / **Encrypt & seal** (plays the seal animation §9.3); packed-bits panel (`euint16`); pantry ↔ vault panel with amount slider; last defense report (`TunnelScene` in `report` mode); "Simulate incoming raid". |
| `/raid` | Target cards (rival burrows, bandit camps; balances shown as sealed handles) → `TunnelScene` `route` mode (tap one lane per column; intel dots from last raid) → stage stepper while `raid()` runs → `replay` mode with `ReplayControls` → `ResultCard`. |
| `/upgrades` | Cards with level, effect, cost, timer; single builder progress bar. |
| `/log` | Table: time, call, public data, encrypted handles, who can decrypt. |
| `/dev/gallery` | Every character, part, face, trap state and beat, each with a "play" button; boil on/off; reduced-motion toggle. Dev only (`NODE_ENV !== 'production'`). |

**HUD (all pages):** Squeakeasy wordmark, pantry, vault, energy, trophies + league, shutters timer, clock, `+1h` and `Sleep 8h` (mock only), "Chain observer view" toggle (replaces every encrypted number with its handle and fogs the editor grid).

---

## 7. Art direction (procedural "ant-farm storybook")

### 7.1 Look in one paragraph
A side-view cross-section of soil, like an ant farm or a storybook cutaway. Flat shapes, one soft gradient per object at most, a single dark outline, round friendly raiders, spiky hot-coloured traps, and a gold vault that is the most saturated thing on screen. Charm comes from squash and stretch, faces and timing, not from detail. Optional subtle "boil" (hand-drawn wobble) and paper grain.

### 7.2 Tokens (`art/tokens.ts`)
```ts
export const C = {
  outline: 0x2b1a14,
  sky: 0xf6e7c8, grass: 0x7fbf5f, grassDark: 0x5c9a46,
  soil1: 0x9a6644, soil2: 0x7d5038, soil3: 0x5f3b2b, bedrock: 0x3f2820,
  laneFloor: 0xb9875f, laneWall: 0x6e4632, root: 0x8f5b3c, pebble: 0xa48a74,
  lantern: 0xffd27a,
  mouseFur: 0xe9dccb, mouseFurShade: 0xcbb9a4, mouseEar: 0xf3a5aa, mouseNose: 0xf07c8a,
  eyeWhite: 0xffffff, pupil: 0x1e1410,
  trapRed: 0xff5a4e, trapOrange: 0xff9a3c, trapMetal: 0x9aa3ad,
  vaultGold: 0xffc83d, vaultLight: 0xfff1b0, vaultDeep: 0xd18f12,
  cipher: 0x43d6c5, fog: 0xe8f6f3,
  moleFur: 0x5b4a6b, moleSnout: 0xf4a6b8,
  bandit: 0x3f6fd8,                       // bandit camp accent
  uiPaper: 0xfbf4e6, uiInk: 0x2b1a14, good: 0x3bb38f, bad: 0xe0453c,
} as const;
export const OUTLINE_PX = 3;              // at 64 px character height; scale proportionally
export const UNIT = 64;                    // nominal character height in px at scale 1
```
Rules: traps only use `trapRed/trapOrange/trapMetal`; nothing else on screen is that saturated red. Gold is reserved for the vault, coins and loot numbers. Cipher teal is reserved for encryption visuals (fog glyphs, padlocks, handles).

### 7.3 Construction rules
- Build every object from primitives (circle, ellipse, rounded rect, capsule, triangle) in Pixi v8 `Graphics`, then **bake to textures once** at load (`renderer.generateTexture`) at `resolution = min(devicePixelRatio, 2)`. Animate sprites/containers of baked parts, never redraw Graphics per frame.
- Proportions: ~2–2.5 heads tall; eyes large and set low on the face; stubby limbs.
- Same eye construction everywhere: white oval, black pupil, one white highlight dot.
- Units differ by **head-top silhouette**, then value, then colour. Verify in the gallery with a "silhouette" toggle (all parts tinted `outline`) at 32 px: every unit must still be distinguishable.
- Avoid famous-mascot cues (no white gloves, no red shorts, no big circular black ears).

### 7.4 Cast and parts (dimensions at `UNIT = 64`)

**Raider mouse** (`Mouse.ts`), one shared rig:
| Part | Shape |
|---|---|
| body | capsule 26 × 24, `mouseFur`, belly ellipse 14 × 12 `mouseFurShade` |
| head | circle r 18, centred 20 px above body centre |
| ears | 2 circles r 9 (`mouseFur`) with inner r 5 (`mouseEar`), at ±13 px, −14 px |
| face | eyes (white 7 × 9, pupil r 3, highlight r 1.2), nose r 2.5 `mouseNose`, mouth (arc), whiskers 2 per side 1 px |
| feet | 2 ellipses 10 × 6 |
| tail | 3-segment curve, 1.5 px stroke + 2 px outline |
| headpiece | one of 4 (below), sits on the head pivot |

Roles (the squad is 4 mice: leader, scout, tank, hauler):
- **Leader:** miner lamp helmet (dome + lamp disc `lantern`, emits a soft cone sprite).
- **Scout:** round goggles on forehead.
- **Tank:** cooking-pot helmet with handle sticking sideways.
- **Hauler:** bulging loot sack on the back (sack grows when loot is gained).

Faces (swappable sprites on a `face` layer): `neutral`, `blink`, `worried`, `panic`, `happy`, `sad`, `dizzy` (spiral eyes).

**Bandit camp crew:** same rig, `bandit` bandana instead of headpiece, darker fur tint. Used as defenders' "camp" banner art and for camp target cards.

**Mole bouncer** (`Mole.ts`): round body `moleFur`, big pink snout, small eyes with goggles pushed up, frying pan prop. States: hidden in dirt mound, pop-up, bonk swing, smug idle.

**Traps** (`Trap.ts`, all red/orange/metal, triangular language). Trap type per fork is cosmetic and chosen deterministically from `(defenderId, forkIndex)`:
- Spike strip (row of triangles rising from the floor),
- Trapdoor pit (hinged floor plate, dark hole),
- Falling boulder (round rock on a rope; boulder is `soil3` with a red warning stripe).
States: `sealed` (hidden under fog), `armed` (visible to the owner in editor), `triggered`, and a persistent `scorch` decal after triggering.

**Vault** (`Vault.ts`): round gold door (r 44) with rim highlight, three-tumbler **cipher seal** in the centre (teal ring with glyph ticks). States: `closed`, `rattle`, `open` (door swings, coin fountain), `empty` (open chamber with a single cobweb and dust).

**Environment** (`tiles.ts`): surface strip (grass + sky band), three soil strata, bedrock; 4 lane tunnels carved through soil per column (rounded-rect hollows `laneFloor`, walls `laneWall`); fork junction shapes between columns; gate column wider (1.15×) with a stone arch; decorations (roots, pebbles, hanging lanterns) placed by a seeded RNG per base; footprints and scorch decals layer.

**UI icons** (DOM, inline SVG built from the same tokens): heart, coin, padlock, energy bolt, shield, trophy, `?`/`!`/`♥`/`…` emote bubbles.

### 7.5 Boil and paper (optional, behind settings)
- **Boil:** at bake time make 3 variants of each part with vertex jitter (seeded, ±0.8 px at UNIT 64) and cycle them every 125 ms (8 fps) via one shared ticker. Off when reduced motion is on, when `lowPower` is detected (avg frame > 22 ms over 2 s), or via settings.
- **Paper grain:** one tiled noise texture generated at load (canvas 256², value noise), multiplied over soil at 6–8% alpha.

---

## 8. Scene architecture

### 8.1 Layers (`TunnelScene`)
```
app.stage
└─ cameraRig        (shake offset + zoom punch applied here)
   └─ world
      ├─ bg          sky, grass, strata, paper grain
      ├─ tunnels     lane hollows, junctions, gate arch
      ├─ decals      footprints, scorch marks (persist through replay)
      ├─ props       traps, vault, mole
      ├─ fog         sealed-cell fog + glyphs + padlocks
      ├─ actors      squad (sorted by lane then x)
      └─ fx          particles, pop-up numbers, emote bubbles
```

### 8.2 Layout (`layout.ts`)
A single `cellRect(col, lane)` mapping:
- **Landscape (width ≥ 720 and width > height):** columns left→right, lanes top→bottom. Target ~170 × 125 px cells at 1280 px wide; fit-to-width with 24 px margins.
- **Portrait:** rotate the grid: lanes left→right (4 across, ~85–95 px each on a 375 px screen), columns top→bottom (the squad "digs down"). The camera follows the squad vertically (lerp 0.12 per frame toward the active column, clamped to world bounds).
Resizes with a `ResizeObserver` on the host element; re-layout without reloading textures.

### 8.3 Input
- `edit` mode: tap a cell to set that column's trap (forks) or vault lane (gate). Hover highlight on desktop. Disabled in observer view.
- `route` mode: tap one lane per column; chosen cells show a ghost mouse paw print; intel dots (red = was trapped, teal = was clear) from the last raid on this target.
- All cells are also reachable by keyboard through a DOM overlay grid of transparent buttons with `aria-label="Fork 3, lane 2"`.

### 8.4 PixiStage
`PixiStage.tsx` (client only): creates the `Application` with `await app.init({ resizeTo: host, antialias: true, backgroundAlpha: 0, resolution: min(dpr, isMobile ? 1.5 : 2), autoDensity: true })`, loads `ArtKit` once (module-level cache), mounts `TunnelScene`, and destroys everything on unmount. Pause the ticker when the tab is hidden.

---

## 9. Animation

### 9.1 Mouse rig motions (`Mouse.ts`)
Every motion is a method returning a `gsap.core.Timeline` so the compiler can compose them. Values are starting points; tune by eye in the gallery.

| Method | Behaviour |
|---|---|
| `idle()` (auto) | body breathe ±2 px y, 1.6–2.2 s yoyo sine, random phase per mouse; blink every 2–5 s (face → `blink` 90 ms); tail sway ±6°. |
| `hopTo(x, y, dur)` | walk = repeated hops: arc height 5 px, period 300 ms, ±5° alternating tilt, feet alternate; squash on each landing (scaleX 1.12 / scaleY 0.88, 80 ms, back.out). |
| `lookAround()` | head turns (face offset ±4 px) left, right, centre over 700 ms; `?` bubble pops. |
| `anticipate()` | crouch scaleY 0.85 for 150 ms, then release. |
| `hurt(dir)` | face `panic`, white tint flash 1–2 frames (≤ 50 ms), knockback 10 px opposite `dir`, back.out return 250 ms. |
| `dizzy()` | face `dizzy`, 3 orbiting stars for 900 ms. |
| `fallInPit()` | scale → 0 while rotating 360° over 450 ms, then a `poof` puff. |
| `celebrate()` | staggered hop loop (40 ms stagger between mice), face `happy`, arms/tail up. |
| `sadDroop()` | face `sad`, ears rotate down 15°, squad pats (small x nudges). |

**Follow-the-leader:** the leader follows the beat path; followers target the leader's position from 180 ms ago (ring buffer of positions), offset by 18 px behind and ±6 px vertical jitter. Followers inherit hop timing with a 60 ms stagger.

### 9.2 Replay compiler (`replay/compile.ts`)
`compileReplay(input: ReplayInput, scene: TunnelScene, opts): ReplayController`

```ts
interface ReplayInput {
  perspective: 'raider' | 'defender';
  route: Route;
  outcome: RaidOutcome;
  layout?: Layout;            // defender perspective only (their own layout)
  attackerName: string; defenderName: string;
  trapTypes: TrapType[];      // cosmetic, length 6
}
```
Builds one master `gsap.timeline({ paused: true })` with **labels** `col0..col5`, `gate`, `outro`. Per fork column `j` (1x durations):

| Beat | Duration | What happens |
|---|---|---|
| `enter` | 1.2 s | squad hops to the column entrance |
| `forkPause` | 0.8 s (+0.3 s¹ if the next hit could finish the crew: v2 `hp ≤ pieceDamage`, 50) | leader `lookAround`, `?` bubble; if low HP, leader sweats (drip particle) |
| `commit` | 0.5 s | fog on the **chosen** cell thins to 50%, padlock wobbles; squad `anticipate()` |
| `step` | 0.6 s | squad hops into the cell; reveal (§9.3) on landing |
| `resolve` | 0.6 s safe / 0.9 s hit | safe: coin sparkles + `+N` pop + hauler sack grows. Hit: trap triggers, hit-stop, shake, `hurt()` on the front mouse, heart drops from HUD. If `hpAfter[j] === 0`: `dizzy()` then all `fallInPit()` and jump to `outro`. |

**Gate (if `gateReached`)**, ~3 s: camera push-in 12% (0.4 s, power2.out), drum roll 1.2 s, cipher lock rattles 3× with growing amplitude (2, 4, 6 px), then either **vault open** (hit-stop 250 ms, coin fountain 40 coins, staggered `celebrate`, music duck 40%) or **empty chamber** (dust settles 1 s, `sadDroop`, sad sting).

**Outro**, 1.5 s: camera returns to fit; footprints and scorch decals remain; `onComplete` → show `ResultCard`.

Total at 1x for a full run ≈ 28 s; shorter if the squad falls.

¹ Low-HP pause: originally +0.4 s. **Amended in P4, confirmed by the owner 2026-11-24:** +0.3 s (`BEAT.lowHpPause` in `replay/plan.ts`), because v2's 50-damage hits put up to five forks in low-HP range and +0.4 s could push a full run to 31.3 s, past the 25–31 s target.

**ReplayController API:** `play()`, `pause()`, `setSpeed(1 | 2)` (via `timeScale`), `skip()` (seek to `gate` if reached else `outro`, keep the final beat audible), `restart()`, `progress`, events `beat`, `complete`. Controls are DOM (`ReplayControls`): Pause/Play, 1x/2x, Skip, all keyboard-accessible.

**Defender perspective:** same timeline, but the defender's own traps and vault are shown in `armed` state from the start (it's their layout), and the narration reads "nyx.eth walked lane 2…".

### 9.3 Encryption visuals (`scene/fog.ts`)
- **Sealed cell:** fog sprite (`fog`, alpha 0.55, soft edge), 3 drifting hex glyphs (`cipher`, alpha 0.25, slow drift ±6 px, 4–6 s loops), small padlock icon centred.
- **Reveal on step:** padlock pops (scale 1 → 1.3 → 0, 150 ms); circular mask wipe from the raider's feet, radius 0 → cell diagonal over 350 ms (power2.out); glyphs scramble for 250 ms (random hex each 40 ms) then resolve into the true icon (trap / safe check / vault / empty).
- **Unwalked cells stay sealed forever** in raider perspective. No hover peeks, no end-of-replay reveal, no "it was next door" hints.
- **Seal animation (editor "Encrypt & seal"):** traps glow, then fog rolls in column by column (60 ms stagger), glyph burst, padlocks click on (pop in 120 ms each), a handle chip `0x7f3a…c1` flies to the packed-bits panel. This is the opening shot of the demo video; make it nice.
- **Observer view:** every cell sealed regardless of mode; numbers in HUD become handles.

### 9.4 Honest suspense (no-gambling rules, hard requirements)
- Tension only from **real state**: the low-HP extended pause is allowed because HP is real.
- Never spin, flicker or cycle between possible outcomes before a reveal; the glyph scramble resolves only into the already-determined icon of **that** cell.
- No rarity glows, no near-miss staging, no showing unwalked lanes.
- Write a Vitest test that the compiled timeline never adds a reveal for a cell where `route[j] !== lane` or `!reached(j)`.

### 9.5 Juice (`scene/juice.ts`)
**Trauma shake:** `trauma ∈ [0,1]`, decays 1.2/s; offset = `maxOffset * trauma² * noise(t)` with max 10 px x, 8 px y, max roll 0.6°; smooth 1D value noise (implement in ~20 lines, no dependency), frequency 18 Hz. Directional bias toward the hit direction for trap hits.

**Hit-stop:** set `scene.frozen = true` (stops idle/boil/particle tickers) and insert an equal-length gap in the master timeline; unfreeze after.

| Event | Freeze | Trauma | Flash | Extras |
|---|---|---|---|---|
| safe step / coin | 0 | 0 | — | 4–8 sparkles; `+N` pop (scale 0 → 1.2 → 1 in 150 ms back.out, drift up 24 px over 700 ms, fade last 200 ms) |
| trap hit | 80 ms | 0.35 | hurt mouse only, ≤ 2 frames | dust puff, `panic` face, squad flinch staggered 50 ms |
| squad down | 150 ms | 0.6 | hurt mouse only | dizzy stars, pit fall |
| vault open | 250 ms | 0.5 | warm tint on vault only, never full-screen | coin fountain, cheers, music duck |
| empty chamber | 0 | 0 | — | slow dust, sad sting |

Coin "ting" pitch rises 6% per consecutive coin in a column. Particle pool: max 120 live particles, reused.

### 9.6 Reduced motion
When `prefers-reduced-motion: reduce` or the in-app toggle is on: no shake, no zoom, no boil, no hops (squad slides with linear easing and cross-fades between cells), particles reduced to 3 per burst, glyph scramble replaced by a 200 ms cross-fade. Keep faces, colour changes, sounds and all timings so the story still reads.

---

## 10. Audio (`audio/sfx.ts`)
~14 short CC0 sounds (Kenney audio packs or generated with jsfxr), stored as `.ogg` with an `.mp3` fallback, listed in `public/sfx/CREDITS.md` with source and licence: `step`, `hmm`, `trapClick`, `snap`, `poof`, `eep`, `bonk`, `coin`, `padlockPop`, `fogWhoosh`, `lockRattle`, `drumRoll`, `fanfare`, `sadSting`, `uiClick`. One master volume + mute in settings (default volume 0.6; respect mute across sessions). Never autoplay before the first user gesture.

**Music (`audio/music.ts`).** Six owner-supplied tracks in `public/music` (`<name>.webm` Opus + `<name>.m4a` AAC, gain-matched to -18 LUFS by `scripts/music/encode.sh`), streamed through howler html5. Base track per route: home and log `main_menu`, burrow and upgrades `burrow_workshop`, raid and tutorial `casing_the_joint`. Screens override it while mounted: replays `raid_chase`, then a one-shot `victory_fanfare` (raider ≥ 1 star, or the defender's vault held) or `empty_chamber`, after which the base track returns. Changes crossfade; music sits at half the master volume, ducks to 40% under the gate drum roll, follows master mute, has its own on/off switch in settings, and pauses while the tab is hidden.

---

## 11. Accessibility and performance

**Accessibility**
- Replay has Pause/Play, Speed, Skip (WCAG 2.2.2). Space toggles pause when the scene has focus.
- Flashes: only on single sprites, never more than 3 per second anywhere (WCAG 2.3.1); minimum 334 ms between flashes.
- `aria-live="polite"` text log narrates beats: "Column 3, lane 2: trap. Squad HP 60 of 100." / "Gate: vault found, 412 gold."
- All controls ≥ 44 px, visible focus rings; colour is never the only signal (traps also differ by shape, intel dots also have icons).

**Performance budgets**
- 60 fps desktop; ≥ 45 fps on a mid-range Android (test in Chrome device mode with 4× CPU throttle as a proxy, and on one real phone before freeze).
- Bake all textures once; ≤ 1 `Graphics` redraw per frame (none during replay).
- Pixi and GSAP load only on `/burrow`, `/raid`, `/dev/gallery` (dynamic import); check `next build` output and note sizes in `PROGRESS.md`.
- `lowPower` auto-mode: disables boil and paper grain, halves particles, caps resolution at 1.

---

## 12. Chain integration (milestone 8 only)

> **Amended after the P1 gate (PIVOT §3.3)** for the V2 contract as shipped in P2, P5 and P6. Setup, deploys and measured costs are in `docs/CHAIN.md`.

Contracts live in `packages/contracts` (Hardhat FHEVM template). The web app's chain client talks to **`SqueakeasyGameV2`**, which links the library **`SqueakeasyV2Logic`**: the ciphertext work runs there by DELEGATECALL to keep the game under EIP-170's 24,576 bytes, and only the game contract grants ACL entries. The v1 `SqueakeasyGame` stays in the repo, unchanged and deployable, for `v0-baseline` (PIVOT §7.8). The frontend uses this surface:

| Call | Inputs | Frontend gets |
|---|---|---|
| `register(name)` | plaintext name | every slot starts with an auto-fill layout (2 spikes + 3 ember grates, random lanes and vault) the owner can read |
| `rig(slot, encLayout, proof, manifest)` | layout as `euint32` (rules v2 `packLayout`), manifest as plaintext `uint32` (`packManifest`) | receipt; `Rigged(player, slot, feeCharged, manifest)`. The manifest is checked in plaintext (reverts `BadManifest`, `TooManyPieces`, `KindLocked`, `OverBudget`, in `manifestProblem`'s order); the layout is checked against it under encryption, and a mismatch defends as empty forks (`effectiveLayout`). |
| `bank(toVault, encAmount, proof)` | encrypted amount (clamped with `FHE.min`, never reverts on a secret) | receipt |
| `raid(target, encRouteCrew, proof)`, `raidCamp(campIndex, encRouteCrew, proof)` | route + crew as one `euint32` (`packRoute`) | `Raided(raidId, …)`; handles for `hpAfter[0..5]` (`euint16`), `forkEvent` (`euint16`, `packForkEvents`), `storeSlice`, `storeLoot`, `vaultLoot` (`euint32`), `vaulted` (`ebool`) and the route + crew, ACL-allowed to raider and defender; the defending layout to the defender only; `stars` publicly decryptable only, applied to trophies by `settle(raidId, stars, proof)` |
| `revenge(tokenRaidId, encRouteCrew, proof)` | as `raid` | as `raid`, plus `RevengeTaken(tokenRaidId, raidId)`. No energy, ignores shutters; reverts `NoRevenge`, `RevengeUsed`, `RevengeSuperseded` (a newer raid by the same raider replaced this token; only the newest per defender and raider works), `RevengeExpired` (1,440 game minutes). A revenge raid earns no token back and replaces nothing. |
| `sniff(target, question)` | one plaintext byte (`packSniff`); spends whiskers (scout 1, vault 2) | `Sniffed(sniffId, asker, target, slot, question, answer)`: the defender sees who asked what; the `euint8` answer is ACL-allowed to the contract and the asker only. Reverts `BadSniff`, `SelfSniff`, `NotRegistered`, `Shielded` (the target's shutters are down: no sniffs, revenge or not), `SniffLimit`, `OutOfWhiskers`. Player burrows only (camps cannot be sniffed, in the mock either). |
| `startUpgrade(key)`, then `confirmUpgrade(paid, proof)` | key = index in rules v2 `UPGRADE_KEYS` (cap, prod, slot, kinds, crew, budget, nose) | public "paid" bit after public decryption |
| views | — | `getPlayer` (deck handles, manifests, levels, energy, whiskers, trophies, shutters, next slot), `nextManifest`, `sniffRoom`, `sniffAnswer`, `getCamps`, `getRaid`, `playersPage`, `checkManifest` (pre-check a rig with `eth_call`), `forkTable`, `energyOf`, `whiskersOf` |

**Contract rules.** Resolution mirrors rules v2 `resolveRaid` (the contract suite checks 200 random raids against it, plus camps). Damage, HP and the quarter vault share (`shr 2`) are constants in the library. A crew element the raider has not unlocked fights as plain instead of reverting, because the crew is secret; the client refuses it before sending. Whiskers are a public counter with lazy regen, like energy. `SNIFFS_PER_SEAL` whiskers' worth per asker per seal; every rig of a slot starts a new seal.

**Privacy requirement for the contract:** expose the **HP trajectory** (`hpAfter[]`) and `forkEvent` to raider and defender, never per-fork trap booleans or any per-fork intermediate. With saturating HP and events zeroed after the fall, unreached forks leak nothing, and nothing the raider can decrypt depends on an unwalked lane (contract property tests). A sniff answer is the one deliberate exception (PIVOT §2.9), readable by the asker alone. Each raid is one constant-cost transaction.

`FhevmGameClient` (`apps/web/src/client/chain/`, loaded lazily so mock mode never ships it) implements `GameClient`: it encrypts inputs and user-decrypts results with `@zama-fhe/sdk` through the app's relayer proxy (`/api/relayer/[chainId]`, which adds `ZAMA_RELAYER_API_KEY` server-side), sends transactions with viem, maps `RaidStage` to real phases (encrypting → submitted → computing (wait for receipt) → decrypting (user-decrypt batch, then `settle` the public stars) → done), and fills `handles` for the chain log. Revenge tokens and the log are rebuilt from events. Replay always starts from a fully decrypted `RaidOutcome`; never animate partial data.

---

## 13. Milestones and acceptance criteria

Target dates assume one developer driving Claude Code on the frontend, starting Nov 22.

| # | Dates | Milestone | Done when |
|---|---|---|---|
| M0 | Nov 22 | Scaffold | pnpm monorepo, Next.js app, `packages/rules` with tests passing, lint + typecheck in CI script, `PixiStage` renders the soil background client-only with no SSR errors. |
| M1 | Nov 23–25 | Art kit + gallery | All §7.4 parts baked; mouse rig with 4 headpieces and 7 faces; mole, 3 traps (all states), vault (all states), tiles. `/dev/gallery` shows each with play buttons; silhouette toggle passes the 32 px check. |
| M2 | Nov 26–28 | Rig motions | All §9.1 methods + follow-the-leader working in the gallery at 60 fps. |
| M3 | Nov 29–Dec 1 | Replay engine | `compileReplay` from mock `RaidOutcome`s: full run, squad down at F2, vault found, empty chamber, defender perspective. Pause/1x/2x/skip work. Unit tests for beat order, labels, total duration (25–31 s for a full run at 1x) and the no-reveal rule. |
| M4 | Dec 2–3 | Juice + FHE visuals + audio | §9.3, §9.5, §10 implemented; seal animation in editor; reduced-motion variant works. |
| M5 | Dec 4–6 | Game screens on MockGameClient | All §6 pages playable end-to-end in mock mode, matching the prototype's loop (rig → bank → raid → replay → loot → upgrade; sleep → raided report). Playwright smoke test walks this path. |
| M6 | Dec 7 | Mobile portrait | "Dig down" layout, follow camera, touch input, HUD collapses; no horizontal scroll at 360 px. |
| M7 | Dec 8–9 | A11y + perf pass | §11 checks done; `lowPower` mode; bundle sizes recorded. |
| M8 | Dec 8–10 (parallel, with contract dev) | Chain integration | `FhevmGameClient` on Sepolia: seal, bank, raid a camp and a second wallet's base, replay from decrypted data. |
| — | Dec 10 | **Feature freeze** | Only bug fixes after this. |
| — | Dec 11–13 | Demo + README | README titled "Squeakeasy" with tagline; credits (fonts, SFX, licences), "no AI-generated art" note, architecture + privacy model; demo video captured from the gallery and a real raid. |

---

## 14. Definition of done (every milestone)
- `pnpm typecheck && pnpm lint && pnpm test` pass; Playwright smoke passes from M5 on.
- No console errors or warnings in the browser during the milestone's flows.
- New visuals are visible in `/dev/gallery`.
- `docs/PROGRESS.md` updated with: done, next, open questions, screenshots path (`docs/shots/Mx-*.png` captured by Playwright).
