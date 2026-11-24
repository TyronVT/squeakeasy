# Squeakeasy — Pivot plan: "Crews & Kinds"

> Written 2026-11-23. Status: **go, decided 2026-11-23 on the P1 simulation's round-4 rules**, plus the quarter vault share from P6's round 5 (`docs/balance/report.md`; changes in §2.9). Extends `SPEC.md`; where the two disagree, this file wins.
>
> Submission Dec 14 (AoE). Feature freeze stays Dec 10. That leaves 17 days.

## 1. Why pivot

Today a raid is six blind 1-in-4 lane guesses. The raider has nothing to reason from, so trap-damage and crew-HP upgrades are an arms race that cancels out. The pivot gives the raider **partial information** and both sides **choices with trade-offs**, so a raid becomes a deduction puzzle against a sealed burrow.

It also strengthens the hackathon pitch ("confidentiality unlocks something not possible today"): a burrow whose *contents are public but positions are sealed*, and questions whose *answers only the asker can read*, cannot exist on a public chain.

**Decided already**
- In: trap kinds, elements, crew of three, guard mice, public manifest, sniff, revenge raid, unlock-style upgrades.
- Out: real-time control, drum/chant presentation, mimic (random) traps, intel market, free-form stage builder, per-mouse stat trees.

## 2. New mechanics

All numbers here are starting values for the simulation (§5), not final.

### 2.1 Elements
Three elements plus plain: **Ember, Frost, Iron**. Each beats one and loses to one:

| Attacker | Beats | Why |
|---|---|---|
| Frost | Iron | freezes the axe mid-swing |
| Ember | Frost | melts it |
| Iron | Ember | doesn't burn |

Matchup of the crew's lead mouse against a hazard: **counter** = no damage, **weak** = double damage, otherwise normal. Plain never counters and is never weak.

### 2.2 Hazards (defender pieces)
Each fork holds one piece on one lane, or nothing.

| Piece | Element | Cost | Damage | Notes |
|---|---|---|---|---|
| Empty | — | 0 | — | a fork can be left bare |
| Spike | plain | 1 | 40 | cannot be countered |
| Ember grate | Ember | 2 | 40 | |
| Swinging axe | Iron | 2 | 40 | ceiling pendulum |
| Frost vent | Frost | 2 | 40 | |
| Guard mouse | Ember / Iron / Frost | 3 | 30 | patrols its lane **and the next one** (lane+1, wrapping) |

**Rig budget:** 10 points per layout (raised by upgrade, §2.7). The editor shows budget pips.

### 2.3 Manifest (public contents, sealed positions)
When sealing, the defender also publishes the **count of each piece** ("2 ember, 1 axe, 3 spike, 1 frost guard"). The target card shows it. Positions, lanes and the vault lane stay encrypted.

The contract checks the encrypted layout against the manifest under encryption. A layout that does not match is treated as all-empty for raids (the cheater's burrow is undefended). The budget is checked in plaintext from the manifest.

### 2.4 Crew
Three mice, each with one element (or plain), in a fixed order. The lead rotates every fork: mouse 1 leads F1 and F4, mouse 2 leads F2 and F5, mouse 3 leads F3 and F6. So crew order decides *which element meets which fork*.

The crew is encrypted with the route. Raider and defender can both decrypt it afterwards (the defender needs it for the report and the revenge raid).

Crew HP is fixed at 100. One HP pool for the crew, as now.

### 2.5 Sniff
Before raiding, the raider may ask a sealed burrow a yes/no question. The contract computes the answer on ciphertext and only the asker can decrypt it.

- Question family A: "Is there any **\<element\>** piece in forks **a..b**?"
- Question family B: "Is the vault in the upper two lanes?"
- Cost: 1 **whisker** (public counter, 3 max, regenerates). Limit: 2 sniffs per target per seal.
- The question is public (it is plain calldata); the answer is private. The defender sees that they were sniffed and what was asked.

The simulation decides which families ship and how wide the fork range is.

### 2.6 Revenge raid
A raid by a rival gives the defender one **revenge token** against that rival, valid 24 h. A revenge raid costs no energy and ignores the rival's shutters. The defense report shows the attacker's route and crew, so the defender can study their habits first.

### 2.7 Upgrades (options, never raw numbers)

| Key | Change |
|---|---|
| `trap`, `hp` | **Removed.** Damage and HP are constants. |
| `cap`, `prod`, `slot` | Unchanged. |
| `kinds` (new) | Unlocks pieces: L0 spike + ember grate, L1 + axe, L2 + frost vent, L3 guards (the guards level costs 1,500 gold, §2.9). |
| `crew` (new) | Unlocks crew elements: L0 plain + ember, L1 + iron, L2 + frost. |
| `budget` (new) | +1 rig point per level, 3 levels (10 → 13). |
| `nose` (new) | +1 whisker per level, 2 levels (3 → 5). |

### 2.8 Stretch (only if P6 ends early)
Per-fork orders: Sneak / Charge (double loot or double damage) / Guard (half damage, no loot). Encoding has room for them. No drum or chant presentation.

### 2.9 Changes decided at the P1 gate (round 4) and the P6 balance re-run (round 5)
These override §2.1–2.7 where they differ. Values are in `packages/rules/src/v2/constants.ts`.

- **Numbers:** hazard damage 50, guard damage 35, rig budget 12, so 12 → 15 with the `budget` upgrade (HP 100, weak ×2, costs 1/2/3 unchanged).
- **A hit costs gold:** a fork pays its pantry slice only if the crew passes it clean or counters it (`hitDropsSlice`). A hit costs that fork's slice even if the crew survives.
- **Sniff families:** the element question (family A) is dropped; it was worth about 1%. It is replaced by the **scout**: "send a scout down lane *L* through F1–F3 (or F4–F6): which forks block it?" The answer is a 3-bit mask; any piece blocks, guards on either of their lanes. The vault question (family B) stays.
- **Whiskers:** a scout costs 1, the vault question costs **2**. With 2 sniffs' worth per seal, a raider asks the vault question or two scouts.
- **Privacy rule (§3.2):** a sniff answer is a deliberate, paid reveal to the asker only. The rule becomes: nothing decryptable by the raider reveals a lane the route did not walk, or any fork after the crew fell, **except what the raider's own sniff answers say**.
- **Vault share (P6 balance re-run, round 5):** a vaulted raid takes **a quarter** of the vault (`VAULT_LOOT_DIV` 4), not half (SPEC §4's `floor(vault / 2)`, which still holds for rules v1). The contract keeps a shift (`shr 2`).
- **Shipped details (P5–P6):** whiskers regrow one per 240 game minutes (`WHISKER_REGEN_MIN`). A revenge token lasts 1,440 game minutes (24 h at the default clock) and is single use, and a revenge raid earns no token back. Camps cannot be sniffed (the contract sniffs player burrows only; since 2026-11-24 the mock refuses them too), and a crew element the raider has not unlocked fights as plain instead of reverting, since the crew is secret.
- **Owner decisions (2026-11-24):** shutters stop sniffs as well as raids, with no revenge exception (rules `sniffProblem` with `shieldUntil`, contract `Shielded`). Only the newest revenge token per (defender, raider) pair works: a newer raid by the same raider replaces the older token and starts a fresh 24 h clock (rules `newestRevenge`, `revengeProblem` with the token list, contract `RevengeSuperseded`); a revenge raid replaces nothing. The `kinds` level that unlocks guards costs **1,500 gold** (`GUARD_UNLOCK_COST`; the other levels keep the 300-per-level step). The defender sees who sniffed them and what was asked on /burrow (§2.5), and revenge can start from the rival's card on /raid as well as from the defense report.
- **Settled in P6:** G5 (repeat-raid snowball) and G6 (vault rate after sniffing) failed narrowly on round 4 (+28.7%, 36.1%). Budget, piece costs, damage, guard damage and the weak multiplier moved them by a point or two at most, while the vault's weight moved both. Round 5 (round 4 plus the quarter vault share) passes G1–G6 at 20,000 raids per pair: G5 +21.8%, G6 sniff2 vault rate 28.8% (blind 1.72 stars). G1's second whisker drops from +10.9% to +6.6% (gate ≥ 5%). With the deck rotating, a second raid meets the next slot, and the repeat gain is about 0% if the raider raids it fresh (reported beside G5 as `repeat-deck`; `docs/balance/report.md`).

## 3. What changes

### 3.1 Encoding
| Value | Now | After |
|---|---|---|
| Layout | `euint16`: 7 × 2 lane bits | `euint32`: 6 × (2 lane bits + 3 kind bits) + 2 vault-lane bits = 32 bits |
| Route | `euint16`: 7 × 2 lane bits | `euint32`: 14 route bits + 3 × 2 crew-element bits = 20 bits (12 spare, enough for orders) |

Kind bits: low two = element (0 plain, 1 ember, 2 iron, 3 frost), high bit = guard. Guard + plain means "empty".

### 3.2 Outcome and the privacy rule
`hpAfter[]` alone cannot tell a countered hazard from a clean lane, and the replay needs to show the freeze. Add `forkEvent` (packed, 2 bits per fork: 0 clear, 1 hit, 2 weak hit, 3 countered), zeroed for every fork after the crew falls, readable by raider and defender.

The rule from SPEC §4 still holds and gets a property test: **nothing decryptable by the raider reveals a lane the route did not walk, or any fork after the crew fell** (except the raider's own sniff answers, §2.9). A guard hit reveals only that a guard covers the walked lane *L*, not which of its two covering spots it stands on (*L*, or *L*−1 since a guard covers its lane and the next).

### 3.3 By area

| Area | Change |
|---|---|
| `packages/rules` | New types (`Element`, `PieceKind`, `Crew`, `Manifest`), v2 `pack.ts`, v2 `resolveRaid`, `derive` from `forkEvent`, `manifestOf`, `budgetOf`, `answerSniff`, constants. New `sim/` (§5). |
| `packages/contracts` | `rig` takes `euint32` + plaintext manifest and validates it; v2 resolution (in the linked library `SqueakeasyV2Logic`, for the EIP-170 size limit); new `sniff`, revenge token state, whiskers; upgrade keys replaced. Not yet on Sepolia, so no migration. |
| `GameClient` + mock + FHEVM client | `sealLayout(slot, layout, manifest)`, `raid(target, route, crew)`, `sniff(target, question)`, `revenge(raidId, route, crew)`; `TargetSummary.manifest`; `DefenseReport.crew`. |
| `/burrow` | Piece palette, budget pips, manifest preview in the editor. |
| `/raid` | Manifest on target cards, sniff panel, crew picker before the route, revenge entry on the defense report. |
| Replay | New beats: counter, weak hit, guard fight. Existing hit and clear beats unchanged. |
| `/upgrades` | New keys, removed keys. |
| `/tutorial` | Chapter 1 gains "read the manifest, pick a crew"; chapter 2 gains "spend your budget". |
| `SPEC.md` | §4, §5, §12 amended after the P1 gate; §1 non-goals unchanged. |
| Tests | Rules and replay tests rewritten for v2; e2e smoke path updated; chain e2e updated. |

## 4. Asset packs

Art stays procedural under the SPEC §7 tokens and is owned by us. Each pack is independent once the type contracts from P1 exist, so packs can be built in parallel. Every item appears in `/dev/gallery` with a play button and passes the 32 px silhouette check. UI pieces use in-world object shapes and textures, no skewed plates.

| Pack | Contents | States |
|---|---|---|
| **A. Hazards** | ember grate, swinging axe, frost vent (spike exists) | sealed, armed, triggered, **countered** (doused, frozen, melted) |
| **B. Guards** | guard mouse × 3 elements | idle, alert, strike, beaten |
| **C. Crew gear** | element headpiece and weapon × 3 (torch, ice spear, iron shield), plain | idle, use, hurt |
| **D. FX** | ember, frost and iron bursts; sniff puff with yes/no result; revenge stamp | one-shot |
| **E. UI kit** | element icons, piece chips for the manifest, budget pips, whisker counter, crew-slot cards | default, selected, locked |
| **F. Audio** | sizzle, freeze, clang, guard squeak, sniff, revenge sting | CC0 or our generator |

## 5. Monte Carlo simulation

**Where:** `packages/rules/sim/`, run with `pnpm --filter @squeakeasy/rules sim`. Pure TypeScript on the v2 rules, seeded RNG, no UI or chain. Writes `docs/balance/report.md` and `docs/balance/results.json`.

**Raider bots**
1. Blind: random route and crew (today's game).
2. Manifest: best crew for the published mix, random route.
3. Manifest + 1 or 2 sniffs: asks the most informative question, updates its odds, then picks crew order and route.
4. Repeat: raids the same layout twice, using the first raid's result.
5. Perfect information: the ceiling.

**Defender bots:** random within budget; stacker (one element); spreader (even mix); guard-heavy; adaptive (re-rigs away from what the last raider did).

**Run:** every raider × defender pair, 20,000 raids each. Metrics: mean stars, pantry loot, vault rate, crew survival, and loot gained per sniff.

**Gates (P1 go / no-go)**

| # | Question | Pass when |
|---|---|---|
| G1 | Does information pay? | Manifest beats blind by ≥ 10% mean loot; each of the first two sniffs adds ≥ 5%. |
| G2 | Does crew choice matter? | With the manifest known, best crew beats worst crew by ≥ 15% mean loot. |
| G3 | Any dominant strategy? | No crew is the best response to more than 60% of defender bots; no defender bot is best against every raider bot. |
| G4 | Does the defender have a game? | Adaptive defender cuts the repeat raider's loot by ≥ 10% compared with the random defender. |
| G5 | Snowball | Repeat raider gains ≤ 25% on the second raid of an unchanged layout. |
| G6 | Sanity | Blind vs random averages 1.0–2.0 stars; informed vault rate stays within 10–35%. |

Up to two tuning rounds on the constants. **If G1 or G2 still fails: no-go.** Then ship the baseline plus sniff (lane and vault questions only) and revenge raid, and skip elements, guards and crew.

Limits: bots show whether decisions matter mathematically, not whether they feel good. The simulation says nothing about chain compute cost; that is P2's job.

## 6. Milestones

| # | Dates | Milestone | Done when |
|---|---|---|---|
| P0 | Nov 23–24 | **Baseline on Sepolia** (safety net) | Current build deployed, two-wallet loop played, tagged `v0-baseline`. Needs the two funded wallets. Runs alongside P1. |
| P1 | Nov 24–25 | Rules v2 + simulation | v2 rules with tests (every `resolveRaid` branch, pack round-trip, the privacy property test); simulation report written; gates G1–G6 decided; constants recorded. **Stop for review.** |
| P2 | Nov 26–28 | Contract v2 | `rig` with manifest check, `_resolve` v2, upgrade keys; contract tests match the rules package on 200 random raids; **compute cost of `raid` and `rig` measured on the local FHEVM chain and within the per-transaction limit with ≥ 20% headroom.** If over: drop guards' second lane first, then `forkEvent`. |
| P3 | Nov 26–30 | Asset packs A–F | Every item in the gallery, all states, silhouette check, 60 fps. Parallel with P2. |
| P4 | Dec 1–4 | Screens on the mock client | Editor with palette, budget and manifest; target cards with manifest; crew picker; replay with the three new beats; mock rivals and camps use v2 layouts. Playwright smoke walks rig → raid → replay. |
| P5 | Dec 5–6 | Sniff + revenge | Both work in mock and on the local chain; the asker alone can decrypt a sniff answer (chain test); revenge token expires and is single-use. |
| P6 | Dec 7–8 | Upgrades, tutorial, balance re-run | New upgrade keys end to end; tutorial updated; simulation re-run on final constants, gates still pass. |
| P7 | Dec 9–10 | Sepolia v2 + freeze | Redeployed; two wallets play seal → sniff → raid → replay → revenge; axe, a11y and perf checks from SPEC §11 still pass. |
| — | Dec 11–13 | Demo, README, X thread | As in SPEC §13, with the manifest → sniff → counter moment as the centrepiece of the video. |

**Cut line.** Checked on Dec 4. If P4 is not done: drop guards and the revenge raid, keep kinds, elements, manifest and sniff. If P2's cost gate cannot be met at all: submit `v0-baseline` plus whatever runs in a single transaction.

## 7. Acceptance (whole pivot)

1. A new player can read a target's manifest, sniff once, pick a crew and route, and see a counter in the replay, in mock mode and on Sepolia.
2. A defender can build a layout within budget from at least four piece types and seal it; a layout that does not match its manifest defends nothing.
3. The privacy property test passes: no unwalked lane and no fork after the crew falls is ever revealed to the raider. A sniff answer is decryptable only by the asker.
4. Simulation gates G1–G6 pass on the shipped constants, and the report is in `docs/balance/`.
5. `raid` and `rig` fit in one transaction each on Sepolia.
6. No upgrade raises damage or HP.
7. All existing quality gates still pass: `pnpm check`, `pnpm build`, bundle check, Playwright, zero axe violations, 60 fps.
8. `v0-baseline` remains deployable until v2 is live on Sepolia.

## 8. Risks

| Risk | Mitigation |
|---|---|
| FHE compute per raid roughly triples and exceeds the per-transaction limit | Measured in P2 before any screen work depends on it; ordered list of things to drop. |
| 17 days for rules, contract, art, screens and tutorial | P0 safety net, P1 gate, Dec 4 cut line, P2 and P3 in parallel. |
| Two sniffs plus a repeat raid reconstruct a layout | Sniff cap per seal; G5 measures it; re-rig fee and shutters tuned from the result. |
| New players with few elements face burrows they cannot counter | The manifest lets them pick targets; simulation runs an L0 crew against L3 burrows and reports the gap. |
| Tests and tutorial written for v1 rules | Budgeted in P4 and P6; baseline tag keeps v1 green. |

## 9. Decisions needed from you

1. **Element triangle.** Default above: Frost beats Iron, Ember beats Frost, Iron beats Ember. It keeps "ice freezes the axe" but means an ice mouse is *weak* against a fire guard, the opposite of your second example. Flip it if the fire-guard example matters more.
2. **Sniff currency.** Default: whiskers (a public counter). Gold would be a better sink but needs an encrypted balance check that can make the answer lie when unpaid.
3. **Per-fork orders.** Default: stretch only (§2.8).
4. **Wallets for P0.** Two funded Sepolia wallets, needed now.
