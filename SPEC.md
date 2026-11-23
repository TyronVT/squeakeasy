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

Port the rules from `docs/prototype.html`. These numbers are **placeholders for balancing**; keep them in one `constants.ts`.

```ts
export const FORKS = 6;            // forks F1..F6, then the Gate (index 6)
export const LANES = 4;            // lanes 0..3
export const TRAP_DMG  = [40, 50, 60, 70, 80];        // by defender trap level
export const SQUAD_HP  = [100, 120, 140, 160, 180];   // by raider squad level
export const STORE_CAP = [2000, 3000, 4500, 6500, 9000];
export const PRODUCTION_PER_HOUR = [120, 160, 210, 270, 340];
export const ENERGY_MAX = 5, ENERGY_REGEN_MIN = 120;
export const SHIELD_MIN = 240, RERIG_FEE = 50, BASE_DECK = 3; // +1 slot via upgrade
```

**Types**
```ts
export type Lane = 0 | 1 | 2 | 3;
export type Layout = Lane[];   // length 7: trap lane per fork [0..5], vault lane at gate [6]
export type Route  = Lane[];   // length 7: raider's lane per column

/** What the chain lets the raider and defender decrypt after a raid. */
export interface RaidOutcome {
  hpStart: number;
  hpAfter: number[];      // length 6, saturating (never below 0)
  trapDamage: number;
  storeSlice: number;     // floor(defenderStore / 8) at raid time
  storeLoot: number;
  vaulted: boolean;
  vaultLoot: number;
  stars: 0 | 1 | 2 | 3;   // public
  trophyDelta: number;    // from the raider's perspective
}
```

**`resolveRaid(route, layout, hpStart, trapDamage, store, vault): RaidOutcome`** — identical semantics to the prototype:
- per fork `j`: `trapped = route[j] === layout[j]`; if trapped, `hp = max(0, hp - dmg)`; if `hp > 0` after the fork, add `storeSlice`.
- `vaulted = hp > 0 && route[6] === layout[6]`; `vaultLoot = vaulted ? floor(vault / 2) : 0`.
- `forksSurvived = count(hpAfter > 0)`; `stars = vaulted ? 3 : forksSurvived === 6 ? 2 : forksSurvived >= 3 ? 1 : 0`.
- trophies: vs rival `stars ? 10 * stars : -5`; vs camp `2 * stars`; defender gets the negation (`stars ? -8*stars : +6` when defending in the prototype — keep the prototype values).

**Derivation helpers (the privacy rule).** The client only ever knows `hpAfter`, not the layout. All reveal logic derives from it:
```ts
reached(o, j)   = j === 0 || o.hpAfter[j - 1] > 0          // j in 0..6 (6 = gate)
trapped(o, j)   = j < 6 && reached(o, j) && o.hpAfter[j] < (j === 0 ? o.hpStart : o.hpAfter[j - 1])
gateReached(o)  = o.hpAfter[5] > 0
```
Because HP saturates at 0, forks after the squad falls reveal nothing. This is the intended contract behaviour too (see §12): the raider decrypts the HP trajectory, never per-fork trap booleans.

**Tests (Vitest):** every branch of `resolveRaid`; `trapped()` never true for unreached forks; stars table; a property test over random routes/layouts that `derive` + `route` never reveals a lane the route didn't walk.

---

## 5. GameClient

```ts
export interface GameClient {
  getState(): Promise<PlayerState>;               // balances shown decrypted for the owner
  sealLayout(slot: number, layout: Layout): Promise<TxReceipt>;
  bank(dir: 'toVault' | 'toStore', amount: number): Promise<TxReceipt>;
  listTargets(): Promise<TargetSummary[]>;         // name, kind, trophies, trapLevel, deckSize, shieldUntil, cleared, sealedHandle
  raid(targetId: string, route: Route, onProgress?: (s: RaidStage) => void): Promise<RaidResult>;
  startUpgrade(key: UpgradeKey): Promise<TxReceipt>;
  advanceTime?(minutes: number): Promise<void>;    // mock only: +1h, Sleep 8h
  simulateIncomingRaid?(): Promise<DefenseReport | null>; // mock only
  getLog(): Promise<ChainLogEntry[]>;
}
export type RaidStage = 'encrypting' | 'submitted' | 'computing' | 'decrypting' | 'done';
export interface RaidResult { route: Route; outcome: RaidOutcome; handles: Record<string, string> }
export interface DefenseReport { attacker: string; route: Route; layout: Layout; slot: number; autoFilled: boolean; outcome: RaidOutcome; at: number }
```

**MockGameClient** ports the prototype's simulation (time model, lazy production, energy, shields, rotating decks, camps refreshed daily, rival re-rigs, chain log with fake handles). It emits `RaidStage` progress with delays of **600 ms** each (setting `mockLatency: 'fast' | 'sepolia'`; `sepolia` uses ~12 s per stage for demo realism). Persist mock state to `localStorage` behind try/catch with a "Reset" in settings.

`getClient()` returns the mock or the FHEVM client based on `NEXT_PUBLIC_CHAIN_MODE`.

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
| `forkPause` | 0.8 s (+0.4 s if `hp ≤ trapDamage`) | leader `lookAround`, `?` bubble; if low HP, leader sweats (drip particle) |
| `commit` | 0.5 s | fog on the **chosen** cell thins to 50%, padlock wobbles; squad `anticipate()` |
| `step` | 0.6 s | squad hops into the cell; reveal (§9.3) on landing |
| `resolve` | 0.6 s safe / 0.9 s hit | safe: coin sparkles + `+N` pop + hauler sack grows. Hit: trap triggers, hit-stop, shake, `hurt()` on the front mouse, heart drops from HUD. If `hpAfter[j] === 0`: `dizzy()` then all `fallInPit()` and jump to `outro`. |

**Gate (if `gateReached`)**, ~3 s: camera push-in 12% (0.4 s, power2.out), drum roll 1.2 s, cipher lock rattles 3× with growing amplitude (2, 4, 6 px), then either **vault open** (hit-stop 250 ms, coin fountain 40 coins, staggered `celebrate`, music duck 40%) or **empty chamber** (dust settles 1 s, `sadDroop`, sad sting).

**Outro**, 1.5 s: camera returns to fit; footprints and scorch decals remain; `onComplete` → show `ResultCard`.

Total at 1x for a full run ≈ 28 s; shorter if the squad falls.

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

Contracts are a separate workstream (Hardhat FHEVM template). The frontend needs this surface; confirm exact names with the contract dev and the FHEVM docs before coding:

| Call | Inputs | Frontend gets |
|---|---|---|
| `rig(slot, encLayout, proof)` | layout packed as `euint16` (7 × 2 bits, fork `j` at bits `2j..2j+1`, gate at bits 12–13) | receipt |
| `bank(toVault, encAmount, proof)` | encrypted amount | receipt |
| `raid(target, encRoute, proof)` | route packed like the layout | event `Raided(raider, defender, raidId)`; handles for `hpAfter[0..5]` (`euint8`), `storeLoot`, `vaultLoot` (`euint32`), `vaulted` (`ebool`) ACL-allowed to raider and defender; `stars` publicly decryptable |
| `startUpgrade(key)` | — | public "paid" bit after public decryption |
| views | — | trophies, energy, shield, deck rotation index, targets in band |

**Privacy requirement for the contract:** expose the **HP trajectory** (`hpAfter[]`) and loot to the raider, not per-fork trap booleans. With saturating subtraction, unreached forks stay at 0 and leak nothing. Flag this to the contract dev if their sketch allows per-fork `ebool` outcomes.

`FhevmGameClient` implements `GameClient`: encrypts inputs with the Zama SDK, sends txs via wagmi/viem, maps `RaidStage` to real phases (encrypting → submitted → computing (wait for receipt) → decrypting (user-decrypt batch) → done), and fills `handles` for the chain log. Replay always starts from a fully decrypted `RaidOutcome`; never animate partial data.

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
