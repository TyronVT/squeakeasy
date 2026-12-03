# Squeakeasy — Progress

## Status at a glance (2026-11-24)

**M0–M8 are done (plus the UI revision), and so are P1–P6 of the "Crews & Kinds" pivot (`docs/PIVOT.md`; go decided 2026-11-23). The game plays fully in mock mode on rules v2, and end to end on a local FHEVM chain against `SqueakeasyGameV2`. P7's cloud part is done ([below](#p7-freeze-prep-cloud--done-2026-11-24)): the V2 deploy path is ready and tested locally, the freeze polish is in, and SPEC §4, §5 and §12 now describe v2 as shipped. What is left needs you: the Playwright suite on a real machine, the V2 deploy to Sepolia with two-wallet play, and the P0 baseline loop. The owner's decisions on the open questions are applied ([below](#owner-decisions-applied-2026-11-24)). The checklist is in [Next steps](#next-steps). Nothing from P7 or the decisions is committed yet.**

**UI polish pass (2026-11-25, branch `polish/ui-pass`):**
- **Settings:** theme, raid speed and graphics are picture buttons with a mouse icon each (`SettingMouse`, in `/dev/gallery`); Reduce motion is one wide on/off key. The inputs are still real radios and a checkbox.
- **Wobbly lines are gone:** the setting, `selectBoil` and the baked boil variants are removed (SPEC §7.5 boil is retired; the `BoilClock` code stays for the dev gallery toggle).
- **Upgrades:** the card being built turns amber and shows the dig in a timber frame with a "Building · time left" tag.
- **Raid targets:** clicking a raidable card starts the raid (a tap picks first, raids on the second tap). The dossier's clip is a drawn steel paperclip.
- **Bank:** the amount can be typed (arrows step by 50), the slider follows and reaches the fuller balance, and 25% / 50% / 75% / Max buttons take a share of the pantry.
- **HUD / ledger:** the vault ticket reads "Vault · back door"; the ledger's "Live · n calls" chip is removed.
- **Gates:** `pnpm check`, build and the bundle check pass; the Playwright specs touching these screens pass. `.env.local` sets `NEXT_PUBLIC_CHAIN_MODE=fhevm`, so the suite needs `NEXT_PUBLIC_CHAIN_MODE=mock` in front.
- **Stale e2e fixed (branch `fix/stale-e2e`):** `m5-shell` (upgrade copy; the chain log has a fifth row, the rival's sniff), `p5-sniff-revenge` and `m7-a11y` (the scout peg's computed name is "Scout Lane 1 , forks 1 to 3"; the tests now accept the space). One app change: the raid side column is focusable (`role="group"`, `tabIndex={0}`), which clears axe's `scrollable-region-focusable` on routes with no sniff panel. `m5-shell`, `p5-sniff-revenge` and all four `m7-a11y` walks pass: zero axe violations, start to finish.

**E2E fixes (2026-12-02, branch `fix/e2e-failing-specs`):** the default and gallery Playwright suites pass in full on a real machine (Mac, mock mode): **67/67** on the production build and **51/51** on `next dev`, no console errors, zero axe violations.
- **Scout pegs' accessible name** read "Scout Lane 2 , forks 1 to 3" (Chrome adds a space between the grid's spans), so `p5-sniff-revenge`, `m7-a11y` and `m8-chain` could not find them. `ScoutPickerChip` now speaks one sr-only line ("Scout Lane 2, forks 1 to 3") and hides the visible "Lane 2 / F1–F3" from the name. An `aria-label` was tried and fails axe `label-content-name-mismatch`.
- **Raid side column** (`RaidPage`): on desktop it scrolls, and with shutters down (no sniff panel) nothing in it took focus (axe `scrollable-region-focusable`). It is now a focusable group, "Raid briefing".
- **`/dev/gallery` DOM slots** had a fixed height, so taller demos (rig kit, manifest slip, rival card with a grudge) spilled over their own play buttons and the gallery actions test timed out on blocked clicks. DOM slots now use `minHeight`.
- **`m5-shell`** was stale: upgrade copy ("gold an hour", "layouts take turns defending", "Unlocks the swinging axe") and the chain log's 5 rows (the rival's sniff before its first raid, owner decision 11).
- **Chain config** (`m8-chain`, 2026-12-03): passes against a local node and a fresh V2 deploy. `playwright.chain.config.ts` now sets `NEXT_PUBLIC_CHAIN_ID=31337` and blanks the address, block, RPC and relayer for its build, so a Sepolia `.env.local` can no longer point the local test build at Sepolia (Next keeps a variable already set in the environment, even an empty one).
- Screenshots in `docs/shots` were not updated.

| # | Milestone | Status |
|---|---|---|
| M0 | Scaffold | ✅ done |
| M1 | Art kit + gallery | ✅ done |
| M2 | Rig motions | ✅ done |
| M3 | Replay engine | ✅ done |
| M4 | Juice + FHE visuals + audio | ✅ done |
| M5 | Game screens on MockGameClient | ✅ done |
| M6 | Mobile portrait | ✅ done |
| M7 | A11y + perf pass | ✅ done |
| — | UI revision ("Burrow Ops" HUD, light mode) | ✅ done (PR #1) |
| M8 | Chain integration (contract + FhevmGameClient) | ✅ done on a local FHEVM chain; v1 deployed on Sepolia (`0xE83f…73c4`, block 12193539), the web app now talks to V2 |
| P0 | Pivot: baseline on Sepolia | **waiting on wallets**: v1 is deployed, but the two-wallet loop is not recorded as played and there is no `v0-baseline` tag |
| P1 | Pivot: rules v2 + simulation | ✅ done; go decided 2026-11-23 on round 4's rules ([below](#p1-rules-v2--simulation--done-2026-11-23-stopped-at-the-gate)) |
| P2 | Pivot: contract v2 | ✅ done (`SqueakeasyGameV2` + `SqueakeasyV2Logic` beside v1); cost gate passes with at least 38% HCU headroom ([below](#p2-contract-v2--done-2026-11-23)) |
| P3 | Pivot: asset packs A–F | ✅ done, every item in `/dev/gallery` ([below](#p3-asset-packs--done-2026-11-23)) |
| P4 | Pivot: screens on the mock client | ✅ done (rig → raid → replay on rules v2) ([below](#p4-screens-on-the-mock-client--done-2026-11-23)) |
| P5 | Pivot: sniff + revenge | ✅ done in mock mode and on the local chain; asker-only decryption checked on chain ([below](#p5-sniff--revenge--done-2026-11-24)) |
| P6 | Pivot: upgrades, tutorial, balance re-run | ✅ done: round 5 (a vaulted raid takes a quarter) passes G1–G6; v2 upgrade keys end to end; Heist school on rules v2 ([below](#p6-upgrades-tutorial-balance-re-run--done-2026-11-24)) |
| P7 | Pivot: Sepolia v2 + freeze | ✅ cloud prep done; **V2 deployed to Sepolia** 2026-11-24 (`0x4884…484A`, block 12202400, PR #13). **Two-wallet loop played and gas measured 2026-12-03** ([below](#p7-sepolia-two-wallet-play-2026-12-03)); `rig`, `bank`, `raidCamp` and `sniff` not yet sent on Sepolia |
| — | Feature freeze, Dec 10 | |
| — | Demo + README, Dec 11–13 | |
| — | Submission, Dec 14 (AoE) | |

Playwright's default and gallery configs pass on a real machine as of 2026-12-02 (above); so does the chain config (2026-12-03).

**Repo:** https://github.com/TyronVT/squeakeasy, branch `main`, first commit `4d2b84b`. It is bound to the tyronvt account, and origin uses the `github.com-tyronvt` ssh alias.

**Quality gates:**
- Last run 2026-11-24 (owner decisions, in the cloud container): `pnpm check` passes (139 rules tests, 39 contract tests, 882 web tests with 1 skipped: the chain integration test, which needs `CHAIN_IT=1`). `pnpm build` and `pnpm --filter @squeakeasy/web check:bundles` pass. The chain integration test passed on three fresh local deployments.
- Last full Playwright run on a real machine 2026-12-02: 67 tests on the production build and 51 on `next dev`, all passing, zero axe violations (fps budgets in `m7-perf` and the gallery stress test included). Before that, 2026-11-21 (M7): 36 tests on the production build and 20 on `next dev`, no console errors or warnings, zero axe violations on every page, 60 fps on desktop and on a phone with a 4× CPU throttle.

**CI has never run on GitHub.** The first run (on push of `4d2b84b`) was refused before it started: *"recent account payments have failed or your spending limit needs to be increased"*. That's a billing setting on the TyronVT account, not a code problem. Fix it under GitHub → Settings → Billing & plans (or make the repo public), then re-run the workflow.

**Run it:** `pnpm install`, then `pnpm dev` → http://localhost:3000. Follow the home page checklist. Dev pages: `/dev/gallery`, `/dev/replay` and `/dev/seal`.

## Next steps

First review the uncommitted P7 work and commit it on a branch (the chain-readiness files and the freeze-polish files are listed in the [P7 section](#p7-freeze-prep-cloud--done-2026-11-24); they can go in one PR or two), plus the owner-decision changes listed in [Owner decisions applied](#owner-decisions-applied-2026-11-24). Then, in order:

**(a) Run the full Playwright suite on your machine** (from the repo root; each config starts its own server):
```sh
pnpm --filter @squeakeasy/web exec playwright test                                    # default: production build on :3100, mock mode
pnpm --filter @squeakeasy/web exec playwright test -c playwright.gallery.config.ts   # next dev on :3101: gallery, replay, seal, m8-gate
pnpm --filter @squeakeasy/contracts node                                              # chain config only: start the local node first, in another terminal
pnpm --filter @squeakeasy/web exec playwright test -c playwright.chain.config.ts     # deploys locally, builds in chain mode on :3300: m8-chain
```
Check for zero axe violations and no console errors. The failures recorded in the cloud container (P1 section, "Quality gates") came from having no GPU: software WebGL at about 3 fps. They were the fps budgets in `m7-perf` and the gallery stress test, the gallery bake and action timeouts, the axe audit outliving the stepper in `m7-a11y`, the "submitted" stage race in `m5-raid`, `replay` "down-f2" finishing before Skip, and `onboarding` failing only inside the full suite. They should not happen on a real machine; if one does, it is a real failure. Not covered by any spec yet: axe on `/tutorial`'s v2 steps. Afterwards, `git checkout -- docs/shots` drops the rewritten screenshots if you don't want them.

**(b) P0: the v1 baseline.** v1 is already on Sepolia (`0xE83f4C73EAB2A9Dc53d10250dCaDfb7B693273c4`, block 12193539). From a git worktree of `main`, point main's web app at it, play the two-wallet loop (seal, bank, raid a camp, wallet B raids wallet A, A watches the defense replay), and tag that commit `v0-baseline`. Steps: `docs/CHAIN.md`, "The v1 baseline (P0), from a checkout of main". Redeploy v1 from that worktree only if you want a fresh baseline.

**(c) P7: deploy V2 to Sepolia and play it with two wallets.** Follow `docs/CHAIN.md`, "Deploy V2 to Sepolia": fund a throwaway deployer (about 16.5M gas for the deploy) and a second player wallet; run `pnpm --filter @squeakeasy/contracts deploy:sepolia` yourself (add `SECONDS_PER_MINUTE=6` in front for a 10x clock); paste the four printed `NEXT_PUBLIC_*` lines and `ZAMA_RELAYER_API_KEY` into `apps/web/.env.local`; then play seal → sniff → raid → replay → revenge with both wallets. Note the real gas of `register` and `raid` against the 16,777,216 cap. Commit the new `deployments/11155111.json` on a branch.

**(d) Open questions.** The owner decided the P1–P7 list on 2026-11-24 ([Owner decisions applied](#owner-decisions-applied-2026-11-24)). What is left, renumbered; unless noted, current behaviour stays ("kept as is"):
1. **Sepolia gas: measured for register, raid, revenge, settle and upgrades** ([P7 Sepolia play](#p7-sepolia-two-wallet-play-2026-12-03)). The heaviest is `register` at 11.91M (71% of the cap). `rig`, `bank`, `raidCamp` and `sniff` are still unmeasured on Sepolia. (P2 Q2, P7)
2. **Deck rotation** removes the repeat snowball unless a defender fills every slot alike. Kept as is (no nudge). (P6 Q3)
3. **Whiskers right after a `nose` build on chain:** the client shows the new cap before the contract applies it. Kept as is; the game contract has 103 bytes left, so no new view. (P5 Q5–6, P6 Q5)
4. **RPC load on Sepolia:** revenge tokens, the log and now "Noses at your door" (one block-time and one name lookup per recent sniff on you, five at most) are rebuilt from events. Kept as is; watch it in step (c). (P5 Q11)
5. **Template fork order is public** for auto-fill and camp layouts (only lanes and the vault are secret). Kept as is. (P2 Q1)
6. **A countered fork is drawn as a hazard** of the element the lead beats, even when it was a guard. Kept as is. (P4 Q5)
7. **P4 design calls** (green countered intel dot, crew kept between raids, guard placement and size in the replay, the phone rig kit not sticky, the 32-bit register in the rail). Kept as is. (P4 Q6)
8. **Tutorial:** the fixed scout question, all six forks to seal, Nyx's counter-raid taking no gold once banked; its crew cards load `raid.module.css`. Kept as is. (P6 Q7, Q9)
9. **Sniffs left on target cards** (the other half of P5 Q8): not added. Kept as is.
10. **No single test spans rules, mock and contract**; parity is mock vs rules plus contract vs rules (now also for the guard price, shutters and the newest token). Kept as is. (P6 Q6)
11. **The revenge stamp's own Pixi canvas** (a second WebGL context on /burrow). Kept as is. (P5 Q9)
12. **The element palette** (`ELEMENT_TONE`) is not in SPEC §7.2. Kept as is. (P3 Q3)
13. **The swinging axe's armed and triggered stills** look almost the same. Kept as is. (P3 Q5)
14. **Asset-pack API and sound nits** (`Mouse.kit` / `NECK_Y`, shared test helpers, `SpikeHazard.setState('countered')`, end poses, `C.bad`, the 20.6 KB sizzle files, no ffmpeg re-run of `pnpm sfx`). Kept as is. (P3 Q6–7)
15. **Freeze polish** (ink dots for `IconButton` and `RouteVeil`, `skewX` light glints, a "not yet" tag). Kept as is. (P7)
16. **New: the camp "no sniffing" note.** The route view on a camp now shows a short paper note ("Camps keep no seal to sniff. Save your whiskers for a rival.") where the sniff panel used to vanish without a word. Keep it, or hide the panel silently again?
17. **New: no view for a pair's newest revenge token.** Clients work it out from `Raided` events (the newest non-revenge raid per rival); a getter would cost bytes the game contract does not have (103 left).
18. **New: slower e2e.** `m5-raid` and `m7-a11y` now run at 'sepolia' mock latency (about 48 s per raid; timeouts raised). Confirm the suite still finishes in reasonable time.

Not in this checklist but still open from before the pivot: the M5–M6 decisions (defender replay doors, game clock, phone route picking, screenshots in git; see their sections), the GitHub Actions billing so CI runs, a test on one real mid-range Android, bake time on `/burrow` (M1 Q3), and the Dec 11–13 demo video and README (SPEC §13).

---

## Owner decisions applied (2026-11-24)

The owner decided the open questions from [Next steps](#next-steps) (numbers are the old list's). Everything not listed keeps its current behaviour. Two agents did the work in parallel (rules + contract, and `apps/web`), and a third pass wired the web app to the rules helpers and checked that rules, mock and contract agree. Committed in `7180d16`. Playwright and screenshots were not run (the owner's call for this container).

| # | Decision | What changed |
|---|---|---|
| 1 | Keep the quarter vault | Nothing. |
| 2 | Low-HP pause 0.3 s accepted | SPEC §9.2 footnote now says "confirmed by the owner 2026-11-24". |
| 4 | `deployments/11155111.v1.json` naming accepted | Nothing. |
| 5 | Guards cost more | The `kinds` level that unlocks guards (index 2) costs **1,500 gold** (was 900); the other levels stay 300 and 600, build times unchanged. Rules `GUARD_UNLOCK_COST` in `UPGRADES.kinds.cost`; contract `upgradeCost(kinds, 2)` returns 1,500; the mock charges it through `UPGRADES`. Tests on all three sides. SPEC §4, PIVOT §2.7 / §2.9, CHAIN.md. |
| 7 | No camp sniffs in mock either | The mock lists camps as not sniffable and refuses a camp sniff with the chain client's line, spending nothing. The route view shows a short paper note on camps instead of hiding the panel without a word (see open question 16). |
| 8 | No sniffs while the target's shutters are down | Rules `shuttersBlockSniff`; `sniffProblem` takes `shieldUntil` and `now` and checks in the contract's order (bad question, shutters, seal limit, whiskers). Contract `sniff` reverts `Shielded`. Mock and chain client both call `sniffProblem` with the target's shutters (no local copy); a `Shielded` revert on a sniff gets the sniff's line. The UI hides the panel with "Their shutters are down, so noses stay out for 2h 15m. Your crew can still walk in." No revenge exception. |
| 9 | Only the newest revenge token per (defender, raider) pair | Rules `revengeSuperseded`, `newestRevenge`, `addRevenge`; `revengeProblem` / `useRevenge` take the token list (order: used, replaced, expired). Contract keeps each pair's newest token-earning raid id and reverts `RevengeSuperseded` for an older token (a revenge raid replaces nothing; the new token's 24 h start at the newer raid). Mock: shows one token per rival, keeps a replaced token hidden until pruned so `revenge` refuses it with the rules' line, as the contract does. Chain client: lists the newest per rival (rules `newestRevenge`, ordered by raid id) and refuses a replaced token before sending; `RevengeSuperseded` maps to "They raided you again since: use the newer grudge." |
| 10 | Revenge from the rival's card on /raid | A rival who raided you gets a red-edged slip ("They raided you. 17h left to hit back, on the house.") and a "Take revenge · free" button, usable even when the normal raid button is off for shutters or energy. |
| 11 | "You were sniffed" on /burrow | A "Noses at your door" panel: who asked, what, which layout, when; the last day, five at most; never the answers. Chain: the contract's `Sniffed` events. Mock: the raiding rival always sniffs before the first raid on you, then 60% of the time, on a separate random stream (existing raids and outcomes unchanged); the sniffs also appear in the chain log. |
| 15 | Target cards keep only the next slot's manifest | Nothing. |
| 16 | Smoke spec plays a counter | `m5-smoke` raids rival 0xmarites with an ember lead into a frost guard, expects the "countered!" beat, then shutters on that rival's card. |
| 19 | Playwright latency and port | `m5-raid` and `m7-a11y` use the 'sepolia' mock latency (timeouts raised); `m7-a11y` now audits the camp note and sniffs and raids rival p2, since camps can't be sniffed. `playwright.gallery.config.ts` reads `PW_PORT`. |
| 21 | Bump `ONBOARDED_VERSION` | Now `'2'`; the e2e flag and every spec that seeds it inline match, and a unit test sends a v1-tutorial finisher through the new tutorial. |

**Agreement checks.** Guard price: rules `UPGRADES`, the mock's charge (`upgrades.parity.test.ts`, new explicit 300 / 600 / 1,500 test) and the contract's `upgradeCost` (contract suite). Shutters: rules `sniffProblem` tests, the mock P7 suite (refused under shutters even holding a revenge, allowed the minute they lift), and the contract suite (every question, error order, nothing spent, the exact second they lift). Newest token: rules supersede tests, the mock P7 suite (a replaced token is refused with `REVENGE_SUPERSEDED` even once it would have expired; used beats replaced), `recent.test.ts` (the newest-first adapter over rules `newestRevenge`), and two contract supersede tests. The player-facing lines `SNIFF_SHUTTERED` and `REVENGE_SUPERSEDED` are now exported by rules v2 and re-exported from `GameClient.ts`, so mock, chain client and UI print the rules' words.

**Contract size and cost.** `SqueakeasyGameV2` runtime 24,473 bytes (103 left under 24,576; init code 25,352), `SqueakeasyV2Logic` 13,396 and v1 unchanged. The ABI export (`packages/contracts/abi/SqueakeasyGameV2.ts`) gains only the `RevengeSuperseded` error. Cost gate still passes (local, worst case): `raid` 12.02M HCU (39.9% headroom) and 11.47M gas, `revenge` 12.44M HCU (37.8% headroom, up from 12.02M for the newest-token check) and 10.78M gas, `sniff` 0.43M HCU and 1.17M gas.

**Files.**
- Rules: `packages/rules/src/v2/constants.ts`, `sniff.ts`, `revenge.ts`, and their tests in `packages/rules/test/v2/` (`upgrades`, `sniff`, `revenge`).
- Contract: `packages/contracts/contracts/SqueakeasyGameV2.sol`, `test/SqueakeasyGameV2.ts`, `abi/SqueakeasyGameV2.ts`.
- Web client: `apps/web/src/client/GameClient.ts`, `MockGameClient.ts`, `chain/FhevmGameClient.ts`, new `recent.ts` (+ test), new `MockGameClient.p7.test.ts`, `MockGameClient.p5.test.ts`, `upgrades.parity.test.ts`.
- Web UI: `src/ui/raid/` (`RaidPage.tsx`, `TargetList.tsx`, `revengeFlow.ts`, `sniffCopy.ts`, `raid.module.css`, `gallery.tsx`, new `p7.test.ts`), `src/ui/burrow/` (`Burrow.tsx`, `burrow.module.css`, new `SniffedNote.tsx`, `sniffedCopy.ts`, `sniffed.test.ts`), `src/tutorial/onboarded.ts`, `tutorial.test.ts`. Three new gallery cards with play buttons: the sniffed panel, a rival card with a grudge, and the "no sniffing" note.
- E2E: `playwright.gallery.config.ts`, `e2e/onboarded.ts`, `m5-smoke`, `m5-raid`, `m7-a11y`, `p5-sniff-revenge`, `m5-burrow`, `m7-keyboard`, `p4-burrow`, `p6-upgrades`, `theme`.
- Docs: `SPEC.md` (§4 upgrades, §5 client and mock, §9.2, §12 contract table), `docs/PIVOT.md` (§2.7, §2.9), `docs/CHAIN.md` (client mapping, reads, sniff and revenge, sizes and costs), this file.

**Gates (2026-11-24, cloud container).** Repo-root `pnpm check` exits 0: typecheck and lint clean, 139 rules tests, 39 contract tests (local FHEVM, about 4 minutes; this is also `pnpm --filter @squeakeasy/contracts test`), 882 web tests with 1 skipped (the chain integration test, which needs `CHAIN_IT=1`). `pnpm build` exits 0; `check:bundles` ok (first-load 161.8 to 205.8 kB, nothing heavy loads eagerly). Not run: Playwright, screenshots, the chain integration test, anything on Sepolia.

**Specs for the owner to run** (not run here):
- Default config (`pnpm --filter @squeakeasy/web exec playwright test`): run it all, since `ONBOARDED_VERSION` changed for every spec. Most affected: `m5-smoke` (counter beat on a rival), `m5-raid` and `m7-a11y` (sepolia latency, camp note, rival sniff), `p5-sniff-revenge` (new test for #7, #8, #10, #11), `onboarding` (the v2 flag), `m5-burrow`, `p4-burrow` and `theme` (the "Noses at your door" panel and screenshots), `m7-keyboard`, `p6-upgrades` (the guards level price shows in the upgrades view).
- Gallery config (`-c playwright.gallery.config.ts`, now honours `PW_PORT`): `gallery.spec.ts` for the three new cards.
- Chain config (`-c playwright.chain.config.ts`, after `pnpm --filter @squeakeasy/contracts node` and a fresh deploy, since the contract changed): `m8-chain` (sniff and revenge refusals, sniffs on you). Also the chain integration test (`CHAIN_IT=1`, see P7 Tests).

---

## P7 Sepolia two-wallet play (2026-12-03)

Played on V2 (`0x4884…484A`) from a local production build in fhevm mode, with two Rabby wallets in Brave: A `0x3a27…77b1` ("Tester A Den") and B `0xdb52…0b15` ("Tester B Den"). Both registered, B raided A, A took revenge on B, and B started and confirmed an upgrade. Every transaction succeeded. Gas used, from the receipts:

| Call | Gas used | % of 16,777,216 | Local (P7 cost table) |
|---|---|---|---|
| `register` (A, B) | 11,912,678 / 11,912,674 | 71.0% | 10.57M |
| `raid` (B on A) | 10,396,712 | 62.0% | 11.47M |
| `revenge` (A on B) | 10,415,605 | 62.1% | 10.68M |
| `settle` (raid, revenge) | 515,485 / 417,553 | 3.1% / 2.5% | |
| `startUpgrade` / `confirmUpgrade` | 1,451,115 / 390,819 | 8.6% / 2.3% | |

`register` costs more on Sepolia than locally; `raid` and `revenge` cost less. Not sent on Sepolia this session: `rig` (seal a layout), `bank`, `raidCamp`, `sniff`.

Bugs found and fixed on branch `fix/sepolia-play`:
- **The home screen never loaded.** `fetchLogs` asked for every log since the deploy block in one `getLogs`, and publicnode refuses ranges over 50,000 blocks (`exceed maximum block range: 50000`). The deploy had passed that age, so every player was stuck on "Waking the crew…". Logs are now read in 40,000-block windows (`logWindows`).
- **Wallet gas limits went past the cap.** The app sent no gas limit, and Rabby padded `register`'s estimate to 18,012,579 (Sepolia accepted it). `send()` now sets its own limit: the estimate plus 20%, capped at 16,777,216 (`gasLimit`).
- **"[object Object]" on the gate.** A raw EIP-1193 rejection is a plain `{ code, message }`; `chainErrorText` now reads it (4001 reads as "You cancelled that in your wallet.").
- **Switching network failed silently.** When `wallet_switchEthereumChain` fails (other than a "no"), the client now offers `wallet_addEthereumChain` and, if that fails too, shows the wallet's reason.

Seen but not fixed (no reliable repro yet):
- Tab crash ("Aw, Snap!", error code 5) right after "Skip tutorial"; a reload recovered.
- After approving a connect, the gate once stayed on "Check your wallet…" with no popup and no timeout; a reload recovered.
- Rabby queued the `UserDecryptRequestVerification` signature behind its toolbar badge instead of opening a popup, so the HUD read "…" until it was signed. A hint on the HUD while a decrypt waits on the wallet would help.

## P7 Freeze prep (cloud) — done (2026-11-24)

PIVOT §6 P7, the part that can run in a cloud container: the V2 deploy path made ready and tested on a local node, the freeze polish in `apps/web`, and the docs brought in line with the code. The Sepolia deploy, two-wallet play, Playwright and screenshots were not run (the owner's call for this container); no private key was handled. **Nothing is committed**: the rename `deployments/11155111.json` → `11155111.v1.json` is staged by `git mv`, everything else is in the working tree. No `.sol` file changed, so the bytecode sizes are as in P6.

### Chain readiness
- **Local V2 deploy and integration test.** `deploy:local` deployed `SqueakeasyV2Logic` + `SqueakeasyGameV2`, and `FhevmGameClient.it.test.ts` (`CHAIN_IT=1`) passed on three fresh deployments: register, seal (plus a mismatched seal), bank, camp raid, raided while asleep with replay data, sniff (answers match rules v2), revenge, nose upgrade, log.
- **Both wallets' sides are now checked**, not just the player's: the defense report the player decrypts (the rival's route, crew, and the layout that defended, which must equal the deck slot) is checked against rules v2 `resolveRaid` (hpAfter, fork events, vaulted, stars). After revenge, the rival (wallet B, now the defender) decrypts the revenge raid's route, crew and hpAfter and gets the same values; a third dev wallet is refused.
- **Deploy path read through, not run against any network.** `deploy-sepolia.sh` takes the RPC from `SEPOLIA_RPC_URL` or builds it from `ALCHEMY_API_KEY`, asks for the key with input hidden, then runs `deploy.ts`, which deploys the library, links it with `libraries: { SqueakeasyV2Logic }`, and writes the record. The contract picks Sepolia's FHEVM settings by chain id. Two real problems, both fixed in `scripts/deploy.ts`:
  - **A V2 deploy would have overwritten the v1 baseline's record.** `deployments/11155111.json` held the P0 v1 deployment (`0xE83f…`, block 12193539). It is now `deployments/11155111.v1.json` with `contract` and `version` added. v1 deploys write `<chainId>.v1.json`; v2 keeps `<chainId>.json`, which the web app reads.
  - **A failed camp draw would have lost the address.** The record is now written before `refreshCamps`, and a failed draw no longer stops the script (the first camp raid draws the camps anyway).
- On Sepolia the script also prints the four `NEXT_PUBLIC_*` lines for the web app. The record holds the contract name, version, address, library address, game clock, deploy block and date. `apps/web/.env.example`: a stale "SqueakeasyGame" comment fixed, and a commented-out, deploy-only `ALCHEMY_API_KEY` added.
- **Sizes (before the owner decisions; now 24,473, 103 left):** `SqueakeasyGameV2` 24,336 bytes (240 left under 24,576; init code 25,215 of 49,152), `SqueakeasyV2Logic` 13,396. **Cost** (local, worst case over the suite): `raid` 12.02M HCU (60%) and 11.47M gas (68% of 16,777,216), `raidCamp` 12.23M / 11.00M, `revenge` 12.02M / 10.68M, `register` 9.33M / 10.57M, `rig` 6.59M / 7.72M, `sniff` 0.43M / 1.17M. The deploy is 2.95M (library) + 5.39M (game) + 8.1M (camp draw) gas. Full table in `docs/CHAIN.md`.
- Files: `packages/contracts/scripts/deploy.ts`, `packages/contracts/deployments/11155111.v1.json` (renamed), `apps/web/src/client/chain/FhevmGameClient.it.test.ts`, `apps/web/.env.example`, `docs/CHAIN.md`.

### Docs
- **`SPEC.md` §4, §5 and §12 amended for v2 as shipped** (PIVOT §3.3): rules v2 and `DEFAULT_RULES` (with `hitDropsSlice` and the quarter vault), the v2 `GameClient` (manifest, crew, sniff, revenge) and the mock, and the V2 contract (linked library, call surface, ACL, sniff answers for the asker only, revenge). §1's non-goals are unchanged. §9.2 notes the low-HP pause at 0.3 s as "amended in P4, pending owner confirmation".
- **`docs/CHAIN.md`:** a "Deploy V2 to Sepolia" section (what you need, the command, the printed output, the record, the web env), "The v1 baseline (P0), from a checkout of main" (git worktree steps, tag `v0-baseline`), a sizes-and-costs table, and the integration test's new checks. Checked against `deploy.ts`, `deploy-sepolia.sh` and the contract.
- **`docs/PIVOT.md`** checked against the code. §2.9 already listed the round-5 quarter vault; it now also gives the `budget` upgrade's 12 → 15 and a "shipped details" bullet (whisker regen, the revenge token's 1,440 game minutes and no token back, no camp sniffs on chain, a locked crew element fighting as plain). §3.2 names a guard's two covering spots (*L* and *L*−1), which closes P2's follow-up question. §3.3 says where v2 resolution lives (the linked library).
- This file: status table, the new owner checklist, and one deduplicated list of open questions.

### Freeze polish (apps/web)

The part of PIVOT §6 P7 that needs no chain: no hatch fills, a SPEC §11 read-through of the v2 screens, and a copy pass. The contracts and `client/chain` weren't touched.

- **No hatch fills anywhere.** Every diagonal `repeating-linear-gradient` is gone, and the `--tex-hazard`, `--surface-hatch` and `--surface-stripes` tokens with it. `ui/kit/kitStates.test.ts` fails if a diagonal stripe comes back in any `.css`, `.ts` or `.tsx` under `apps/web`.
  - **Loading** (`HudButton`, `HudTile`): the keycap or crate sinks into its socket under an ink wash that breathes (opacity only). The spinner is replaced by `InkDots`, three dots that swell in turn. Under reduced motion they stay still as "...". Focus stays on the control (`aria-disabled` + `aria-busy`, as before).
  - **Disabled ("not yet")**: flattened into its socket, dimmed and desaturated, with a pencilled dashed line inside the face, so the state reads by shape as well as colour. Same for the global `.btn`, which gets a dashed border.
  - **Others:** the locked slot tab is a plain, dimmer tab (dashed edge and padlock, as before). The raid-notice stripe is a red cloth ribbon. The chain gate error is a red-edged paper slip. The upgrade build bar has a lamp-shine sliding along it, and the building card and home build bars are a builder's rule (yellow tape with ink ticks).
  - The `UI kit states (P7)` section in `/dev/gallery` shows every button variant and a tile as ready, loading and not yet ("Next state"), plus the ink dots.
  - Sheen glints still use `skewX` (ui-revision rule 1 exempts light streaks), and so does the bandit camp's flag wave (it's art).
- **Accessibility (SPEC §11, read through, not run):** labels, roles, the cell grid's keyboard path, 44 px targets and reduced motion held up on the editor, crew, sniff, route, replay, report, upgrades and tutorial. Two fixes:
  - **Sniff:** Ask disables itself while it runs and stays disabled once its question is answered, which dropped keyboard focus to `<body>`. Focus now goes back to Ask if it can be pressed again, or else to the answers notebook (`focusAfterSniff`, unit tested).
  - **Result card:** focus lands on it when the replay ends, but only the title was read. The card is now described by its story line too.
- **Copy:** "Practice token" → "Practice grudge", and the tutorial's "banked a revenge token" → "earned a grudge to settle" (a unit test keeps "token", "money" and "coins" off the revenge slip). In `copy.ts`, "Nobody can scout you" contradicted v2's scouts, so it is now "Nobody sees your layout", and it explains that a sniff's answer is the sniffer's alone. The intro now says traps and guards, the loop's raid step says "crew + route", and the Keen nose blurb is clearer.
- **Gates:** `pnpm check` (131 rules tests, 851 web tests), `pnpm build` and `check:bundles` pass. Playwright wasn't run in this container. Specs touched by these changes: `gallery.spec.ts` (new section and actions), `p5-sniff-revenge.spec.ts` and `onboarding.spec.ts` (sniff focus, practice slip), `m7-a11y.spec.ts` and `m7-keyboard.spec.ts` (disabled/loading looks, focus), `p6-upgrades.spec.ts` (loading state, bar), `m5-shell.spec.ts`, `m6-hud.spec.ts` and `theme.spec.ts` (screenshots of buttons, tiles and the notice), plus `p4-replay.spec.ts`, `replay.spec.ts` and `m5-raid.spec.ts` (result card).
- Files: `apps/web/src/ui/kit/` (`button.module.css`, `tile.module.css`, `misc.module.css`, `HudButton.tsx`, `HudTile.tsx`, `index.ts`, and new `InkDots.tsx`, `gallery.tsx`, `kitStates.test.ts`), `src/dev/gallery/registry.ts`, `app/globals.css`, the `hud`, `burrow`, `upgrades`, `home` and `chain/gate` CSS modules, `UpgradesView.tsx`, `upgrades/effects.ts`, `raid/SniffPanel.tsx`, `raid/sniffCopy.ts`, `raid/sniff.test.ts`, `replay/ResultCard.tsx`, `burrow/RevengeSlip.tsx`, `tutorial/Tutorial.tsx`, `src/copy.ts`, and `docs/ui-revision.md`.

### Tests
- `pnpm --filter @squeakeasy/contracts test`: 36 passing (about 4 minutes).
- Repo-root `pnpm check` exits 0 with both parts in the tree: 131 rules tests, 36 contract tests, 851 web tests (1 skipped: the chain integration test). New: 7 tests in `kitStates.test.ts`, 2 in `sniff.test.ts`.
- `pnpm build` and `pnpm --filter @squeakeasy/web check:bundles` pass (first-load sizes 160.7 to 204.6 kB; nothing heavy loads eagerly).
- Chain integration test (`CHAIN_IT=1 NEXT_PUBLIC_CHAIN_MODE=fhevm pnpm vitest run src/client/chain/FhevmGameClient.it.test.ts` in `apps/web`): passed on three fresh `deploy:local` runs, the last with the edited `deploy.ts`. `SQUEAKEASY_CONTRACT=v1 deploy:local` wrote `31337.v1.json` and plain `deploy:local` wrote `31337.json`, both with camps drawn (the local files were cleaned up afterwards).
- **Not run:** Playwright, screenshots, anything on Sepolia. Specs these changes touch: `gallery.spec.ts` (new kit-states section), `p5-sniff-revenge.spec.ts` (Ask focus rescue), `onboarding.spec.ts` (practice slip, "grudge" line), `m7-a11y.spec.ts` and `m7-keyboard.spec.ts` (disabled and loading states, result card focus), `p6-upgrades.spec.ts` (building card, bar shine), the screenshot specs `m5-shell`, `m5-burrow`, `m6-hud`, `m6-portrait`, `theme`, the result-card specs `p4-replay`, `replay`, `m5-raid`, `m5-smoke`, `p4-raid`, and `m8-chain` (shares the sniff panel and result card).

---

## P6 Upgrades, tutorial, balance re-run — done (2026-11-24)

PIVOT §6 P6 (with §2.7, §2.9 and §3.3): the v2 upgrade keys end to end, Heist school on rules v2, and the simulation re-run on the final constants. Built in three steps (balance, upgrades, tutorial), then a review. Nothing is committed beyond the wip commits (`14195a2`, `99bee04`, `083664c`) and the uncommitted tutorial and review fixes.

### Gate result (round 5, 20,000 raids per raider × defender pair, `docs/balance/report.md`)

Round 5 is round 4 plus one constant: **a vaulted raid takes a quarter of the vault, not half** (`VAULT_LOOT_DIV` = 4, `vaultLootDiv: 4` in `DEFAULT_RULES`). Damage, guard damage, budget and piece costs are unchanged. All six rounds were re-run at 20,000 raids (rounds 3 and 4 match the old report exactly; rounds 0–2 now include the scout variants and keep their verdicts).

| Round | What changed | G1 | G2 | G3 | G4 | G5 | G6 |
|---|---|---|---|---|---|---|---|
| 0 | PIVOT §2 starting values | ❌ | ✅ | ✅ | ✅ | ✅ | ❌ |
| 1 | damage 40 → 50, guards 30 → 35 | ❌ | ✅ | ✅ | ✅ | ✅ | ❌ |
| 2 | budget 10 → 12 | ❌ | ✅ | ✅ | ✅ | ✅ | ❌ |
| 3 | a hit costs that fork's pantry slice; scout sniffs | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ |
| 4 | the vault sniff costs both whiskers | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ |
| 5 | **a vaulted raid takes a quarter of the vault** | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

Round 5 (final) in detail (round 4 in brackets):

| Gate | Measured | Result |
|---|---|---|
| G1 Does information pay? | Manifest +29.1% over blind. With scouts + the vault question: whisker 1 +9.6%, whisker 2 **+6.6%** (+10.9%; gate ≥ 5%) | ✅ (thinnest margin) |
| G2 Does crew choice matter? | Best crew 1120 vs worst 685 gold: +63.6% | ✅ |
| G3 Any dominant strategy? | Top crew best against 1 of 6 defender bots; `spreader` is the best defence against 17 of 19 raider bots | ✅ |
| G4 Does the defender have a game? | Adaptive re-rig cuts the repeat raider's second raid by 80.3% | ✅ |
| G5 Snowball | Second raid of an unchanged layout **+21.8%** (+28.7%; limit 25%) | ✅ |
| G6 Sanity | Blind vs random 1.72 stars. Vault rate: manifest 21.9%, 1 whisker 24.0%, 2 whiskers **28.8%** (36.1%; limit 35%) | ✅ |

**All six gates pass on round 5.** Beside G5, not a gate: `repeat-deck` (the second raid meets the next of three slots the same defender built) gains −0.1% raiding the new slot fresh and −19.3% reusing the first raid when the manifest matches. A defender who copies one layout into every slot still faces the full G5 snowball.

### Done
- **Balance** (`packages/rules/sim/`, `docs/balance/`):
  - Exploration at 1,000 raids per pair: budget 10 or 14, damage 60/40 or 75/50, guard damage 45, weak ×3, guards costing 4 and spikes costing 2 moved G5 by a point or two; guards at 4 got G5 to 24.2% but left G6 at 37.1%. Only the vault's weight moved both. A third would leave G5 at about 24%, so a quarter, which also keeps the contract a shift.
  - New round "round 5" in `rounds.ts`, the `repeat-deck` variant (kept out of the gate raider list by `report.ts`, so no gate definition changed) with a per-defender table, and the sim README.
  - `docs/PIVOT.md` §2.9: a vault-share bullet and "Settled in P6".
- **Contract** (`SqueakeasyV2Logic.resolve`): `FHE.shr(vault, uint8(2))` instead of `uint8(1)`, no bytes and no HCU added. The parity test derives the camp vault with `VAULT_LOOT_DIV`. `rig` now applies a finished build first (`_finishBuild`, 9 bytes), so a new slot or piece works without a poke. Sizes: `SqueakeasyGameV2` 24,336 bytes (240 left under 24,576), library 13,396.
- **Upgrades end to end** (keys `cap`, `prod`, `slot`, `kinds`, `crew`, `budget`, `nose`; `trap` and `hp` gone):
  - `/upgrades` cards: level "N of M", the next level in plain words (`upgradeStep`: headline and detail), cost, build time, "Now: …", and a UI-kit preview (`UpgradePreview`: piece chips, element medals, budget pips, whiskers). A "what changed" toast when a build lands (`upgradeFinishedNote`).
  - Every number comes from rules v2 `UPGRADES`, `KIND_UNLOCKS`, `CREW_UNLOCKS`, `budgetFor`, `whiskerCap`; the mock and the chain client use the same tables. Lock notes in the rig kit and crew tray now name the level the card shows ("comes with Trap kinds level 2" for the axe), one level off before.
  - Chain client: a build past its finish time counts as done (`settledLevels`) for seal, raid and screen state, and `settledDeckSize` shows layout 4 as soon as a slot build is due (the contract's `rig` accepts slot 4 then).
  - Parity: `apps/web/src/client/upgrades.parity.test.ts` (mock vs rules, every level of every key, cost and time), the contract suite's "pure rules" check and levelUp build-timer check (contract vs rules), `packages/rules/test/v2/upgrades.test.ts` pinning `UPGRADES` and the unlock helpers to PIVOT §2.7, and a test pinning the workshop intro's "1 to 8 hours" to the real build times.
  - `/dev/gallery`: one "next level" work order per track with play buttons.
- **Heist school on rules v2** (details in the [Onboarding section](#onboarding-heist-school-featonboarding--done-2026-11-23-awaiting-review)): Nyx's manifest (5 frost vents and a spike), an ember crew, one scout down lane 2 through F1–F3 (answer read back and pinned on the board), the raid; then the real rig kit with a 12-point budget and the manifest preview; Nyx's frost, iron, frost crew goes down by F3 on every full rig; the report with Nyx's crew and a practice revenge slip; buying Trap kinds Lv 2 (the swinging axe). Outcomes come only from `resolveRaid`, `answerSniff`, `manifestOf`, `issueRevenge` and the editor's `placeAt`. With the quarter vault share, a perfect raid on Nyx takes 225 vault gold (was 450).
  - Shared changes: `EditBoard.setPieces` accepts a draft with no vault yet; `ReportCard` and `RevengeSlip` take `practice` (token and countdown, no "Take revenge" link); the defended line now says "Your pieces stopped them" on /burrow too.

### Review (2026-11-24)
Read the P6 code (sim, report, constants, contract, `/upgrades`, mock, chain client, tutorial) against CLAUDE.md, PIVOT §2.7, §2.9 and §3.3, and SPEC §11. Playwright and screenshots were not run.
- **Report vs data vs code agree.** `docs/balance/report.md` regenerates byte for byte from `docs/balance/results.json` (`sim --from`). Round 5's saved config is `DEFAULT_RULES` (HP 100, damage 50, guards 35, weak ×2, costs 1/2/3, budget 12, hits drop the slice, vault ÷ 4, vault sniff 2 whiskers), and the contract has the same: `PIECE_DAMAGE` 50, `GUARD_DAMAGE` 35, `RIG_BUDGET` 12, `shr(vault, 2)`, `SNIFFS_PER_SEAL` 2.
- **Upgrades agree** across rules (`UPGRADES`), the mock, the contract (`upgradeMax` 4/4/1/3/2/3/2, `upgradeCost` 200·l, 300·l, 800, 250·l; `upgradeMinutes` 90·l, 120·l, 180, 60·l) and the UI copy, which is generated from the same tables.
- **The tutorial teaches the v2 loop** (manifest, crew, scout, budget, revenge, a new upgrade) and recomputes nothing; its 20 unit tests check the scout answer, the counter beat, the vault, Nyx going down by F3 on every full rig, and the purchase.
- **Voice and art:** short coach lines, "gold" throughout; procedural art and UI-kit pieces only, no images added, no skewed plates or hatch fills (the case file uses ruled paper).
- **SPEC §11 by reading code:** locked crew elements and pieces stay focusable with their reason; meters and build status are `aria-live`; the skip dialog is an `alertdialog` with focus on "Keep playing"; previews are `aria-hidden` because the card's words say the same; the replay keeps its controls and log.
- **Fixed in the review:**
  - Stale comments: `constants.ts` still called the new tracks' costs and the whisker regen "placeholders until P6", and the contract called its combat values "the round-4 values". Reworded; no code or bytecode size change.
  - The tutorial's overnight gold was a literal `8 * 120`; it now reads `PRODUCTION_PER_HOUR[0]`.

### Tests
- **`pnpm check`** passes: 131 rules tests, 36 contract tests and 842 web tests (1 skipped: the chain integration test, which needs `CHAIN_IT=1` and a fresh `deploy:local`).
- **`pnpm --filter @squeakeasy/contracts test`**: 36 passing, including 200-raid rules parity, the privacy property, sniff, revenge, the upgrade cost/time check and "rig applies a finished build first".
- **`pnpm build`** passes, and so does the bundle check: no route loads pixi, gsap, howler, viem or the SDK up front (/tutorial first load 204.4 kB gzip, /upgrades 173.7 kB).
- **HCU** unchanged: `raid` 12,020,148 HCU (39.9% headroom), `raidCamp` 38.8%, `rig` 67.1%, `sniff` 97.8%, `revenge` 39.9%.
- **Playwright was not run.**

### Specs to run locally
- Default config: **onboarding** (rewritten for the v2 tutorial; rewrites `docs/shots/onboarding-*.png`), **p6-upgrades** (new), p4-replay and replay (vault loot is now a quarter), m5-raid (result card "from the vault"), p5-sniff-revenge (revenge slip gained `practice`), m5-shell, m5-burrow, p4-burrow, p4-raid, m5-smoke, m7-a11y (changed report card and revenge slip; it does not visit /tutorial).
- `-c playwright.gallery.config.ts`: gallery (upgrade work orders).
- `-c playwright.chain.config.ts`: **m8-chain** (buys Trap kinds and checks the axe on chain; the V2 library changed). Start `pnpm --filter @squeakeasy/contracts node` first.
- Ideally the full suite: `pnpm --filter @squeakeasy/web exec playwright test`. Afterwards `git checkout -- docs/shots` restores the old screenshots if you don't want them.
- axe on `/tutorial`'s new steps is not covered by any spec yet.

### Open questions
1. **A quarter of the vault.** Banked gold is twice as safe and vault rewards halve (Nyx's vault pays 225, not 450). No other constant fixed G6 while keeping half. Accept?
2. **G1's second whisker is now +6.6%** (gate ≥ 5%). Any later cut to the vault's weight could push the vault question under the gate.
3. **Deck rotation** removes the repeat snowball unless a defender fills every slot alike. Should the rig screen or the tutorial nudge players to vary their slots?
4. **Upgrade prices are untuned.** The sim does not model upgrades; guards (Trap kinds level 4) cost 900 gold and 4h 30m, the same step as the other tracks, which may be cheap for the strongest unlock.
5. **Whiskers right after a `nose` build on chain:** the client shows the new cap at once but cannot predict the extra whisker the contract adds when it applies the build (`getPlayer` has no `whiskersAt`). Accept, or add a view (240 bytes left)?
6. **No single test spans rules, mock and contract**; parity is mock vs rules plus contract vs rules. Enough?
7. **Tutorial:** the scout question is fixed (lane 2, F1–F3); sealing needs all six forks filled (that guarantees Defended); Nyx's counter-raid takes no gold once the pantry is banked. Keep all three?
8. **`ONBOARDED_VERSION` is still `'1'`**, so players who finished the v1 tutorial skip the new one. Bump before launch?
9. **/tutorial loads `ui/raid/raid.module.css`** for the crew cards; the CSS cost is not measured.

---

## P5 Sniff + revenge — done (2026-11-24)

PIVOT §6 P5 (with §2.5, §2.6 and §2.9): the scout and the vault question, whiskers, and the revenge raid, in mock mode and on the local FHEVM chain. Built in four steps (rules, contract, web on the mock, chain client), then a review. Nothing is committed beyond the wip commits (`bc4b5f6`, `326b025`) and the review's uncommitted fixes.

### Done
- **Rules v2** (`packages/rules/src/v2/sniff.ts`, `whiskers.ts`, `revenge.ts`):
  - `SniffQuestion` is `{ family: 'scout'; lane; from: 0 | 3 }` or `{ family: 'vaultUpper' }`; the element family is gone from the shipped API (the sim keeps a local copy for its report). A scout answers a 3-bit mask (bit i set when fork from+i covers the lane: any piece, guards on either of their lanes); the vault question answers 1 or 0.
  - `answerSniff`, `scoutMask`, `sniffCost` (scout 1 whisker, vault 2), `isValidSniff` (safe on untrusted input), `describeSniff`, `describeSniffAnswer`, `scoutForks`, `scoutBlocked`.
  - `packSniff` / `unpackSniff`: one byte of calldata. Bits 0–1 are the family (1 vault, 2 scout; 0 and 3 are refused), bits 2–3 the lane, bit 4 the start. The vault byte must be exactly 1.
  - Per seal: `sealSniffRoom` and `sniffProblem` (player-facing reasons, in the contract's revert order). `SNIFFS_PER_SEAL = 2` counts whiskers per raider per seal: the vault question or two scouts.
  - Whiskers: `whiskerCap` (3 + 1 per `nose` level), `whiskersAt`, `settleWhiskers`, `spendWhiskers`. Lazy regen of one per `WHISKER_REGEN_MIN` (240) game minutes; the clock restarts when spending from full, like energy.
  - Revenge: `issueRevenge` (rival raids only; camps, self-raids and revenge raids earn none), `revengeStatus` / `revengeMinutesLeft` with `REVENGE_TTL_MIN` (1,440), `revengeProblem`, single-use `useRevenge`, `raidEnergyCost` (0 for revenge) and `shuttersBlock` (false for revenge).
  - The sim answers scouts and the vault question through `answerSniff`. Round 4 at 150 raids per pair is byte-identical before and after (apart from the timing field).
- **Contract** (`SqueakeasyGameV2` + `SqueakeasyV2Logic`; v1 `SqueakeasyGame.sol` and its ABI are untouched):
  - `sniff(target, question)`: the packed byte is checked in plaintext (`BadSniff` for every byte `unpackSniff` refuses, all 256 tried), then `SelfSniff`, `NotRegistered`, `SniffLimit`, `OutOfWhiskers`. The answer is computed under encryption from the target's next-defending seal (so a layout that doesn't match its manifest reads as empty) and is allowed to the contract and the asker only.
  - `Sniffed(sniffId, asker, target, slot, question, answer)` tells the defender who asked what; they can't read the answer. Reads: `sniffRoom`, `sniffAnswer`, `sniffCount`.
  - The per-seal count is per asker, per slot and per seal epoch (every rig of a slot bumps it), so a re-seal starts it over and deck rotation moves to another seal.
  - Whiskers are a public counter per player (`whiskersOf`, `whiskerCap`, and three new `getPlayer` fields). Energy and whiskers share one regen helper; energy behaves as before.
  - `revenge(tokenRaidId, encRouteCrew, proof)`: raids the original raider through their shutters at no energy cost, otherwise a normal raid (next slot, loot, their shutters reset, deck rotates, settles for trophies). Errors `NoRevenge`, `RevengeUsed`, `RevengeExpired`. The raid record gains `revenge` and `revengeUsed`; `RevengeTaken(tokenRaidId, raidId)` is emitted. A revenge raid earns no token back.
  - Size: the game contract is 24,327 bytes (249 under the limit); upgrade payment and bank maths moved into the library. Cost: `sniff` 434,092 HCU (97.8% headroom), `revenge` 12,020,148 HCU (39.9%); `raid`, `raidCamp` and `rig` are unchanged.
- **GameClient + MockGameClient:**
  - `sniff(targetId, question)` → `SniffReceipt`, `getSniffs(targetId)`, `revenge(raidId, route, crew, onProgress?)`. `PlayerState` gains whiskers and `revenge` tokens; `TargetSummary` gains `sniffsLeft` (and, from the review, an optional `sniffable`); `DefenseReport` and `RaidResult` gain revenge fields.
  - The mock uses the rules helpers throughout: whiskers regrow in game time, sniffs are counted per target per seal id (a re-rig, a new day's camps or deck rotation means a new seal), answers come from `answerSniff` on the effective layout, refusals use `sniffProblem`. Incoming raids now come from the three mock rivals and each earns a token; a revenge raid needs no energy, ignores shutters, is single use, expires after a game day and survives a reverted raid. P4 saves are filled in on load.
- **FhevmGameClient on V2:** the `CHAIN_V2_PENDING` stubs are gone. Seal, raid, camp raid, revenge, sniff (user-decrypt as the asker), whiskers from `getPlayer`, revenge tokens from the event log, `sniffRoom` on target cards, v2 upgrade keys, sniffs and revenge in the log, and a clear refusal of a non-V2 address on connect. `deploy.ts` deploys the library and V2 by default (`SQUEAKEASY_CONTRACT=v1` for v1). Camps can't be sniffed on chain.
- **UI:**
  - **Sniff panel** on /raid (`ui/raid/SniffPanel.tsx`): whisker counter with cost preview, sniffs left on this seal, eight scout chips and the vault tag, locked choices `aria-disabled` with the rules' reason, the ask button, a live status line and an "Only you can read these" list.
  - **Board hints** (`scene/sniffHints.ts`, `RouteBoard.setHints`): pack D's scout marker on each fork a scout walked and the sniff puff's yes/no tag over the top two doors, plus "sniff: …" cell labels. They repeat the player's own answers; nothing is recomputed.
  - **Revenge slip** on the defense report (`ui/burrow/RevengeSlip.tsx`): pack D's stamp on a small lazy Pixi canvas, time left, a "Take revenge" link to `/raid?revenge=<raidId>`, and "Revenge taken" / "That grudge has gone cold". On /raid the link opens the crew step on that rival; the launch tile reads "free · revenge" and the result card says "Revenge served."
  - **Gallery:** a "Sniff + revenge (P5)" section with the sniff panel and the revenge slip, each with play buttons.

### Review (2026-11-24)
Read the P5 code across the rules, the contract, the mock, the chain client and the UI against CLAUDE.md and PIVOT §2.5, §2.6, §2.9 and §3.2. Playwright and screenshots were not run.
- **The asker alone reads an answer.** The contract allows the answer handle to itself and `msg.sender` only (contract test: the defender, a third party and public decryption are refused; the chain integration test repeats it for the defender). The chain client user-decrypts only `Sniffed` events where it is the asker; its decrypt cache is in memory and cleared on wallet change. Answers are never logged, never sent to `console`, and only kept in the asker's own mock save.
- **Mock, contract and rules agree** on answers (48 random contract cases and the chain integration test against `answerSniff`; the mock calls `answerSniff`), costs (1 and 2), the cap (3 + `nose`), regen (240 game minutes, clock restarts from full), the per-seal limit and its reset, the revert/refusal order, and revenge (token on a rival raid, 1,440-minute window, single use, no energy, ignores shutters).
- **Fixed in the review:**
  - **Revenge raids earned a token back in the rules** but not on the contract. `issueRevenge` now takes `revenge?: boolean` and returns null for a revenge raid; the mock passes it. New test in `revenge.test.ts`.
  - **The mock's sniff handle was derived from the answer** and shown in the log. A real handle reveals nothing, so it is now derived from the question. New test: two layouts with different answers give the same handle and log line.
  - **Whiskers after a `nose` upgrade differed.** The mock restarted the clock when the upgrade finished with whiskers full; the contract and rules v2 `whiskersAt` keep the clock's phase, so the extra whisker can arrive at once. The mock now matches; the test compares it with `whiskersAt` step by step.
  - **Chain mode showed a dead sniff panel on camps** ("No sniffs left on this seal"). `TargetSummary.sniffable` is false for chain camps and /raid hides the panel there. The mock still lets you sniff camps (see the questions).
- **The UI shows answers as hints only.** The panel words answers with `describeSniff` / `describeSniffAnswer`, the board marks come from `sniffHints` over the player's own records, and no screen calls `answerSniff` or `resolveRaid`.
- **Privacy rule holds otherwise.** Revenge raids use the normal raid path (replay data for the two players only, intel from `revealedCells`). The rules' sniff property test (a scout answer depends only on whether its own forks cover its lane; the vault answer only on the top two lanes) and the mock's receipt property test are green, and so are the walked-path privacy tests.
- **v1 untouched:** no diff to `SqueakeasyGame.sol` or its ABI since P4; its 10 tests pass.

### Tests
- **`pnpm check`** passes: 124 rules tests, 35 contract tests (10 v1, 25 V2) and 806 web tests (1 skipped: the chain integration test, which needs `CHAIN_IT=1` and a fresh `deploy:local`).
- **`pnpm --filter @squeakeasy/contracts test`**: 35 passing.
- **`pnpm build`** passes, and so does the bundle check: no route loads pixi, gsap, howler, viem or the SDK up front (/raid first load 192.6 kB).
- **Chain integration test** (`FhevmGameClient.it.test.ts`) passed during the chain step on two fresh local deployments: register → seal → bank → camp raid → raided while asleep → sniff → revenge → upgrade → log.
- **Playwright was not run.** Specs to run locally:
  - Default config: **p5-sniff-revenge** (new), **m7-a11y** (changed: revenge slip and two axe audits with the sniff panel), m5-raid, p4-raid, m5-smoke, m5-burrow, m7-keyboard (more Tab stops before the grid), m6-portrait (the sniff panel sits above the board on phones), m7-perf.
  - `-c playwright.gallery.config.ts`: gallery (two new entries), p4-replay, m8-gate (connect now refuses a non-V2 address).
  - `-c playwright.chain.config.ts`: **m8-chain** (rewritten for V2: sniff and revenge). Start `pnpm --filter @squeakeasy/contracts node` first; the web-server step runs `deploy:local`.
  - After a run, `git checkout -- docs/shots` restores the old screenshots (P5 writes P5-raid-sniff, P5-burrow-revenge and P5-chain-sniff).

### Open questions
1. **Camp sniffs.** The mock lets you sniff camps; the contract only sniffs registered players, so chain mode hides the panel on camps. Add camp sniffs to the contract (249 bytes left), or refuse them in the mock too?
2. **Sniffing through shutters.** Allowed in the rules, mock and contract. While shutters are down the defender can re-seal for free, which resets the asker's count but leaves their whiskers spent. Should shutters block sniffs?
3. **`SNIFFS_PER_SEAL` counts whiskers** (2: the vault question or two scouts), as in the sim's round 4 and PIVOT §2.9. Confirm.
4. **Repeat raids and tokens.** Each rival raid earns its own token, so one raider's repeat raids stack several. Keep that, or keep only the newest?
5. **Contract size.** 249 bytes left and the library's `resolve` is at the edge of stack-too-deep. P6 or P7 contract work needs to move more into a library or slim `getPlayer` (about 1.7 KB).
6. **Nose upgrade display gap on chain.** Just after a `nose` upgrade finishes, the client shows the new cap before the contract applies it (on the player's next transaction).
7. **The defender's side of a sniff** (PIVOT §2.5: they see they were sniffed and what was asked) shows in the chain log only. Mock rivals never sniff you. Worth a line on /burrow for the demo?
8. **Revenge entry points.** Revenge starts only from the defense report. Should the rival's card on /raid offer it too, and should target cards show sniffs left?
9. **The revenge stamp's own Pixi canvas** is a second WebGL context on /burrow. Keep it or use a DOM stamp?
10. **Sepolia needs a V2 deploy** before chain mode works there; the web app refuses the v1 address on connect. `deploy:sepolia` now deploys V2 by default, and the header comment of `deploy-sepolia.sh` still says SqueakeasyGame.
11. **RPC load on Sepolia.** Revenge tokens and the log are rebuilt from the event log with a `getPlayer` per name lookup; may be slow with many events.

---

## P4 Screens on the mock client — done (2026-11-23)

PIVOT §6 P4: the v2 burrow editor, target cards with the public manifest, the crew picker, and replays with the three new beats (counter, weak hit, guard fight), all on `MockGameClient` running rules v2. Built as a foundation step (client, mock and shared contracts) and then three pieces with separate file ownership (burrow editor, raid manifest + crew picker, replay beats), followed by integration and a review. Nothing is committed yet beyond the wip commits.

### Done
- **GameClient v2** (`client/GameClient.ts`):
  - `sealLayout(slot, layout, manifest)` and `raid(targetId, route, crew, onProgress)`, plus `PLAIN_CREW`.
  - `PlayerState` gains `rigBudget`, `unlockedKinds` and `crewElements`, with the v2 upgrade keys (`cap`, `prod`, `slot`, `kinds`, `crew`, `budget`, `nose`).
  - A deck slot is `{layout, manifest, saved}`. `TargetSummary.manifest` replaces `trapLevel` and `trapDamage`. `IntelDot`, `RaidResult` and `DefenseReport` carry the event kind, the crew and the v2 outcome.
- **MockGameClient on rules v2** (`DEFAULT_RULES`):
  - Every layout comes with a manifest that is valid for its owner. Auto-fill and rival re-rigs use `client/layouts.ts` (random, stacker, spreader and guards styles).
  - Rivals: nyx.eth (stacker, kinds level 2), tala.base (level 0), 0xmarites (guards, kinds 3, budget 2). Camps get 6, 8 and 10 rig points.
  - Sealing runs `manifestProblem`; a layout that doesn't match its manifest is accepted but defends nothing, as on the contract. Raids check `crewAllowed`. Intel comes from v2 `revealedCells`.
  - Storage moved to `squeakeasy.mock.v2`. A v1 save is dropped.
- **FhevmGameClient** still talks to contract v1. Reads are mapped onto v2 shapes; the v2-only choices (pieces other than spikes, a crew with an element, the `kinds`, `crew`, `budget` and `nose` upgrades) fail with `CHAIN_V2_PENDING`. Chain mode moves to v2 in P5.
- **/burrow editor** (`ui/burrow/editor`):
  - A rig kit: piece palette (paper tags with costs, locked tags say why), a "Clear fork" tag, and budget pips with a preview of what the picked piece would add.
  - A manifest slip showing what rivals will read, the points spent and why a seal is refused.
  - Edits come from `placeAt`: locked pieces and over-budget edits are refused with a toast. Guards that wrap from lane 4 to lane 1 are listed.
  - The packed-bits panel shows the v2 32-bit register.
- **/raid** (`ui/raid`):
  - Target cards show the manifest (piece tags and counts) and its rig points. The dossier gives the v2 damage numbers and crew HP.
  - A crew step between the target and the route: three pinned cards in lead order, an element tray for the picked mouse (locked elements stay focusable and say why), and the target's case file with the matchups its pieces touch. The case file restates `BEATS` and `PIECES` only and never predicts a fork.
  - The route and crew go into one euint32 (`packRoute(route, crew)`); the stepper and the home explainer say so.
- **Replay v2** (`replay/looks.ts`, `plan.ts`, `compile.ts`, `scene/replayStage.ts`):
  - Each reached fork gets a look (clear, counter, hit, weak hit, guard fight), with the lead mouse rotating (mouse i leads forks i and i + 3).
  - Counter: the lead's gear move, the piece's countered state, an element burst and its sound. Weak hit: a bigger shake, stars and a burst. Guard fight: alert, squeak and strike.
  - Gold per fork comes from the rules helper `lootAt`. Narration and the result card's matchup line read the plan's looks.
  - The defense report shows the attacker's crew (a handle in observer view) and the defending layout's manifest.
- **Upgrades** use the seven v2 tracks. The tutorial sandbox runs on v2 with spikes and a plain crew (its rework is P6).
- **Gallery:** the editor pieces, crew picker and replay scenarios (six new ids, including a counter and a guard hit) are in `/dev/gallery` and `/dev/replay`.

### Review (2026-11-23)
Read the P4 code in `apps/web` against CLAUDE.md, SPEC §11 and PIVOT §2–§3. Playwright and screenshots were not run (you run the specs locally).
- **Outcomes come only from GameClient.** Screens and the scene render what the client returns. The editor, crew step and target cards call rules helpers (`manifestOf`, `budgetOf`, `manifestProblem`, `BEATS`) to check edits and word the public tables; none of them resolves a raid. Fixed one leftover: the result card worked out the defender's trophy change from the stars (v1 `defenderTrophyDelta`). It now shows `DefenseReport.trophyDelta`, carried through a new optional `ReplayInput.defenderTrophyDelta` (`replay/inputs.ts`). Dev scenarios with no report still fall back to the rules' table.
- **Privacy rule holds.**
  - The raider's replay input never carries a layout (new test `replay/inputs.test.ts`).
  - The raider's stage builds art only in walked cells of reached forks. It draws only what (route, crew, outcome) imply: the hazard the lead beats on a counter, the element that beats the lead on a weak hit, a guard of the lead's element or a shadowed guard on a guard hit.
  - Nothing is drawn past the fork where the crew fell. `revealedCells` and `eventAt` return nothing for unreached forks.
  - The existing tests stay green: "NO-REVEAL RULE" and "RAIDER PRIVACY: different layouts with the same outcome build and play the same raider replay".
  - Intel dots come from `revealedCells`.
- **Accessibility (by reading the code):**
  - Every new control is a real button with a name. Toggles use `aria-pressed`. Locked tags, elements and crew cards are `aria-disabled`, stay focusable and carry a "Not yet" note.
  - The crew summary is `aria-live`. Manifest rows are labelled lists, and the decorative stats have screen-reader text.
  - Targets meet 44 px: piece tags 44, element tickets 56, crew cards 168.
  - CSS animations are covered by the global reduced-motion rule, and the replay beats take `reducedMotion`.
  - The board editor goes through the existing `CellGrid` (Enter picks a cell).
- **Voice and art:** no player-facing "tokens", "money" or "coins". The new pieces are tags, tickets, pinned cards and a felt tray, with no skewed plates or hatch fills. The raid room's repeating gradients are horizontal paper lines and pleats.
- **Mock mode:** `getClient()` defaults to `MockGameClient` unless `NEXT_PUBLIC_CHAIN_MODE=fhevm`. No wallet is needed.

### Tests
- **`pnpm check`** passes: 89 rules tests, 765 web tests (1 skipped) and 28 contract tests.
- **`pnpm build`** passes, and so does the bundle check: no route loads pixi, gsap, howler, viem or the SDK up front.
- **Playwright was not run for this review.** An earlier run in the 4-core cloud container failed 21 of 52 tests, all on timeouts and stage-timing races with software WebGL. With 1 worker, `m5-burrow` and `m5-smoke` (the whole rig → raid → replay loop) passed. Specs to run locally:
  - Default config: m5-smoke, p4-burrow, p4-raid, m5-burrow, m5-raid, m5-shell, m6-portrait, m7-a11y, m7-keyboard, m7-perf, theme, onboarding, m6-hud, m0.
  - `-c playwright.gallery.config.ts`: p4-replay, replay, seal, gallery, m8-gate.
  - `-c playwright.chain.config.ts`: m8-chain. It needs local FHEVM and still runs against contract v1.
  - After a run, `git checkout -- docs/shots` restores the old screenshots.

### Open questions
1. **Playwright on a real machine.** Should the specs that open the stepper's [i] note (m5-raid, m7-a11y) switch the mock to 'sepolia' latency, so stages don't race the 600 ms stepper?
2. **Low-HP pause.** SPEC §9.2 sets it at +0.4 s. With v2's 50-damage hits, a full run could reach 31.3 s, so `BEAT.lowHpPause` is now 0.3 s. Should SPEC §9.2 be amended to match?
3. **Target cards show the manifest of the slot that defends the next raid** (the contract's public `next` pointer). Is that the intended public information, or should every slot's manifest be listed?
4. **The smoke walk always plays a weak hit, never a counter.** Camps carry only spikes, ember grates and (camp C) axes, and a level-0 crew can only be plain or ember, so nothing a camp holds can be countered. It depends on the seeded world (seed `0x5eed`). To show a counter, it would have to raid a rival or give camps frost vents.
5. **A countered fork always opens as a hazard** of the element the lead beats, even when the piece was a guard of that element. Counters don't say which it was, so this reveals nothing extra, but the drawing may not match the real piece. Keep it, or draw a neutral piece for counters?
6. **Design calls the pieces left open:** the green countered intel dot; keeping the crew between raids (refitted to the unlocks) instead of resetting it to plain; guard placement and size in the replay; the phone rig kit not being sticky; how tight the 32-bit register is in the rail.
7. **Chain mode stays on contract v1 until P5.** The m8-chain e2e and the integration test still expect a plain v1 loop. The tutorial still buys the removed 'trap' upgrade, and its counter-raid takes no gold; both are left for P6.
8. ~~**Shared kit hatches (from before P4).** `ui/kit/button.module.css` and `tile.module.css` still draw -45° stripes on loading and disabled buttons and tiles, which reads against CLAUDE.md's "no hatch fills". P4 didn't touch the kit. Should they be replaced (for example with a paper or felt texture) before the freeze?~~ Done in P7: replaced with in-world states (see the P7 section).

---

## P3 Asset packs — done (2026-11-23)

PIVOT §6 P3: the six asset packs from PIVOT §4, built in parallel against shared type contracts in `apps/web/src/art/v2/contracts.ts`. Every item is in `/dev/gallery` with play buttons. No game screen uses them yet; P4 wires them in. Screenshots: `docs/shots/P3-gallery-*.png`.

### Done
- **Shared contracts** (`art/v2/contracts.ts`): the element palette `ELEMENT_TONE`, the state lists, the view interfaces, the new sound names and their cues, and `GalleryPack`.
  - Element and piece keys come from `@squeakeasy/rules/v2` and are never redefined.
  - Each pack lists its parts in `art/v2/parts.ts` and its gallery entries in `art/v2/gallery.ts`, so no pack edits a shared file.
- **A. Hazards** (`art/v2/hazards`): ember grate, swinging axe and frost vent, plus a `SpikeHazard` adapter over the existing spike `Trap`, all behind one `createHazard`.
  - States: sealed, armed, triggered, and countered (doused, frozen, melted).
  - The spike can't be countered (rules), so it has no countered state.
- **B. Guards** (`art/v2/guards`): a guard mouse for each of the 3 elements, on the shared rig and faces.
  - Each has its own crest (flame helmet, spiked helmet, ice crown) and weapon.
  - States: idle (patrol), alert, strike, beaten.
- **C. Crew gear and scout** (`art/v2/crew`):
  - `CrewGear` puts a headpiece and weapon on an existing `Mouse`: plain cloth cap, ember torch, frost ice spear, iron shield. States: idle, use (counter), hurt.
  - `ScoutMouse` runs a lane through three forks from a 3-bit answer (`scoutPlan`).
- **D. FX** (`art/v2/fx`):
  - Ember, frost and iron bursts.
  - The sniff puff with a yes or no tag.
  - Scout markers (a clear tick, a blocked stop sign) and a three-fork row.
  - The revenge stamp.
  - Particles come from a shared pool that follows the low-power budget.
- **E. UI kit** (`src/ui/v2`, DOM and inline SVG):
  - The pieces: element icons, piece chips (luggage tags), the manifest row, budget pips (brass tacks in a wooden strip), the whisker counter (a tin lid), crew-slot cards (pinned index cards) and scout-picker chips (pine pegs).
  - States: default, selected, locked. Locked controls are `aria-disabled` and carry a slip saying why.
- **F. Audio** (`audio/v2`, `public/sfx`): sizzle, freeze, clang, guardSqueak, sniff, scoutPatter and revengeSting.
  - Made by our own generator `scripts/sfx/generate.mjs`, CC0, and listed in `public/sfx/CREDITS.md`.
  - The 15 existing sounds are unchanged.
- **Gallery:** 6 new sections. All 171 parts bake (84 of them new).

**Art review** against CLAUDE.md "Art and UI", SPEC §7 and PIVOT §2.9 / §4 found nothing to fix:
- **Tokens:** the Pixi code has no hex colours except the `ELEMENT_TONE` table (open question 3).
  - Reserved colours stay reserved: `trapRed` appears only on hazards, and element art uses no gold or cipher teal.
  - The UI kit CSS uses the global colour variables. Its literal shade stops for paper, wood and tin follow the same pattern as `ui/kit`.
- **Construction:**
  - The Pixi parts have no gradients.
  - `Graphics` is drawn only at bake time (and for gallery backdrops); animation moves baked sprites.
  - Guards and the scout reuse the mouse face parts, so the eyes are built the same way everywhere.
- **No skewed plates and no hatch fills.** The pieces are tags, pegs, a tin and cards. The stamp is turned, not skewed. The only CSS rotation is the cross on an overspent budget pip.
- **Gallery:** every item and every state is shown, and each item has a live card with play buttons.
- **32 px silhouettes:** the check passes. The closest pair is still the existing mouse-scout vs mouse-bandit, at 12.4%; the 3 guards, 4 crew mice and the scout are all further apart than that.
  - Hazards aren't units in the check, like the M1 traps. A one-off check at unit scale put the closest pair of different hazards at 37.8% (spike triggered vs grate armed).
- **Reduced motion:**
  - Hazards cross-fade to their end pose.
  - Guard, crew and scout loops follow `reducedMotion`.
  - FX bursts show at most 3 particles (`REDUCED_PARTICLES`).
  - UI kit animations are switched off by the global rule.
- **No images or third-party assets:** no `Assets` loads, image URLs or image imports.
- **Voice:** no player-facing "tokens", "money" or "coins".

### Tests
- **`pnpm check`** passes: 88 rules tests and 673 web tests (plus 1 skipped). That's 336 new web tests in 17 files, covering:
  - hazard geometry and states, and guard poses and parts;
  - crew gear, and the scout's plan and run;
  - FX plans and particle caps;
  - UI kit logic and components, and the sound cards;
  - the contracts;
  - software twins of the 32 px check for the guards and the crew.
- After the review, the web typecheck, lint and tests were run again; all pass.
- **`pnpm build`** passes (17 pages). The bundle check passes too: no route loads pixi, gsap, howler, viem or the SDK up front. `/dev/gallery` first load is 105 kB.
- **Gallery Playwright:** 34 of 38 pass.
  - Three failures are known limits of the cloud container: two slow timeouts, and the stress test at 14.2 fps.
  - The fourth is `replay.spec.ts` "down-f2", which times out (question 1).
- **Real browser check:** no console errors, no gallery entry threw, and the WebGL silhouette check passes.
- **axe:** `/dev/gallery` isn't in the a11y spec. The UI kit is first audited on real screens in P4 (question 4).

### Open questions
1. **Replay `down-f2` times out in the cloud container.** The 11 s replay finishes before the test clicks Skip, so Skip is disabled. P3 changed no replay code, so this looks like the slow machine. Please confirm it passes on a GPU machine. If it fails there too, the spec should only click Skip while the replay is still playing.
2. **`playwright.gallery.config.ts` hardcodes port 3101** and ignores `PW_PORT`, which only `playwright.config.ts` reads. Should it read `PW_PORT` the same way?
3. **The element palette isn't in SPEC §7.2.** `ELEMENT_TONE` adds new colours: the frost blues, and the light and deep shades of ember and iron. Ember and iron reuse `trapOrange` and `trapMetal` as their main colour. Add the table to SPEC §7.2, or move it into `art/tokens.ts`?
4. **axe on the new pieces:** P4 should add each screen that uses the UI kit to `e2e/m7-a11y.spec.ts`, in all three states. Locked pieces dim only their glyphs, not their text.
5. **The swinging axe's armed and triggered stills look almost the same.** Triggered adds only a faint scorch; the swing itself is in the motion. Fine for the replay, but worth a stronger decal?
6. **Design questions from the packs** (for you or P4):
   - Make `Mouse.kit` public, or export `NECK_Y`? Pack C reads the private field and copies the constant.
   - Move `guards/testRaster.ts` to a shared test-helper folder?
   - Export the lane-slice backdrop from `art/gallery/traps.ts`? Pack A copies it.
   - Should `SpikeHazard.setState('countered')` throw instead of silently doing nothing?
   - How should `stop()` behave? Hazards snap to their end pose, while `Trap` freezes mid-motion.
   - Should crew `use()` end in idle? Guard `strike()` holds its pose.
   - Is `C.bad` the right ink for the revenge stamp and the stop sign?
7. **Sound files:**
   - The sizzle files are 20.6 KB, a little over the ~20 KB target.
   - Re-running `pnpm sfx` with ffmpeg 6.1.1 rewrites 15 existing mp3s and `hmm.ogg`, so don't commit a re-run unless the sounds changed.

---

## P2 Contract v2 — done (2026-11-23)

PIVOT §6 P2: the v2 rules on chain, with the cost gate measured. `packages/contracts/contracts/SqueakeasyGameV2.sol` sits **beside** v1. `SqueakeasyGame.sol`, its tests and its ABI are unchanged, and its tests still pass. `apps/web` and the deploy scripts are unchanged: the FHEVM client moves to V2 in P5, and the V2 deploy comes in P7.

### Done
- **One game contract plus a linked library.** A single contract was 30 KB, over EIP-170's 24 KB limit. The FHE work now lives in `SqueakeasyV2Logic.sol` (12.1 KB), and the game is 21.9 KB. Deploying V2 means deploying the library first and passing it in `libraries: { SqueakeasyV2Logic }` (see `docs/CHAIN.md`).
- **Every v1 feature is kept:** register, bank, raid, raidCamp, settle, energy, shutters, camps, deck rotation, two-transaction upgrades and `secondsPerMinute`.
- **`rig(slot, externalEuint32 layout, proof, uint32 manifest)`:**
  - The layout is packed like rules v2 `packLayout`, and the manifest like `packManifest`.
  - The plaintext checks follow `manifestProblem`, in its order: `BadManifest`, `TooManyPieces`, `KindLocked`, `OverBudget` (including the `budget` level).
  - The layout's kind counts are checked against the manifest under encryption, with one comparison, once at seal time. A layout that doesn't match defends as all-empty forks with its vault lane kept (`effectiveLayout`). The owner can read an `honest` flag, and the defender's report shows that effective layout.
  - Manifests are public: `getPlayer().manifests`, `nextManifest(who)`, `Raid.manifest` and the camp manifests.
- **`raid` / `raidCamp`** take one `externalEuint32` route + crew (`packRoute`) and resolve exactly like `resolveRaid`:
  - matchups against the lead mouse, and guards on their lane and the next (3 wraps to 0);
  - saturating HP and `hitDropsSlice`;
  - `forkEvent`, 2 bits per fork, zeroed after the crew falls;
  - the vault half through the back door, and public stars for `settle`.
- **A crew element the raider hasn't unlocked fights as plain.** It never reverts, because the crew is secret. The route + crew reads back exactly as sent, and `Raid.crewLevel` records the level, so a replay can show it.
- **ACL:**
  - Raider and defender: hpAfter, forkEvent, the pantry slice, loot, vaulted and the route + crew.
  - Defender only: the defending layout.
  - Everyone else: nothing.
  - Stars are publicly decryptable only. In v1 they were also granted to the raider and defender.
- **Upgrade keys follow rules v2 `UPGRADES`:** 0 cap, 1 prod, 2 slot, 3 kinds, 4 crew, 5 budget, 6 nose.
- **Templates.** Auto-fill layouts (on register) and camp layouts are valid v2 layouts with public manifests. Lanes and the vault are random. Auto-fill is 2 spikes and 3 grates (8 points, all unlocked at `kinds` 0). Camps are 6, 8 and 10 points; camp 2 has an iron guard.
- **New reads:** `nextManifest(who)`, `forkTable(crewLevel)`, a public `checkManifest(...)` to pre-check a rig with `eth_call`, and `campLayout(day, i)` (a handle nobody can decrypt, for test tooling).
- **`Raid.hpAfter` is now `euint16[6]`** (v1 used `euint8`). The values are real HP, saturating at 0.
- **ABI:** exported as `@squeakeasy/contracts/v2`. `export-abi.ts` writes both; the v1 ABI is byte-identical.

### How it stays cheap
- At seal time, `rig` works out a "cover" word for each fork: one slot per lane, holding the kind that covers it. Guards cover two lanes, which takes one encrypted rotation.
- A raid then does two encrypted lookups per fork: the walked lane's slot, then the lead mouse's row of a public 256-bit table of (damage, event, clean).
- Damage sits in the table in units of 5 HP. All round-4 values fit.
- **Gas, not HCU, was the tighter limit.** The local chain enforces EIP-7825's per-transaction cap of 16,777,216 gas. The first draft's raid needed 17.3M. The rewrite cut the raid from about 166 FHE ops to about 122.
- **Nothing was dropped for cost:** guards keep their second lane, and `forkEvent` stays.

### Cost gate
Measured on the local cleartext FHEVM stack. The caps are read from the stack's `HCULimit` and match the protocol defaults in `@fhevm/host-contracts-cleartext` 0.13.1: 20,000,000 HCU per transaction and 5,000,000 depth. The gate is 80% of each. The suite also asserts that `raid`, `raidCamp` and `rig` stay at or under 80% of the gas cap.

| Transaction | HCU global | Headroom | HCU depth | Headroom | Gas used |
|---|---|---|---|---|---|
| `raid` | 12,020,148 | 39.9% | 2,361,128 | 52.8% | 11.46M |
| `raidCamp` | 12,232,148 | 38.8% | 2,361,128 | 52.8% | 10.86M |
| `rig` | 6,586,248 | 67.1% | 1,159,096 | 76.8% | 7.72M |
| `register` | 9,333,272 | 53.3% | 529,064 | 89.4% | 10.4–10.5M |
| `refreshCamps` | 7,249,568 | 63.8% | 529,064 | 89.4% | 8.3M |

- Hardhat's gas estimate runs about 20% above gas used: 13.2M for a raid, 78.6% of the cap.
- For comparison, a v1 raid is 4,875,224 HCU, 2,202,000 depth and 6.68M gas.

### Tests
- **Contracts:** 25 passing, 0 failing (10 v1 and 15 V2), in about 2 minutes. The 200-raid parity test takes about 113 s.
- **`pnpm check`** passes: 88 rules tests, 25 contract tests, and 337 web tests (plus 1 skipped).
- The V2 suite (`test/SqueakeasyGameV2.ts`) covers:
  - **Rules parity** with `@squeakeasy/rules/v2` `resolveRaid` on 200 random raids. They use every piece kind and element, and 1 in 10 hits an auto-fill. It checks hpAfter, forkEvent, slice, loot, vault, stars, route + crew and **exact balances** for both players. Every 10th raid also decrypts through the ACL as raider and defender. Camp parity is checked too.
  - The fork table and the upgrade costs and times, against rules v2.
  - `checkManifest` against `manifestProblem` on 400 random manifests and levels.
  - Auto-fill validity and owner-only reads.
  - Rig: manifest storage, the plaintext reverts and the re-rig fee.
  - A manifest mismatch defends nothing, and a locked crew element fights as plain.
  - **ACL privacy:** a third party reads nothing. The raider can't read the layout, the deck, the `honest` flag or the balances. Stars are public; hpAfter and forkEvent are not.
  - **A privacy property:** two layouts that differ only off the walked path, or after the fall, give the raider identical data.
  - Settle, shutters, rotation, energy, upgrades with the new keys, bank, and the cost gate (HCU and gas).
- **Review:** an independent review traced the contract by hand against `packages/rules/src/v2` and found no input where they disagree. It found no blocking issues. It found one minor test gap, open question 4 below, since closed (next section).

### Follow-up: the privacy property on unwalked lanes (done 2026-11-23)
Closes open question 4. `test/SqueakeasyGameV2.ts` gains a sibling block, "privacy property: unwalked lanes at forks the crew reached". The contract is unchanged; no leak showed up.
- **How it works:**
  - Alice raids bob's slot 0 with every crew element and piece kind unlocked (through the real upgrade flow), from a snapshot.
  - The test collects everything alice can see: hpAfter, forkEvent, the pantry slice, loot, vaulted and route + crew (decrypted as alice), the public stars, and her own balances after the raid.
  - It deep-compares that view for two layouts with the same route and crew.
- **Hand-picked pairs:**
  - A covering guard stands on L in one layout and L−1 in the other, including the wrap where lane 3 covers 0, with hazards moved between unwalked lanes.
  - A weak guard hit from the wrapping spot, against guards that cover only unwalked lanes.
  - The vault lane moves between two unwalked gate lanes.
- **A control:** a guard on L−1 (a hit) against one on L+1 (clear) must give a different view, which proves the comparison can catch a difference.
- **24 seeded random twins:** each keeps exactly what the walked lane meets at reached forks and redraws everything else within the 12-point budget. The rules must agree the twins look the same to alice. The contract's views must match each other and `resolveRaid`. At least 20 of the 24 twins must really differ from the original.
- **Result:** contracts 28 passing (3 new, about 31 s together). The cost gate is unchanged: raid 39.9% HCU headroom.
- **Note on the rule:** a guard on lane g covers g and g+1, so the two spots that cover a walked lane L are **L and L−1**, not L+1. P2 open question 4's example ("a guard on lane 1 vs lane 3 while the route walks lane 0") is really a hit against a clear fork, which *should* differ. Should PIVOT §3.2 name the two covering spots? (Done in P7: PIVOT §3.2 now names them.)

### Open questions
1. **Template fork order is public.** Auto-fill and camp layouts fix the kind per fork, so only the lanes and the vault are secret there. Shuffling the fork order under encryption would cost about 6–30 more FHE ops per layout. Worth it?
2. **Sepolia gas is unmeasured.** The local stack also writes every result to its CleartextDB, so Sepolia should be cheaper. But a raid uses 11.46M gas (about 13.2M by Hardhat's estimate) against the 16.78M cap. P7 should measure it on Sepolia.
3. **Damage must stay a multiple of 5, at most 155,** for the table encoding. If P6 retunes damage outside that, the encoding has to change.
4. ~~**The contract's privacy property test covers only half the rule.**~~ Done 2026-11-23, see the follow-up above. Its two layouts differ only after the fall and in the vault lane. A pair that differs on unwalked lanes at forks the crew reaches (for example, a guard on lane 1 vs lane 3 while the route walks lane 0) isn't compared on the contract. The rules package's property test and the 200-raid parity test cover it only indirectly. Worth adding in P5.

---

## P1 Rules v2 + simulation — done (2026-11-23), stopped at the gate

Branch `claude/adoring-wright-xe7pji`. PIVOT §6 P1: v2 rules with tests, the Monte Carlo simulation, gates G1–G6 decided, constants recorded. Nothing outside `packages/rules` and `docs/` changed; the web app and the contract still run on v1.

### Gate result (20,000 raids per raider × defender pair, `docs/balance/report.md`)

Rounds 0–2 are PIVOT §2 as written plus its two constant-tuning rounds. Rounds 3–4 add the rule changes you asked for after the first gate.

| Round | What changed | G1 | G2 | G3 | G4 | G5 | G6 |
|---|---|---|---|---|---|---|---|
| 0 | PIVOT §2 starting values | ❌ | ✅ | ✅ | ✅ | ✅ | ❌ |
| 1 | damage 40 → 50, guards 30 → 35 | ❌ | ✅ | ✅ | ✅ | ✅ | ❌ |
| 2 | budget 10 → 12 | ❌ | ✅ | ✅ | ✅ | ✅ | ❌ |
| 3 | **a hit costs that fork's pantry slice**; scout sniffs available | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ |
| 4 | **the vault sniff costs both whiskers** | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ |

Round 4 (final) in detail:

| Gate | Measured | Result |
|---|---|---|
| G1 Does information pay? | Manifest +29.6% over blind. With scouts + the vault question: whisker 1 +9.6%, whisker 2 +10.9% | ✅ |
| G2 Does crew choice matter? | Best crew +66.7% over worst | ✅ |
| G3 Any dominant strategy? | No crew is best against more than 1 of 6 defender bots. `spreader` is the best defence against 17 of 19 raider bots | ✅ (defence side close) |
| G4 Does the defender have a game? | Adaptive re-rig cuts the repeat raider's second raid by 82% | ✅ |
| G5 Snowball | Second raid of an unchanged layout **+28.7%** (limit 25%); +57% against `spreader` | ❌ |
| G6 Sanity | Blind vs random 1.71 stars ✅. Vault rate: manifest 22%, after 2 whiskers **36.1%** (limit 35%) | ❌ |

**G1 and G2 pass on round 4, so by PIVOT §5's rule the pivot is not a no-go.** G5 and G6 fail, both by a small margin. The go / no-go decision is yours.

### What the numbers say
- **Why information didn't pay before.** With the manifest alone, a raider already took 1136 of the 1200 pantry gold: the first hit cost HP but no gold, and 88% of crews survived. So everything a fork question could win was 64 gold, and nearly all the remaining gold sat behind one vault guess.
- **Hits costing gold fixes that.** Each avoided hit is now worth a pantry slice (200 gold at these stakes). The manifest is worth +30% over blind (was +19%), and the right crew +67% over the wrong one (was +54%).
- **The scout is the question that pays.** "Send a scout down lane *L* through F1–F3 (or F4–F6): which forks block it?" is worth +9.5% for the first whisker and +5.8% for the second on its own. Element sniffs still add about 1–2% each, so they can go.
- **The two-whisker vault question turns sniffing into a choice.** At 1 whisker it was the obvious first buy (+15%) and pushed the vault rate to 46%. At 2 whiskers, raiders weigh it against two scouts: the vault rate drops to 36%, and both whiskers are worth about +10%.
- **G5 is the snowball risk I expected.** When hazard positions are worth gold, a repeat raider who learned them on raid 1 gains more on raid 2: +29% on average, +57% against `spreader`. The adaptive defender wipes that out (−82%), so re-rigging matters, but an idle defender is punished hard.
- **The lane family C** ("does anything at fork *j* cover lane *l*?") is worth about 3% per sniff. A scout asks the same thing about three forks at once, so C is dominated.

### Options (your call)
1. **Go on round 4's rules, and fix G5 and G6 in P2–P6.** Both fail narrowly. Candidates:
   - G5: a re-rig fee discount or free re-rig right after being raided; the existing shutters after a raid already keep a repeat raider out for a while (the sim doesn't model shutters).
   - G6: make the vault answer cover lanes {0, 2} vs {1, 3} on alternate seals, or pay a third of the vault instead of half when the raider sniffed it.
   - Re-run the sim in P6 as PIVOT already plans.
2. **Go, and amend G5 and G6.** G5 as written assumes an idle defender; with shutters and re-rigs in the real game, an unchanged second raid is rare. G6's 35% may have been meant for unsniffed raids (22% here).
3. **No-go, per PIVOT §5's original reading** (G1 failed on PIVOT's own question families in rounds 0–2): ship `v0-baseline` + sniff + revenge raid. If so, the data says to ship the scout and the 2-whisker vault question as that sniff.

### What adopting round 4 adds to the plan
- **Rules:** `hitDropsSlice` is already in `resolveRaid` (on in `DEFAULT_RULES`). The scout question lives in the simulator (`sim/questions.ts`) and moves into `src/v2/sniff.ts` in P5. Its answer is a 3-bit mask, not a yes/no.
- **Privacy rule:** a scout reveals cells the route may never walk. That's deliberate (a paid question, answered to the asker only), but PIVOT §3.2's rule needs an "except what a sniff answers" clause.
- **Contract (P2):** a hit dropping the slice is one more `select` per fork. The scout is three `covers` checks in P5.
- **Art (P3):** a scout mouse and a "blocked" marker go into the asset packs.

### Done
- **Rules v2** at `@squeakeasy/rules/v2` (`packages/rules/src/v2/`), beside v1, which stays the default export until the gate passes:
  - Types: `Element`, `PieceKind`, `ForkPiece`, `Layout`, `Crew`, `Manifest`, `ForkEvent`, `SniffQuestion`, `RulesConfig`.
  - `resolveRaid(route, crew, layout, store, vault, kind?, cfg?)`. It handles the element triangle (Frost > Iron > Ember > Frost, plain neutral); guards patrol their lane and the next one, wrapping 3 → 0; the lead rotates F1/F4, F2/F5, F3/F6. `forkEvents` reads `clear` after the crew falls.
  - Manifests: `manifestOf`, `budgetOf`, `budgetFor`, `manifestProblem` (plaintext seal checks: forks, budget, unlocks), `effectiveLayout` (a layout that doesn't match its manifest defends nothing; the vault lane is kept), `unlockedKinds`, `unlockedElements` and `crewAllowed`.
  - Sniffs: `answerSniff`, `isValidSniff` and `describeSniff`. (P5 replaced the element family with the scout and added costs, packing and limits; see the P5 section.)
  - Packing (PIVOT §3.1): `packLayout` (`euint32`: 6 × (2 lane + 3 kind bits) + vault in bits 30–31), `packRoute` (route + crew, 20 bits), `packForkEvents` (12 bits) and `packManifest` (21 bits of calldata).
  - Derive: `reached`, `eventAt`, `damageAt`, `hitSource` (guard vs piece by damage) and `revealedCells`.
  - Constants: `src/v2/constants.ts` holds round 4's rules: damage 50, guards 35, budget 12, `hitDropsSlice` on, and the vault sniff at 2 whiskers (`WHISKERS_PER_VAULT_SNIFF`). HP 100, weak ×2 and costs 1/2/3 are as in PIVOT §2. There are also the v2 upgrade tracks (costs and times are placeholders until P6), whiskers, sniff limits and the revenge TTL.
- **Tests: 61 new** (88 rules tests in total). They cover every `resolveRaid` branch and pack round-trips on random layouts and 32-bit words, plus manifest, budget, unlock and sniff checks. The **privacy property test** shows the outcome is a function of what the walked lanes held only: 20,000 twin layouts that differ on unwalked lanes, on forks after the fall, or on which of its two lanes a guard stands, all give identical outcomes. A mutation check (not zeroing events after the fall) fails it as it should. Sim tests check the fast evaluator against `resolveRaid`, and that the belief always admits the true layout.
- **Simulation** (`packages/rules/sim/`, `pnpm --filter @squeakeasy/rules sim`, see its README):
  - Raider bots: blind, manifest, 1 and 2 sniffs (per family variant), repeat and perfect.
  - Defender bots: random, stacker × 3 elements, spreader, guard-heavy and adaptive.
  - Raiders keep an exact posterior over piece positions (every arrangement of the manifest, with per-fork lane weights) and plan crew order and route on samples from it.
  - Sniff questions are picked by expected loot after the answer.
  - Writes `docs/balance/report.md` and `results.json`. Deterministic: every decision is seeded by its key.

### Quality gates (2026-11-23)
- `pnpm check` passes: 88 rules tests (61 new) and 337 web tests.
- `pnpm build` and the bundle check pass.
- **Playwright could not be verified in the cloud container** at first. Nothing under `apps/web` changed, and the web app doesn't import v2, but the run had no verdict here:
  - On Chromium's default GL path, every spec tripped its no-console-warnings check on a Linux driver message ("GPU stall due to ReadPixels"; `playwright.config.ts` works around it on macOS only).
  - With SwiftShader the Pixi pages render too slowly, so specs time out and the fps checks fail.
- **Update (after P2): Playwright now runs in the cloud container.**
  - A shared helper, `apps/web/e2e/console.ts` (`isConsoleProblem`), ignores only the exact "GPU stall due to ReadPixels" message. The 14 specs that collect console problems use it. No other check was loosened, and no config or app code changed.
  - The container has no GPU, so Chromium runs WebGL on SwiftShader at about 3 fps. Use `--workers 1` here: with the default 2 workers, tests time out across the board.
  - **No failure is a console warning, and none is a confirmed app bug.** Every remaining failure is an fps budget or a timing race on this slow machine. None was patched, because that would loosen real checks.
  - **Production build** (mock mode, `--workers 1`, 21.7 min): **43 passed, 9 failed.**
    - `m7-perf` (3 tests): 3.1, 3.2 and 6.5 fps against 55, 45 and 45. They need a GPU.
    - `m7-a11y.spec.ts:262` and `:274` (4 failures: desktop and phone, dark and light): "the stepper outlived the audit", because the axe audit takes longer than the 2.4 s stepper.
    - `m5-raid.spec.ts:134` "raid a rival" (fails alone too): the fast mock holds each stage for 600 ms, so the "submitted" stage is already done by the time the test checks it.
    - `onboarding.spec.ts:61` "Heist school: play the whole loop": fails in the suite, passes alone.
  - **Gallery suite** (`next dev`, `--workers 1`, 12.6 min): **34 passed, 4 failed.**
    - `gallery.spec.ts:12` "bakes every part": hits its 90 s timeout; passes with a 600 s timeout.
    - `gallery.spec.ts:52` "every gallery action runs cleanly": a click timeout, even at 600 s. It looks like many animated canvases on software GL, but that isn't confirmed.
    - `gallery.spec.ts:78` "squad stress": 13.7 fps against 55.
    - `replay.spec.ts:66` "down-f2" (fails alone too): the short replay has already finished when the test clicks Skip, so Skip is disabled. The app behaves correctly.
  - Please still run Playwright locally before merging: the fps budgets and these timing checks need a real GPU.
- Running Playwright rewrites the tracked PNGs in `docs/shots`. I reverted them.

### Open questions
1. **G1 and G6 wording:** "each of the first two sniffs" and "informed vault rate". I read them strictly; see option 2 for the looser reading.
2. **Stakes:** loot is measured at pantry 1600 / vault 1600. A different pantry-to-vault ratio changes how much the vault sniff is worth.
3. **Bots** assume pieces sit at uniformly random positions and do not model the defender they face. A raider who learns a defender's habits would get more from the revenge raid's report, which the sim doesn't cover.
4. **`tsx` is a new dev dependency** of `@squeakeasy/rules`, for the `sim` script. It was already in the lockfile.

---

## Onboarding: Heist school (feat/onboarding) — done (2026-11-23), awaiting review

The "How it works" sheet explained the loop. This replaces the explanation with a ~3 minute first-run tutorial in which the player plays one pass of the loop.

### Done
- **`/tutorial` ("Heist school")** in 5 chapters, with progress pips and Skip always on screen. Reworked for rules v2 in P6 (PIVOT §3.3):
  1. **Raid.** Read Nyx's manifest (5 frost vents and a spike; where stays sealed), hand all three crew mice ember (ember melts frost; iron and frost are still locked), send one scout down lane 2 through F1–F3 for a whisker (the answer is read back and pinned on the board), pick a route (the paw walks the scout's lane: blocked there means frost, which ember walks through), hit Go, watch the replay with its counter beats, collect the loot. The coach then points at a lane you never walked: "Still sealed. Even we can't peek."
  2. **Rig.** Nyx wakes up angry. Spend your 12 rig points from the rig kit (spikes and ember grates; the rest show "Not yet"), with budget pips and the manifest preview; "Spikes for the rest" unlocks after 2. Hide the vault, seal it, then toggle **Raider's eye**: fog plus the public manifest.
  3. **Bank.** Slide pantry gold into the vault.
  4. **Sleep.** Go to bed. Nyx raids you at 02:13 with a frost, iron, frost crew, and the defender replay shows your pieces stopping Nyx by F3. Then the report with Nyx's crew and a practice revenge token, the shutters going down, and the gold your mine dug overnight.
  5. **Grow.** Buy Trap kinds Lv 2, which unlocks the swinging axe (the build timer is sped up), then a recap card with the loop ring lighting up node by node. **Start for real** ends it.
- **Standard game first-run patterns:** a coach character (Pip, the crew boss) says one short line per step in a speech bubble. The screen dims except the spotlighted targets, with a lantern ring and a bouncing paw: it points down at board columns and taps buttons from their lower-right corner so labels stay readable. Rewards count into a sticky resource bar. Each step renders only the controls it needs.
- **Sandbox, no `GameClient`:**
  - `src/tutorial/sandbox.ts` is a practice world: no wallet and no transactions, the same in mock and chain mode.
  - Outcomes still come from the v2 rules (as in the replay scenarios): `resolveRaid` on Nyx's fixed layout, `answerSniff` for the scout, `manifestOf`, `issueRevenge` for the token. Rigging goes through the `/burrow` editor's `placeAt`.
  - Nyx's counter-route (`counterRoute`) is built from the player's own layout and walks into every piece. With all six forks rigged from spikes and ember grates, Nyx goes down by F3 (0 stars, so the report reads Defended) and picks the wrong back door; a unit test checks this over every full rig.
  - Tutorial gold never carries into the real game.
- **Gate:**
  - An inline `<head>` script (`ONBOARDING_GATE_SCRIPT`) sends a first-time player on any game route to `/tutorial?next=<where they were going>` before first paint. `/dev/*` and `/tutorial` are exempt.
  - The flag is `localStorage['squeakeasy.onboarded'] = '1'`, set on finish or skip.
  - If storage is blocked, the gate never redirects, so it can't loop.
  - `safeNext` only follows same-app paths.
  - `ChainGate`, the fallback TopBar and the raid notice stay off `/tutorial`, so chain mode asks for the wallet only after the tutorial.
- **Replay it:** "Replay Heist school" in Settings, and "Play the tutorial" in the How it works footer.
- **Code:**
  - `src/tutorial/{script,sandbox,onboarded}.ts`, pure TypeScript, with 20 tests (P6).
  - `src/ui/tutorial/`: `Tutorial`, `TutorialStage` (one Pixi app; its owner switches between RouteBoard, raider replay, EditBoard and defender replay, so the art kit bakes once) and `CoachMark`.
  - `EditBoard.setPieces` accepts a draft whose vault is `null` (an empty back door) so the tutorial can rig from scratch (P6; it used `setLayout` with `null` lanes before). `/burrow` always passes full layouts, so it behaves as before.
- **e2e:**
  - `e2e/onboarding.spec.ts` covers the redirect plus Skip (with confirm) landing on `next`, and the whole loop end to end.
  - Every Playwright config seeds the onboarded flag through `storageState`, and the specs that wipe localStorage put it back (`e2e/onboarded.ts`).

### Open questions
1. **SPEC §0 says the UI never computes outcomes.** The tutorial does compute them, through `@squeakeasy/rules` in a sandbox that never touches the `GameClient`, the same way `replay/scenarios.ts` does. Is that OK, or should it be wrapped as a `TutorialGameClient`?
2. **Dev only:** the redirect logs "preloaded but not used" warnings for the replaced first document. The onboarding spec filters them.
3. **`apps/web/.env.local` sets `NEXT_PUBLIC_CHAIN_MODE=fhevm`.** E2E needs `NEXT_PUBLIC_CHAIN_MODE=mock` set in the environment. Without a wallet, `/upgrades` throws "Connect a wallet first." as an uncaught page error behind the ChainGate. That's a pre-existing issue, not new here.
4. **`PW_PORT`:** when port 3100 or 3101 is already taken, Playwright's `reuseExistingServer` silently tests whatever server is running there. Set `PW_PORT=<free port>` to avoid that. The last full run (`PW_PORT=3120 NEXT_PUBLIC_CHAIN_MODE=mock`) passed 51/52. The one failure, `m6-hud` "every page… quick nav in More", passed 15/15 when run alone, so it's a flake under 5 workers.

---

## M8 Chain integration — done on a local FHEVM chain (2026-11-22), awaiting review

Branch `feat/m8-chain`. There was no contract in the repo and no contract dev, so (your call) I wrote it. Raiders decrypt only the HP trajectory (SPEC §12). Everything is tested locally first; deploying to Sepolia is left for you to run with your own wallets, so no keys ever touch this session.

### Done
- **`packages/contracts` (Hardhat 3 + `@fhevm/hardhat-plugin-v3` 0.13.1, `@fhevm/solidity` 0.13.4):** `SqueakeasyGame.sol` is one contract for the whole game.
  - **Burrow:**
    - `register` (pantry 600, vault 400, 4 random auto-fill layouts the owner can read).
    - `rig` (a layout packed into a `euint16`, a fresh handle on every re-rig; the 50 re-rig fee is clamped with `FHE.min`, because the transaction can't revert on a secret).
    - `bank` (an encrypted amount clamped to the balance and the pantry cap).
  - **Raids:** `raid` and `raidCamp` are one constant-cost transaction each.
    - The route is `xor`ed with the defending layout, then a fixed 6-fork loop runs with saturating HP and 1/8 of the pantry per fork survived. The vault pays half, and only through the back-door lane.
    - Stars are computed with `select`s.
    - The raider and defender can decrypt `hpAfter[6]`, the loot, `vaulted` and the route.
    - **No per-fork trap booleans exist at all.**
    - The defending layout is stored per raid for the defender only, never the raider.
    - Stars are `makePubliclyDecryptable`. `settle(raidId, cleartexts, kmsProof)` checks the proof with `FHE.checkSignatures` and moves trophies once.
    - Raids also handle the shutters (shield), deck rotation, energy (lazy regen), and spill: the pantry fills up to its cap and the rest goes to the vault.
  - **Bandit camps:** `refreshCamps` draws three per day with `FHE.randEuint16`/`randEuint32`. Each can be raided once per day per player.
  - **Upgrades take two transactions:** `startUpgrade` debits the encrypted balance under `select`, and `confirmUpgrade` submits the publicly decrypted "paid" bit with its KMS proof. Production, energy and builds settle lazily, with no keeper transactions.
  - **Constructor `secondsPerMinute`** sets the game clock: 60 on a live chain, 6 locally for demos, 1 in tests.
- **Contract tests** (10), run on the plugin's cleartext FHEVM stack:
  - Rules parity with `packages/rules` `resolveRaid` on 16 random raids, with exact balance accounting.
  - The privacy model through the ACL: a third party can read nothing, the raider can't read the defender's layouts or balances, only the stars are public, and the HP is not.
  - Forged settle proofs are rejected.
  - Shutters, energy, camps, upgrades (paid and unpaid) and the fourth slot.
  - **One raid costs 4.88M HCU with a 2.2M depth**, under the 20M/5M caps.
- **`FhevmGameClient` (`apps/web/src/client/chain/`):** the same `GameClient` interface on chain (viem + `@zama-fhe/sdk` 3.8.0).
  - It encrypts inputs, sends transactions with simulate-first so reverts come back as player-facing messages, user-decrypts what the ACL allows, and maps everything onto the mock's types, so the UI is unchanged.
  - Raids follow the real `RaidStage` phases (encrypting → submitted → computing → decrypting), then settle the stars.
  - The defense report decrypts as the defender, and intel comes from your own past raids.
  - The chain log is built from contract events with real handles.
  - The clock counts from the deployment (Day 1 · 08:00).
  - **Local chain only:** `+1h` and `Sleep 8h` via `evm_increaseTime`, and dev rivals (Hardhat test accounts) that really raid you on chain.
  - It loads lazily (`lazy.ts`), so mock mode ships no viem or SDK. `check:bundles` now guards viem and `@zama-fhe/sdk` too.
- **Chain gate, by an agent:** a full-screen dialog for connect (browser wallet, or the local dev wallet) → wrong network → "Name your burrow" → error. Also:
  - a HUD wallet chip, and Disconnect in Settings;
  - time controls and "Simulate incoming raid" shown by client capability, so not on Sepolia;
  - the dev bench `/dev/chain-gate`.
- **Sepolia relayer proxy** `app/api/relayer/[chainId]/[[...path]]`:
  - It forwards to `https://relayer.testnet.zama.org` and adds `x-api-key` from server-side `ZAMA_RELAYER_API_KEY` when set (the testnet relayer also answers without one).
  - It allow-lists headers, and refuses cross-site requests and unknown chains.
  - On Sepolia the SDK encrypts single-threaded unless the page is cross-origin isolated.
- **Docs:** `docs/CHAIN.md` (local and Sepolia runbook) and `apps/web/.env.example`. `.gitignore` now covers `.env*` (except the example).

### Gotchas found (worth knowing)
- **`@zama-fhe/sdk` 3.8.0 pulls `@fhevm/sdk` 0.13.2, while the Hardhat 3 plugin uses 0.13.9.** `pnpm-workspace.yaml` now overrides it to one version.
- **The SDK's `hardhat` chain preset targets the old mock stack's EIP-712 domain** (gateway `10901`). The Hardhat 3 plugin's cleartext stack signs for gateway `100733346448153`, so every input proof failed its signer check. `chain/config.ts` overrides the domain (`CLEARTEXT_GATEWAY`).
- **User decryption needs the contract on the ACL too** (`allowThis`), not only the user.
- **viem caches the block number for ~4 s,** which made the event sync miss a fresh transaction. Fixed with `cacheTime: 0`.
- **Parallel refreshes fetched the same log range twice.** The sync is now serialised and deduped.

### Tests
- **Contracts:** 10 tests (`pnpm --filter @squeakeasy/contracts test`).
- **Vitest:** 27 rules tests and 323 web tests (including the relayer proxy mapping).
  - `FhevmGameClient.it.test.ts` runs the whole loop through the real client on a local node (`CHAIN_IT=1`, about 1 s). It is skipped by default.
- **`e2e/m8-chain.spec.ts` (`playwright.chain.config.ts`)** runs in a real browser on the local chain: deploy fresh, connect the dev wallet, register, seal, bank, raid a camp, replay, upgrade (2 tx + KMS proof), Sleep 8h → raided by a dev rival on chain, report, checklist 5/5, log with `register`/`rig`/`bank`/`raidCamp`/`startUpgrade`/`confirmUpgrade`/`settle`, and a reload reconnects. Passes in 21 s with no console errors.
- **`e2e/m8-gate.spec.ts`:** 18 tests for each gate state on desktop and phone, axe-clean, focus trap, and mock mode not gated.
- **Mock suites still pass:**
  - production: 49 tests, including the frame budgets;
  - dev: 21 tests, plus the 18 gate tests.
- **Bundles:** `pnpm build` passes. `check:bundles` reports no eager Pixi, GSAP, howler, viem or SDK. First load (gzip) runs from 148.5 kB (`/burrow`) to 160.5 kB (`/raid`).

### Screenshots
- `docs/shots/M8-chain-connect.png`, `M8-chain-replay.png`, `M8-chain-log.png`
- `M8-gate-*.png`

### How it was built
I checked the current Zama packages on the registry (the old relayer SDK is deprecated in favour of `@zama-fhe/sdk`) and read their types. Then I wrote the contract and its tests, the client, and the local-chain e2e. One subagent built the gate UI, the relayer proxy and the docs in parallel.

### Open questions (M8)
1. **Sepolia isn't deployed yet.** It needs your funded wallets (see Next steps 1). The code path differs from local only in the relayer (`web()` through our proxy) and the absence of time travel.
2. **Real game time on chain.** On a live chain time only moves on its own. `secondsPerMinute = 60` makes a day 24 real hours; for a live demo, deploy with `SECONDS_PER_MINUTE=6` (10× faster).
3. **Trophy band.** It isn't enforced on chain (the UI lists everyone); it's easy to add if you want it.
4. **Two-transaction flows.** A raid now also sends `settle` (trophies), and an upgrade sends `startUpgrade` then `confirmUpgrade`. That's 2 wallet prompts each in a browser wallet.

## UI revision (feat/hud-ui-revision) — done (2026-11-21), awaiting review

The document-style pages are now a full-screen game HUD ("Burrow Ops", contract in `docs/ui-revision.md`), in the spirit of Arknights' home screen crossed with Bloons/Clash/Axie chunkiness. Game logic, the store, the client and the replay engine are untouched.

**What changed:**
- **Kit (`src/ui/kit`)**: HudTile, HudButton, IconButton, HudPanel, ResourcePill, Badge, Marquee, ScreenFrame, MenuSheet, HudTabs, LoadingMice, Spinner, plus `useFeedback`, `useCountUp`, `shake`, `navigate` and `goBack`. Every control has hover, press, focus, disabled and loading states. The layout mounts ClickBurst (a burst on every pointerdown) and RouteVeil (a progress bar, a shutter wipe and digging mice on route changes). New tokens and the Lilita One display font are in `globals.css`.
- **HUD (`src/ui/hud`)**:
  - TopBar has Back, Home, a title plate, resource pills, the quick nav, the clock, time skip, the observer switch and Settings.
  - Phones (portrait, and landscape under 500 px tall) get a one-row compact bar plus the "Your burrow" More sheet.
  - The bottom tab bar is gone, but `--bottom-nav-h` is kept at `0px`.
- **Home (`/`)**: a full-viewport Pixi splash of mice swinging pickaxes in a tunnel cross-section (`src/scene/splash`, `src/art/parts/pickaxe.ts`), with HUD tiles over it: player plate, resources, a big Raid tile, news marquee and missions. "How it works" is now a tabbed MenuSheet.
- **Game screens (`/burrow`, `/raid`)**: immersive. The stage fills the viewport and the controls float on it as HUD panels. Raid has stage-select target cards, a sealed-transaction stepper, letterbox bars during the replay, a dark transport bar, and a VICTORY/DEFEAT splash with rays and stars.
- **Menus (`/upgrades`, `/log`)**: Clash-style framed overlays with tabs and a red close X, over a dimmed, blurred backdrop.
- **Dev pages**: two new ones, `/dev/kit` (every kit component and state; `?menu=1` for the menu frame) and `/dev/splash`. Both 404 in production.
- **Shots**: `docs/shots` were regenerated by the suites.

**e2e changes:** the spec edits were made by the verifier and no test ids were dropped. The changed specs are m0, m5-shell, m6-hud, m7-a11y and m7-keyboard:
- the explainer moved into the "How it works" dialog;
- "Chain log" is now scoped to the "Main" nav;
- phone quick nav is checked inside More, and the old bottom-tab-bar checks were replaced by checks that it is gone;
- the m0 canvas sample hides the HUD overlay.

**Gates (2026-11-21):**
- `pnpm check`: typecheck and lint are clean. Vitest passes 27 rules tests (3 files) and 284 web tests (23 files).
- `pnpm build` passes, with 14 static pages.
- `check:bundles` passes. First load, gzip: `/` 148.1 kB, `/burrow` 140.1 kB, `/log` 142.0 kB, `/raid` 152.1 kB, `/upgrades` 144.9 kB. No eager pixi, gsap or howler.
- Playwright on the production build passes 36 of 36, including:
  - axe on desktop and phone;
  - the reduced-motion check;
  - about 60 fps on desktop and on a phone at 4× throttle.
- The gallery suite on `next dev` passes 20 of 20.

**Open questions / known gaps:**
1. **Two dev servers on one `.next-dev` break the dev pages.** If two `next dev` servers run in `apps/web` at the same time (for example `pnpm dev` on :3000 and another on :3200 or :3101), they both write `.next-dev/react-loadable-manifest.json`. One overwrites the other's entries, and CSS for `next/dynamic` chunks then never loads on `/dev/replay` and `/dev/seal`. That fails 9 replay and seal tests.
   - Production and code are fine. With a single dev server, the suite passes 20 of 20.
   - Fix options: run one dev server at a time, or let the distDir be set per port. Decide which you prefer.
2. **Landscape-phone `/burrow`**: the stage scrolls under the dock. Fitting it on screen would shrink cells below 44 px.
3. **At 1280×800**, the Upgrades frame still scrolls slightly (at 1440×900 everything fits). Between 1200 and 1399 px, the desktop top bar stays two rows so the observer caption stays clickable.
4. **The raid replay at desktop width** leaves a dark column to the right of the stage. This is intentional (the cinematic letterbox).
5. **The `/dev/replay` full-page screenshots** show the fixed fallback top bar mid-page, because fixed elements are captured at the scroll position. This is cosmetic and only affects the dev page.

### Light mode (feat/hud-ui-revision) — done (2026-11-22), awaiting review

Settings has a new "Theme" group: Auto (match device), Light and Dark. Auto is the default, and the choice is saved in `squeakeasy.settings`.
- **Painting:** `<html data-theme>` is set before first paint by an inline head script, so there is no flash. Under Auto, the page follows OS changes live.
- **Switching:** the new theme opens as a circular reveal from the clicked radio. Reduced motion makes the switch instant.
- **Dark:** unchanged from the previous look.
- **Light ("daylight burrow"):** sky and paper backgrounds, frosted paper glass and sand chrome. Ink outlines and hard ink shadows stay. The home splash and the stages switch their environment in place.
- **Tokens:** they are in `globals.css`. The rules are in the "Theming" section of `docs/ui-revision.md`.
- **Final polish:**
  - The burrow defense replay now uses the same caramel cinema bars in light as the raid replay. Before, it had black bars with a light transport card on them.
  - Modal scrims and menu dims in light are warmer and keep their saturation (`--scrim-saturate`), so they no longer go grey-mauve.

**Gates (2026-11-22):**
- `pnpm check`: typecheck and lint are clean. Vitest passes 27 rules tests and 301 web tests (24 files, 17 of them theme tests).
- `pnpm build` passes, with 14 static pages.
- `check:bundles` passes. First load, gzip: `/` 149.7 kB, `/burrow` 141.6 kB, `/log` 143.6 kB, `/raid` 153.6 kB, `/upgrades` 146.5 kB. No eager pixi, gsap or howler.
- Playwright on the production build passes 49 of 49:
  - `theme.spec.ts`: the setting, Auto following the device live, no flash before hydration, and a clean console in both themes;
  - the axe walk runs in dark and in light, on desktop and phone.
- The gallery suite passed 20 of 20 in the verifier run.
- Polish run: axe finds 0 violations on burrow (editor, report, replay, splash) in both themes at 1440×900 and 390×844.

**Known gaps:**
1. **Replay squad rebuilt mid-replay (pre-existing, not theming).** `replayStage.placeSquad()` destroys and recreates the squad when the cell scale changes. A timeline that was already compiled still points at the old mice. Seeking with Skip then throws `Cannot set properties of null (setting 'x')` in the `Mouse.facing` setter, and the subtitles can fall out of step. It was seen only with several browsers running in parallel, which is a slow machine.
2. **Theme switch from Settings:** the paper Settings panel looks the same in both themes, so the first ~150 ms of the reveal from its radio shows almost no change.

## M7 A11y + perf pass — done (2026-11-21), awaiting review

### Done: performance (SPEC §11)
- **`lowPower` auto-mode** (`src/scene/lowPower.ts`):
  - **Trigger:** a frame monitor on the Pixi ticker reports once when the average frame over 2 s is slower than 22 ms. It ignores a 1.5 s warm-up, single hitches over 250 ms and background-tab stalls.
  - **Effect:** boil and paper grain go off, particles are halved (a pool-wide `setParticleBudget(0.5)`, which also covers sparkles), and the canvas resolution is capped at 1 through a live `renderer.resize`.
  - **Settings → Graphics:** Auto (default), Full or Low power, plus "Wobbly hand-drawn lines" (§7.5 boil). The boil is now on in the game pages, and off in low power and reduced motion.
  - `PixiStage` applies these settings, attaches the boil clock and runs the monitor.
- **Frame budget** (`e2e/m7-perf.spec.ts`, production build), measured with rAF during a real raid replay:

  | Case | Result |
  |---|---|
  | Desktop, full graphics | 60 fps, worst frame 17 ms |
  | Phone 375 × 812 at DPR 3 with a **4× CPU throttle** (CDP; the test confirms plain JS really runs 4.1× slower), full graphics | 60 fps against the 45 fps target |
  | Same phone and throttle, low power | 60 fps, canvas resolution 1 |
  | A main thread burning 30 ms per frame | Auto low power trips, a toast tells the player, and the resolution drops to 1 |

- **Flashes** (WCAG 2.3.1): the hurt flash (33 ms, on one sprite) and the vault's warm tint (on the vault only) are the only flashes. A unit test over 2,000 random raids shows they're ≥ 668 ms apart on the timeline, so ≥ 334 ms apart even at 2× speed.
- **No per-frame `Graphics` redraws:** I audited every runtime `Graphics`. Soil, tunnels and the sky cap redraw only on resize or a camera reconfiguration, the follow camera only moves the rig, and the paw prints share one `GraphicsContext`. Nothing is redrawn during a replay.
- **Lazy libraries:** `pnpm --filter @squeakeasy/web check:bundles` (`scripts/check-bundles.mjs`, now also in CI after the build) fails if any production page's first-load JS contains Pixi, GSAP or howler. **howler now loads on the first gesture** instead of shipping with every page through the HUD's sound controls.
- **Bundle sizes** (`next build`):

  | Route | First load |
  |---|---|
  | `/` | 122 kB |
  | `/burrow` | 105 kB |
  | `/raid` | 127 kB |
  | `/upgrades` | 118 kB |
  | `/log` | 117 kB |
  | Shared | 103 kB |

  Lazy chunks (gzip): Pixi 105 + 23 + 15 kB, GSAP 19.5 kB, howler 9.5 kB. The gzipped first load per route, layout plus page, is 125–133 kB.

### Done: accessibility (SPEC §11)
- **axe (WCAG 2.2 AA)** passes with **zero violations** on 20+ states at 1280 and 360 (touch): every page; the burrow sealed, in observer view, its report and report replay; the raid route, stepper, replay and result; upgrades while building; the More sheet; Settings and the reset confirm. A second pass checks landmarks and headings, and a custom check enforces the ≥ 44 px rule. No rules are disabled and nothing is excluded. Fixes:
  - **Contrast:** packed-bit labels, replay log lines, pending stepper steps (no more whole-step opacity), and the white text on the `--bad` red (now `#cf3a30`, 4.88:1). Teal handle chips are 8.9:1.
  - **Semantics:** the HUD `dl`, the replay log's `role="log"` moved off the `<ol>`, the complementary landmarks, the raid notice as a landmark, an sr-only heading for the upgrade tracks, and the loop-ring links' accessible names matching their visible text.
- **Keyboard:**
  - "Skip to content" is the first tab stop, and every page's main is `#main`.
  - `useRescueFocus` puts focus somewhere sensible when the focused control disables itself (Launch, Skip, Encrypt & seal, Upgrade, Find another target…).
  - The phone More sheet is `aria-modal` and traps Tab; Escape closes the inner layer first.
  - `e2e/m7-keyboard.spec.ts` plays the whole loop with keys only and checks for a visible focus ring at every stop.
- **Colour is never the only signal:** the selected layout slot gets a ✓, and the pressed speed button is pushed in and underlined. Intel dots, traps, pills and switches already had shapes, icons or text.
- **Reduced motion:** with `prefers-reduced-motion`, no CSS animation runs on any screen except ≤ 200 ms opacity fades (the test fails if one does), and the raid replay still plays to the end.

### Tests
- **Vitest:** 27 rules tests and 246 web tests. New: the low-power frame window, the resolution cap, the particle budget, and the flash-rate rule.
- **Playwright on the production build:** 36 tests (M7 adds a11y, keyboard and perf).
- **Playwright on `next dev`:** 20 tests, including the stress test at 60 fps.
- No console errors or warnings anywhere.

### Verification
- `pnpm check` passes.
- `pnpm build` passes, and so does `check:bundles`.
- `pnpm shots` passes: 36 prod tests and 20 dev tests.

### Screenshots
- `docs/shots/M7-a11y-skip-link.png`, `M7-a11y-focus-nav.png`, `M7-a11y-focus-cell.png`, `M7-a11y-focus-stage.png`, `M7-a11y-stepper.png`

### How it was built
I added the settings, the frame monitor and low-power plumbing, the particle budget, the perf and flash tests, lazy howler and the bundle check. One subagent ran the axe and keyboard pass in parallel and fixed the markup and CSS. It also caught that the hint text on my new Wobbly checkbox broke two `getByLabel('Reduced motion')` selectors, and moved the hints to `aria-describedby`.

### Next: M8, chain integration (with the contract dev)
- `FhevmGameClient` on Sepolia: seal, bank, raid a camp and a second wallet's base, and replay from decrypted data.
- **Before coding:** confirm the contract names and ABI, the current Zama relayer/React SDK package names, and the HP-trajectory privacy requirement (§12).

### Open questions (M7)
1. **The 4× CPU throttle doesn't throttle the GPU.** It is the spec's proxy, and we hold 60 fps under it. §11 still asks for one real mid-range Android check before the freeze.
2. ~~**Tab order in the phone More sheet** reaches Settings before the observer switch, while the sheet shows them the other way round.~~ Resolved: the UI revision put them in reading order. `m7-keyboard` now asserts that a full Tab cycle through the sheet follows its layout (top to bottom, left to right).

## M6 Mobile portrait — done (2026-11-21)

### Done
- **"Dig down" follow camera** (`src/scene/camera.ts`, SPEC §8.2):
  - In a portrait replay the camera stays at scale 1, so the world is exactly screen-wide and the lanes are ~84 px at 360 and ~88 px at 375.
  - It eases toward the crew leader at lerp 0.12 per 60 fps frame (frame-rate independent), keeps the crew at 42% of the box height, and clamps to the world (sky headroom on top, the bedrock edge at the bottom).
  - It reads the crew's actual position each frame, so play, seek, skip, restart and resize all stay correct. It snaps on the first frame and on jumps bigger than 1.5 viewports.
  - The portrait gate push-in is skipped, since the camera already frames the gate. Landscape is unchanged (fit + push).
  - `TunnelScene` gained `cameraFollow` / `following` / `followHost` and a `ticker` getter. `TunnelReplayStage` owns a `FollowCamera` for its lifetime.
- **Portrait stage sizes:**
  - **Editor (`/burrow`) and route picking (`/raid`):** the stage is exactly the portrait world's height at full size (`usePortraitStageHeight`, solved as a fixed point of `computeLayout`). All 28 cells are full size and the page scrolls.
  - **Replays** (raid, defense report, `/dev/replay`): a box `clamp(300px, 100svh − tab bar − 200px, 600px)`, so the box and its controls fit above the bottom tab bar.
  - **Full-bleed stages on phones**, so the four lanes use the whole screen width.
  - After Launch on a phone, the page scrolls the stepper into view, then the replay box. "Watch the replay" on `/burrow` scrolls its box into view too.
- **Touch:** Pixi sets `touch-action: none` on its canvas, so a finger on the burrow couldn't scroll the page. The canvas now uses `manipulation`, because input comes from the DOM `CellGrid` (taps, ≥ 76 px targets).
- **HUD on phones** (< 760 px): 371 px → 115 px.
  - A top bar with the mascot link and **More**, plus a glance strip: pantry, vault, energy, shutters. In observer view, pantry and vault become handle chips.
  - **Bottom tab bar** (My burrow with the "!" report badge, Raid with the energy badge, Upgrades, Chain log). It respects the safe area and exposes `--bottom-nav-h`.
  - **More sheet:** the full stats, `+1h` / `Sleep 8h`, the observer switch and Settings. It manages focus and closes on Escape, an outside tap or a page change.
  - Toasts sit above the tab bar.
  - Desktop is pixel-identical to M5.
  - Mobile basics: `viewport-fit=cover`, `themeColor`, no tap flash, no sticky hover, inputs ≥ 16 px.

### Tests
- **Vitest:** 27 rules tests and 241 web tests. New ones cover the follow math (anchor, clamps, lerp, snap on seek) and the portrait stage height fitting the world at every phone width (320–719).
- **Playwright on the production build:** 27 tests.
  - New `m6-portrait.spec.ts` at 360 × 740 with touch:
    - no horizontal scroll on any page
    - `/burrow` and `/raid` cells are full size, inside the stage, the back door far below F1, and the canvas has `touch-action: manipulation`
    - tap to place a trap
    - tap seven lanes, then launch: the replay box is ≤ 70% of the viewport, scrolls itself to the top, and its controls sit above the tab bar
    - skip leads to the result
  - New `m6-hud.spec.ts`: compact HUD and tab bar on every page, More open/close, +1h, observer, the raided badge, toasts above the bar, desktop unchanged.
- **Playwright on `next dev`:** 20 tests, including a new portrait follow-camera test on `/dev/replay`: scale 1, the camera digs ≥ 200 px toward the gate, never past the world bottom, and climbs back on restart. Stress test at 60 fps.

### Verification
- `pnpm check` passes.
- `pnpm build` passes; first-load sizes are unchanged from M5 (`/raid` is 127 kB).
- `pnpm shots` passes: 27 prod tests and 20 dev tests, with no console errors or warnings.

### Screenshots
- `docs/shots/M6-hud-{home,burrow,raid,upgrades,log,more,observer,raided}.png`
- `M6-burrow-phone.png`, `M6-raid-route-phone.png`, `M6-raid-replay-phone.png`, `M6-replay-follow-gate.png`

### How it was built
I did the follow camera, the stage sizing, the touch fix, the scroll-into-view and the M6 specs. One subagent did the phone HUD in parallel; I then fitted the replay boxes above its tab bar.

### Next: M7, the a11y + perf pass
- The §11 checks: flash limits, ≥ 45 fps on a mid-range Android (Chrome 4× CPU throttle as a proxy), `lowPower` auto-mode (no boil or paper grain, half the particles, resolution 1), and bundle sizes recorded.
- From M5: bake the paw-print part.

### Open questions (M6)
1. **Route picking on a phone scrolls the page** through the whole full-size burrow (about 900 px at 375). The alternative is a fixed box with the follow camera, which would mean scrolling inside the canvas. I chose page scroll because it feels native. Say if you prefer the box.
2. **A real phone still needs checking.** Everything here was tested in Chromium device emulation; §11 asks for one real-phone check before the freeze.

## M5 Game screens on MockGameClient — done (2026-11-21)

### Done
- **Rules** (`packages/rules`):
  - Added the prototype's tables: `UPGRADES` (cost and time per level), `leagueFor`, `TROPHY_BAND`, rival production and cap, rival re-rig chance, the incoming raider's HP, and the 8 h sleep split.
  - Added `packColumns` and `unpackColumns` (from M4).
- **`src/client/`:**
  - **`GameClient`** (SPEC §5): the interface plus `PlayerState`, `TargetSummary`, `RaidResult` (plus `toStore`/`toVault`), `DefenseReport`, `ChainLogEntry`, `IntelDot` and the checklist.
  - Mock-only extras: `advanceTime`, `simulateIncomingRaid`, `sleep`, `reset`.
  - UI helpers: `getIntel`, `markReportSeen`, `setPhase`.
  - **`MockGameClient`** ports the prototype's simulation:
    - the game clock and lazy production
    - energy +1 per 120 min, 240 min shutters, one builder
    - daily bandit camps, rival pantries refilling, the rotating 3-layout deck, a 50% re-rig after a raid
    - a pantry cap with the overflow spilling into the vault
    - intel from walked lanes only
    - incoming raids that auto-fill unsealed slots
    - a chain log with fake handles
  - It uses seeded RNG, persists to `localStorage` behind try/catch, and has `reset()`. The four raid stages take 600 ms each ("fast") or 12 s ("sepolia").
  - `getClient()` picks the client from `NEXT_PUBLIC_CHAIN_MODE`. The `fhevm` mode warns and falls back to the mock until M8.
  - `handles.ts` (moved from `/dev/seal`) holds the fake handle and bit helpers.
- **`src/store/useGame.ts`** (Zustand, game state only):
  - It wraps every client call and refreshes the snapshot afterwards.
  - Toasts, chain observer view, the latency and reduced-motion settings (persisted), and `useGameReady()`.
  - **The HUD holds the pre-raid gold and trophies until the replay ends,** so the chain having already settled doesn't spoil the ending.
- **HUD (all pages):**
  - The wordmark, and nav with a "!" pill for an unseen report and an energy pill on Raid.
  - Stats: pantry with its cap, vault, energy and next refill, trophies and league, shutters, clock.
  - `+1h` and `Sleep 8h` (mock only).
  - **Chain observer view:** pantry and vault become teal handle chips.
  - **Settings:** mock speed, reduced motion, sound, and Reset game with a confirm step.
  - A raid notice bar and an `aria-live` toast region.
- **`/` Home:**
  - The hero with the tagline.
  - The loop ring: SVG links that highlight the current phase, and become an ordered list on phones.
  - The 5-step demo checklist.
  - Rhythm cards, the "One raid is one transaction" strip and "Why only FHE", ported from the prototype using the §1.1 terms.
- **`/burrow`:**
  - Slot tabs (3, plus Layout 4 locked until upgraded), and the `EditBoard` in edit mode.
  - Tapping or keyboarding a cell sets that fork's trap or back-door lane, with a hover ghost.
  - Randomize and Discard. **Encrypt & seal** plays the §9.3 seal, flies the chip into the packed-bits panel, then seals; it charges the 50 gold re-rig fee only outside the shutters.
  - Pantry ↔ vault banking with a slider, and "Simulate an incoming raid".
  - **Defense report** card with "Watch the replay", which switches the same scene to the defender-perspective replay and back.
  - Observer view masks the bits and blocks editing.
- **`/raid`:**
  - **Targets:** gold appears only as sealed handles, plus the trophy band, energy, Cleared / Shutters / Out of energy states, and intel flags.
  - **Route mode:** the `RouteBoard`, every cell sealed, with ghost paw prints and intel dots that have icons: red "!" or ✕ for bad, teal ✓ for good. Random route; Launch.
  - **Stage stepper** driven by the client's `RaidStage`, then the raider replay on the same scene, then the result card (stars, pantry and vault gold, spill, trophies) with Find another target and Spend on upgrades.
  - There is **no debug peek**, which §9.4 forbids.
- **`/upgrades`:** the builder card with a progress bar, and 5 track cards (level pips, effect, cost, time, button state).
- **`/log`:** a table of time, call, public data, handles (teal chips) and who can decrypt; it stacks on phones.
- **Keyboard and tap input** (§8.3): `src/ui/scene/CellGrid.tsx` lays transparent DOM buttons over the canvas, labelled e.g. "Fork 3, lane 2: your pick". The grid has one tab stop, and arrow keys follow the orientation.
- **Primary buttons are now ink, not gold** (M4 open question 1), following §7.2: gold is only for the vault, coins and loot. The burrow and raid agents chose ink independently, and I aligned the global `.btn`, the replay controls and `/dev/seal` to match.
- **Bundles:** `/raid` was eagerly loading 146 kB of Pixi through a helper import. I split the pure helpers into `scene/routePicks.ts`, and Pixi now loads only through the lazy scene. Viewport link prefetch is off, because the prefetched CSS caused Chrome "preloaded but not used" warnings.

### Tests
- **Vitest:** 27 rules tests and 237 web tests.
  - `MockGameClient` (12): the prototype start state, persistence and reset, broken storage, seal fees, bank clamping, time, raid stages and settlement, intel on walked lanes only, energy, incoming raids and shutters, sleep, upgrades, slot 4.
  - Route and intel helpers, including 2,000 raids checking that dots appear only on intel lanes.
  - Seal, bits and handles.
- **Playwright, production build:** 19 tests.
  - **`m5-smoke.spec.ts` walks the whole loop:** home → seal a layout → bank → raid a camp → replay → result → upgrade → +1h → Sleep 8h → raided notice → report → all 5 checklist items done → log entries.
  - Plus the shell (8), burrow (3) and raid (5) specs, and m0. No console errors or warnings.
- **Playwright on `next dev`:** 19 tests (gallery, replay, seal). Stress test at 60 fps.

### Verification
- `pnpm check` passes.
- `pnpm build` passes. First load is 105 kB for `/burrow`, 126 kB for `/raid`, 121 kB for `/`, 118 kB for `/upgrades` and 117 kB for `/log`. Pixi, GSAP and howler stay in lazy chunks.
- `pnpm shots` passes: 19 prod tests and 19 dev tests.

### Screenshots
- `docs/shots/M5-home.png`, `M5-hud-phone.png`, `M5-upgrades.png`, `M5-log.png`
- `M5-burrow.png`, `M5-burrow-sealed.png`, `M5-burrow-report.png`, `M5-burrow-phone.png`
- `M5-raid-targets.png`, `M5-raid-route.png`, `M5-raid-intel.png`, `M5-raid-stages.png`, `M5-raid-replay.png`, `M5-raid-result.png`, `M5-raid-phone.png`, `M5-raid-phone-route.png`
- `M5-smoke-replay.png`, `M5-smoke-result.png`, `M5-smoke-home-done.png`

### How it was built
I wrote the foundation first: the rules tables, the `GameClient` contract, `MockGameClient` with its tests, the store and `CellGrid`. Three parallel subagents then built the HUD, home, upgrades and log; `/burrow`; and `/raid`. I integrated them: the HUD hold during the replay, ink primary buttons, the lazy-loading split for `/raid`, prefetch off, the true minus sign in the log, and the smoke test.

### Next: M6, mobile portrait
- The "dig down" layout in play (portrait camera following the crew vertically), touch input, the HUD collapsing, no horizontal scroll at 360 px.

### Open questions (M5)
1. **The defender replay shows a closed door on all four back-door lanes** (by design since M3: doors are honest). The defender knows their own vault lane, though, so it could show the real vault on its lane only. Do you want that?
2. **The mock's time only moves on +1h and Sleep.** Real time doesn't pass, as in the prototype, which keeps a demo deterministic. Say if you want real-time production.
3. **Observer view resets on a full reload.** It isn't persisted, on purpose, since it is a demo toggle.
4. ~~**Paw-print ghosts** in route mode come from a shared Pixi drawing.~~ Done: they are the baked part `route.paw` (no boil), drawn as plain sprites.
5. ~~**The `raid()` error path** isn't covered by e2e.~~ Done: the mock has a one-shot fault switch (`localStorage['squeakeasy.mock.fault'] = 'raid'`, read live) that reverts the next raid after `submitted`. `m5-raid` checks the toast, the return to the list, that nothing was spent and that the HUD hold is dropped.

## M4 Juice + FHE visuals + audio — done (2026-11-21)

### Done
- **§9.3 encryption visuals** (`src/scene/fog.ts`):
  - **Reveal on step:** the padlock pops (1 → 1.3 → 0, 150 ms). A circular wipe spreads from the crew's feet: an inverse sprite mask using a baked `fog.disc`, growing to the cell diagonal over 350 ms (power2.out). The glyphs scramble for 250 ms, a new hex digit every 40 ms, deterministic per cell, then shrink and fade as the true icon appears.
  - **Seek-safe:** the reveal uses only tweens, sets and proxy setters, so restart, skip and resize all restore it exactly.
  - **Drift:** `FogAmbience` drifts each glyph's pivot ±6 px on 4–6 s loops. It pauses on hit-stop and is off in reduced motion.
  - **Privacy:** the scramble only ever shows `fog.hex.*` digits (tested), and the reveal API takes no input about what's in the cell.
- **Seal animation in the editor** (`src/scene/editBoard.ts`, `/dev/seal`): `EditBoard` draws the owner's layout. **Encrypt & seal** plays:
  - a warm lantern glow on the traps (not teal)
  - fog rolling in column by column, 60 ms apart
  - a teal glyph burst from the particle pool
  - padlocks popping on (120 ms each)
  - the handle chip `0x…` flying into the packed-bits panel

  The panel shows the `euint16`: 14 bits, grouped F1–F6 plus the back door, with values in hex and decimal. **Chain observer view** seals every cell with nothing underneath. **Edit again** unseals. This becomes the base of `/burrow` in M5.
- **§9.5 juice:**
  - **`src/scene/juice.ts`:** the event table (freeze and trauma per event), trauma shake as `max * trauma² * noise(t)`, 1D value noise, a bias toward the hit direction, a `FlashGate` (334 ms minimum gap) and `addShake`, a seek-safe proxy tween.
  - **`TunnelScene`** gained a `shake` layer between the camera and the world (it rolls around the world centre) and a `frozen` setter that holds the boil clock.
  - **Hit-stop:** `ReplayController.hitStop(s)` holds the master timeline in real time: 80 ms on a trap hit, 150 ms when the crew goes down, 250 ms on vault open. It freezes the stage's tickers (squad idle loops, boil, fog drift, runtime particles), then resumes. That is the spec's "equal-length gap": planned beat times don't change and the pause is added on top. Pausing during a hold stays paused, and seeks cancel the hold.
  - **`src/scene/particles.ts`:** `ParticlePool`, capped at 120. Timeline bursts reserve sprites and fly them on ballistic setter proxies (seek-safe); `emit()` is fire-and-forget for the gallery and editor.
  - **In the replay:**
    - Trap hit: a dust puff, a 0.35 shake, the hurt flash on the front mouse only, and a hit-stop.
    - Crew down: a 0.6 shake and a hit-stop.
    - Vault open: a 40-coin pooled fountain replaces the vault's 12-coin burst, plus a 0.5 shake, a 250 ms hit-stop, a warm tint pulse **on the vault only**, and a fanfare.
    - Safe step: 6 sparkles and the `+N` pop.
    - Footprints along every walked path stay for the rest of the replay (M3 open question 3).
  - Celebrate and sad droop now start after the door swings, not before (`Vault.swingAt`).
- **§10 audio** (`src/audio/`):
  - 15 sounds (the 14 in the spec plus `uiClick`), each as `.ogg` (Vorbis) and `.mp3`, 182 KB in total, in `public/sfx/`.
  - **Our own synthesis:** they come from `scripts/sfx/generate.mjs`, an sfxr-style synth with a fixed seed, so reruns are byte-identical (`pnpm --filter @squeakeasy/web sfx`). Nothing was downloaded. They are dedicated CC0 in `public/sfx/CREDITS.md`.
  - **`sfx`** (howler): one master volume (default 0.6) and mute, both persisted in `localStorage` (try/catch). **Nothing plays before the first pointer or key gesture**; calls before that are dropped, not queued.
  - **`SoundControls`** (DOM): a mute toggle and a volume slider, ≥ 44 px.
  - **Replay cues** come from the compiler through `controller.cue()`, which drops them while seeking or paused, so skip, restart and the resize rebuild stay silent. The cues are: steps per hop, `hmm` at forks, `padlockPop` and `fogWhoosh` on every reveal, `trapClick`, `snap`/`bonk` and `eep` on hits, `coin` with pitch rising 6% per consecutive safe fork (reset on a hit), `drumRoll` with three growing `lockRattle`s, `fanfare` with coin tings, and `poof` then `sadSting` for an empty chamber.
  - **Reveal sounds are identical for traps and safe cells, and nothing trap-like plays before the step lands** (tested, §9.4).
- **§9.6 reduced motion:**
  - Off: shake, camera zoom, boil, hops and glyph drift.
  - Changed: particles drop to 3 per burst and fade in place; the wipe and scramble become a 200 ms cross-fade; the seal animation fades instead of popping.
  - Kept: hit-stops, sounds, faces and all timings.
- **Rules:** `packColumns` / `unpackColumns` (the `euint16` layout and route packing, §12), with a round-trip test over all 16,384 values.
- **Gallery:** new "Fog" cards (sealed drift; reveal → trap, safe or vault door, each with scrub, seek end and reset; a mini seal board) and "Juice" cards (dust, sparkles, coin fountain).

### Tests
- **Vitest:** 25 rules tests and 217 web tests.
  - New in `juice.test.ts`: noise bounds and smoothness, decay, max offsets, hit bias, a seek-safe shake, and the flash gate.
  - New in `particles.test.ts`: deterministic flights, a ballistic arc, stagger.
  - New in `fog.test.ts`, `editBoard.test.ts` and `handle.test.ts`: scramble timing, determinism and digits, wipe coverage, drift bounds, seal choreography, bit groups.
  - New in `compile.test.ts`:
    - reveal sounds leak nothing
    - a hit-stop holds, freezes, then resumes
    - pausing mid-hold stays paused
    - skip, seek and restart make no sound
- **Playwright on `next dev`:** 19 tests.
  - The 10 replay tests now include "silent before the first gesture, plays after it, mute persists across a reload".
  - New seal tests (6): seal, chip landing, edit again, observer, reduced motion, phone at 375 px, and fog cards seeking forward and back.
  - Gallery (3): every action, with and without reduced motion; stress at 60 fps.
- **Playwright prod:** 2 tests. No console errors or warnings anywhere.

### Verification
- `pnpm check` passes.
- `pnpm build` passes. `/dev/replay` and `/dev/seal` are 1.33 kB each (Pixi, GSAP and howler stay in their lazy chunks) and return 404 in production.
- `pnpm shots` passes: 2 prod tests and 19 dev tests. The stress test holds 60 fps.

### Screenshots
- `docs/shots/M4-seal-mid.png` (the demo's opening shot, mid-roll), `M4-seal-sealed.png`, `M4-seal-observer.png`, `M4-seal-phone.png`
- `M4-fog-reveal-sealed.png`, `M4-fog-reveal-mid.png`, `M4-fog-reveal-end.png`
- `M4-replay-<scenario>.png` and `M4-replay-<scenario>-end.png`, `M4-replay-phone.png`

### How it was built
I wrote the contracts first: `audio/names.ts`, `sfx.ts`, `juice.ts`, `particles.ts`, and the `fog.ts` / `editBoard.ts` stubs. Two parallel subagents then built the sound files with their generator, and the fog reveal, seal board and `/dev/seal`. Meanwhile I did hit-stop and cues in the controller, juice and sound in the compiler, and the fountain, dust, footprints and tint in the stage. Then I wired the fog reveal and drift into the replay and checked frames by seeking.

### Next: M5, game screens on MockGameClient
- `GameClient` and `MockGameClient`, the Zustand store, the HUD, and the `/`, `/burrow`, `/raid`, `/upgrades` and `/log` pages, plus a Playwright smoke test of the whole loop.
- **Reference files are in place** (added 2026-11-21): `docs/concept.md`, `prototype.html`, `art-research.md`. See "Reference docs check" below.

### Open questions (M4)
1. ~~**Gold on UI buttons.**~~ Resolved in M5: primary buttons are ink (§7.2).
2. **There is no music, so nothing is ducked.** §9.2 says "music duck 40%" at vault open, but §10 lists only sound effects. I left out the duck.
3. **Coin pitch "per consecutive coin in a column".** I read this as consecutive safe forks (pitch ×1.06 each, reset on a hit). The vault's fountain tings also rise within the burst.
4. **Squad-down flash.** The fatal hit already flashes the hurt mouse. A second flash 0.8 s later at the pit fall would be allowed (≥ 334 ms apart), but it looked noisy, so I left it out.
5. **The `.ogg` files are stereo.** ffmpeg here has no libvorbis, and its built-in Vorbis encoder only writes stereo. The `.mp3` fallbacks are mono.
6. ~~**The fake handle helpers**~~ Moved to `src/client/handles.ts` in M5.

### Reference docs check (2026-11-21)
I compared the three reference files with what M0–M4 built.
- **Rules match the prototype exactly:**
  - the same `TRAP_DMG`, `SQUAD_HP`, `CAP` and `PROD` tables
  - pantry slice `floor(store / 8)` per fork survived, vault loot `floor(vault / 2)`
  - the same stars table
  - trophies: rival `+10·stars` or −5, camp `+2·stars`, defender `−8·stars` or +6
  - the same packing (`pack()` = `packColumns`)

  So M1 open question 2 (`resolveRaid`'s `kind`) is just a convenience: the prototype computes trophies the same way.
- **Places where the spec wins over the references,** kept as built:
  - **Fork outcomes:** `concept.md`'s contract sketch and its "what's encrypted" table give the raider per-fork `ebool` outcomes. §12 says to expose only the HP trajectory. I'll keep flagging this for the contract dev.
  - **Replay length:** `concept.md` says 25–40 s; §9.2 and §13 say ~28 s, tested at 25–31 s.
  - **Peek:** the prototype has a "peek" ghost that shows the defender's trap in route mode. That is a debug cheat that §9.3/§9.4 forbid, so it won't be ported.
  - **Runtime:** `art-research.md` suggests `@pixi/react` and SVG parts authored in Figma. §2 and §7.3 say imperative Pixi and procedural `Graphics`, which is what we have.
- **For M5 to port from the prototype:**
  - the time model (lazy production, energy +1 every 120 min, 240 min shields, a builder queue)
  - camps refreshed daily, plus rival stores growing 80/h up to 2,600
  - loot filling the pantry up to its cap, with the overflow going to the vault
  - a 50% chance a rival re-rigs a raided slot
  - intel dots from the last raid
  - the incoming-raid report (auto-filled when the slot is unsaved)
  - the five-step demo checklist and the chain log entries, with fake handles from an FNV hash

## M3 Replay engine — done (2026-11-21)

### Done
- **`src/replay/plan.ts`:** `planReplay(input)` turns a `RaidOutcome` into ordered beats with times at 1x. It is pure, with no Pixi or GSAP.
  - Each fork gets enter 1.2, forkPause 0.8 (plus 0.4 when HP ≤ trap damage), commit 0.5, step 0.6, and resolve 0.6 (safe) or 0.9 (hit).
  - When the crew is downed, a 1.9 s `down` beat jumps straight to the outro.
  - Gate: gateEnter 1.2, gatePush 0.4, gateStep 0.6, drumRoll 1.2, then vaultOpen 1.6 or emptyChamber 1.4. The spec gives "~3 s" for the gate; I added the walk-in and step so the crew actually reaches the door.
  - Outro 1.5.
  - Labels are `col0..col5`, `gate` and `outro`.
  - Reveals come only from the rules' `revealedCells()`.
- **`src/replay/compile.ts`:** `compileReplay(input, stage, opts)` builds one paused master timeline and returns a `ReplayController`. It talks to the scene only through the `ReplayStage` interface (`src/replay/stage.ts`).
- **The gate door is honest:** every gate chamber shows the same closed door when the crew lands, the lock rattles, and only then does it open onto loot or an empty chamber (§9.4). The `'door'` reveal kind carries no outcome.
- **`src/replay/ReplayController.ts`:**
  - `play`, `pause`, `toggle`, `setSpeed(1|2)` (timeScale), `skip`, `restart`, `progress`, `time`.
  - Events: `beat`, `complete`, `change`.
  - `skip` goes to `gate`, then `outro`, then the end. It seeks with events on, so the vault loot still renders.
- **`src/replay/a11yLog.ts`:** `narrate(beat, plan)` returns lines for the aria-live log, e.g. "Fork 1, lane 1: trap. Crew HP 60 of 100." and "Gate: vault found, 450 gold." Defender lines name the attacker.
- **`src/replay/scenarios.ts`:** 5 mock raids built with the real rules: full run, squad down at F2, vault found (2 hits), empty chamber, and defender view.
- **`src/scene/replayStage.ts`** (`createReplayStage(scene)`):
  - **Raider:** all 28 cells sealed. Trap, safe-mark and vault objects exist **only** on walked cells that the outcome says get revealed. Unwalked cells have nothing behind the fog at all.
  - **Defender:** no fog. Their own traps are armed and every gate chamber shows a door.
  - Every object is pre-built in `setup()`, and beats only tween, so seek, rewind and restart restore the board exactly.
  - `Trap.trigger` and `Vault.open` use internal callbacks, so a rewind guard snapshots them.
  - Also: camera push-in toward the gate, `+N` gold badges, sparkles, and the squad scaled per cell.
  - `TunnelScene` gained a camera fit for replay mode and an `onLayout` listener.
- **DOM** (`src/ui/replay/`):
  - `ReplayControls`: Play/Pause/Restart, 1x/2x, Skip, a progress bar and a clock. Controls are ≥ 44 px and keyboard accessible.
  - `ReplayLog`: `aria-live="polite"`.
  - `ResultCard`: stars, gold and trophies in the §1.1 voice.
- **`/dev/replay`** (dev only): a scenario picker, a reduced-motion toggle, the scene, the controls, the log and the result card. Space pauses when the stage has focus. **The replay is rebuilt on resize and resumes at the same moment**, because squad and camera tweens hold absolute coordinates.
- **Gallery:** new `replay.safe` part (safe check mark).
- **UI chrome no longer uses `cipher` teal.** Focus rings and the pressed 1x/2x button are ink, keeping teal reserved for encryption visuals (§7.2). The focus ring was my own M0 slip.

### Tests
- **Vitest** (203 total):
  - `plan.test.ts` (13): beat order, labels on section starts, contiguous beats, down at F2, empty chamber, hit and low-HP timings, loot totals, defender timing matches the raider's, narration voice.
  - **Duration:** the scenarios, plus 5,000 random raids across every HP and damage level, all fall within 25–31 s whenever the crew reaches the gate.
  - `compile.test.ts` (8), using a recording fake stage:
    - labels on the master timeline and its total duration
    - reveals land on landing, and the gate opens after the drum roll
    - after a down, there are no gate calls
    - **NO-REVEAL RULE:** over 1,500 random raids in both perspectives, every stage call targets `route[col]` in a reached column; traps fire only where trapped; vault-open only when vaulted
    - beat events fire in order
    - controller skip, speed and restart
  - `replayStage.test.ts` (27): the pure setup builder, including "a raider input carrying a `layout` still gets no defender objects".
- **Playwright on `next dev`** (`pnpm gallery:shots`), 9 replay tests:
  - every scenario plays, pauses, Space-toggles, runs at 2x, skips and completes, and the result card and restart work
  - reduced motion recompiles
  - phone at 375 px: no overflow, every control ≥ 44 px
  - a resize mid-replay rebuilds and resumes
  - no console errors in any of them

### Verification
- `pnpm check` passes (21 rules tests, 182 web tests).
- `pnpm build` passes; `/dev/replay` is 1.32 kB and returns 404 in production.
- `pnpm shots` passes: 2 prod tests and 12 dev tests. Stress still holds 60 fps.

### Screenshots
- `docs/shots/M3-replay-<scenario>.png` (mid-replay) and `M3-replay-<scenario>-end.png` (result card), for full-run, down-f2, vault-found, empty-chamber and defender.
- `M3-replay-phone.png`

### How it was built
I wrote the contracts (`types.ts`, `stage.ts`), the planner, compiler, controller, narration and scenarios. Two parallel subagents built the scene stage and the DOM side. I then integrated them: wired the parts in, replaced the page's temporary dynamic import with a static one, added the resize rebuild, and removed the temporary fallbacks.

### Next: M4, juice, FHE visuals and audio
- §9.3: circular mask wipe and glyph scramble on reveal, drifting glyphs, the seal animation in the editor.
- §9.5: trauma shake, hit-stop (freeze plus a timeline gap), flashes, the pooled coin fountain, the `+N` coin ting pitch.
- §10: audio with howler.
- Reduced-motion variants.

### Open questions (M3)
1. **Forward scrubbing must fire events.** `Vault.open` uses internal calls, so any future scrubber UI must seek with `suppressEvents: false`, as `skip()` does.
2. **Replay on a phone.** The `/dev/replay` stage box is short at 375 px, so the fitted burrow is small. The proper fix is the M6 "dig down" camera.
3. **Footprint decals** along the walked path aren't done yet (scorch marks are). They fit M4.
4. **Gate beat length.** The gate takes ~5 s, against the spec's "~3 s", because the crew walks in and steps to the door. A full run is still about 28–30 s, inside the 25–31 s target.

## M2 Rig motions — done (2026-11-21)

### Done
- **`Mouse` motions** (`src/art/Mouse.ts`, SPEC §9.1). Every motion returns a finite `gsap.core.Timeline` and reads `reducedMotion` when it is built. No timers are used, so the global time scale, seeking and M3's master timeline all apply.
  - **`hopTo(x, y, dur, { moveDelay, hopDelay, face })`:**
    - 5 px arcs every 300 ms, ±5° alternating tilt, alternating feet, and a 1.12 / 0.88 squash on each landing.
    - Reduced motion: a linear slide.
  - **`idle()`:**
    - Starts automatically.
    - Breathe ±2 px with a random phase, tail sway ±6°, and a 90 ms blink every 2–5 s, only from `neutral`.
    - `setFrozen(on)` pauses all three (for hit-stop).
    - Reduced motion keeps the blink only.
  - **Other motions:**
    - `lookAround()` (0.85 s, with a `?` bubble)
    - `anticipate()` (0.4 s)
    - `hurt(dir)` (0.31 s): panic face, a 33 ms white flash, and 10 px knockback.
    - `dizzy()` (0.9 s, 3 orbiting stars)
    - `fallInPit()` (0.95 s): spins around the body centre, then a poof.
    - `celebrate(hops)` (11 px hops)
    - `sadDroop()` (ears droop 15°, head dips)
    - `sweat()`
    - `restore()`
  - **White flash:** a reused `ColorMatrixFilter` (rgb × 1.4 + 0.3) on the mouse only. Outlines stay readable and the bandit's tint survives. A shared guard keeps flashes at least 334 ms apart across all mice (SPEC §11).
  - **Fades:** an alpha-only filter, so overlapping parts fade as one image.
  - Emotes go in `mouse.fx`, which is not mirrored, so a `?` never reads backwards.
- **`Squad`** (`src/art/Squad.ts`): follow-the-leader.
  - Followers walk the leader's own path, `spacing·rank` px behind, so they take its corners and U-turns.
  - They lag by 180 ms plus a 60 ms hop stagger per rank, with a seeded ±6 px vertical jitter.
  - At the end of a mostly vertical move (portrait "dig down"), followers land beside the leader on the floor.
  - `place`, `hopTo`, `walkPath(points, speed)`, `anticipate`, `flinch(dir)` (50 ms stagger), `hurtFront`, `celebrate` (40 ms stagger), `sadDroop` (with squad pats), `fallInPit`, `lookAround`, `restore`, `setFrozen`.
  - Moves are planned from where the previously built move will leave the squad, so M3 can build a whole replay up front.
- **Gallery:**
  - New sections "Mouse motions" (leader and bandit, 10 buttons each) and "Squad" (walk, path, celebrate, sad, trap hit, fall, reset), plus a **stress** entry with 4 squads (16 mice walking).
  - The toolbar has a **Speed** select (0.1×–2×, through `gsap.globalTimeline.timeScale`) for reviewing motion, and a live **FPS** readout.
  - The Next dev badge is turned off so it doesn't cover the buttons.
- **Tests:**
  - Vitest: 134 web tests. New: 22 in `Mouse.test.ts` (timelines, durations, restore, flash spacing) and 11 in `Squad.test.ts` (lag, formation, corners, vertical moves, jitter).
  - Rules: 21 tests.
  - Gallery Playwright suite, 3 tests:
    - render, plus the silhouette check
    - every button clicked twice, with reduced motion off and on
    - **stress FPS ≥ 55**

### Verification
- `pnpm check` passes.
- `pnpm build` passes (route sizes unchanged from M1).
- `pnpm shots` passes: M0 2/2, gallery 3/3.
- **Stress: 60.0 fps** with 16 mice walking and boil on, in headless Chromium (Metal backend). I ran the gallery suite 3 times in a row and it passed every time.
- Silhouette check is now deterministic: the units use the rest pose, with idle loops zeroed. Scout / bandit stays at 12.4%.

### Screenshots
- `docs/shots/M2-gallery-mouse-motions.png`, `M2-gallery-squad.png`, and the other `M2-gallery-*` shots for the unchanged sections.
- Mid-motion contact sheets were reviewed at 0.1× (scratchpad only, not in the repo).

### Deviations from the spec
1. **Follow-the-leader has no runtime ring buffer.** The spec samples the leader's position from 180 ms ago each frame. That can't be seeked, and M3's replay must support seek, skip and 2×. The squad instead plans each follower's path at build time, with the same 180 ms lag, 60 ms stagger and ±6 px jitter.
2. **Formation spacing is 24 px, not 18.** At 18 px the leader's head hid the followers' faces. §9.1 calls its values "starting points; tune by eye". The setting is `FOLLOW.spacing`, or the `spacing` option on `Squad`.

### Next: M3, replay engine
`compileReplay` from mock `RaidOutcome`s into one master timeline with labels `col0..col5`, `gate`, `outro`. Beats enter / forkPause / commit / step / resolve, plus the gate and outro. `ReplayController` with play, pause, 1x/2x, skip and restart. Unit tests for beat order, labels, duration (25–31 s) and the no-reveal rule.

### Open questions (M2)
1. **Faces stay after a motion.** After `hurt`, `dizzy`, `sadDroop` or `celebrate`, the face stays changed until something sets it or calls `restore()`. M3's beats will set faces explicitly.
2. **Idle loops are outside the replay timeline.** Breathe, sway and blink run on GSAP's global timeline, so the replay's own speed and seeking don't touch them; only the global time scale does. That's fine visually; hit-stop uses `setFrozen`.
3. **Dizzy stars on the leader** partly overlap the tall helmet and lamp. Minor; tune in M4 if it shows in replays.

## M1 Art kit + gallery — done (2026-11-21)

### Done
- **Bake pipeline** (`src/art/`):
  - `shapes.ts`: pure polygon generators plus seeded jitter.
  - `pen.ts`: every part is drawn through a `Pen`, so boil works everywhere.
  - `ArtKit.ts`:
    - Bakes each `PartDef` once with `renderer.generateTexture`, using an explicit integer frame and a `defaultAnchor` at the part's pivot.
    - Each part gets variant 0 (clean) plus 3 boil variants. Pass `boil: false` for soft shapes.
    - `PartSprite` swaps parts and boil frames and re-anchors on each swap. Pixi's `Sprite` keeps its old anchor when the texture changes, so this is needed.
  - `boil.ts`: one shared 8 fps `BoilClock` with a `frozen` flag for hit-stop.
  - `kit.ts`: `getArtKit(renderer)` caches one kit per renderer.
- **Cast** (all procedural, tokens only, colour reservations respected):
  - `Mouse.ts`: one rig with leader / scout / tank / hauler / bandit and 7 faces. Named pivots are ready for M2: body (feet), head (neck), ears (base), tail, feet, face offset, sack fill and lamp cone.
  - `Mole.ts`: states hidden / up / bonk / smug. `popUp()`, `bonk()`, `smug()` and `hide()` each return a timeline.
  - `Trap.ts`:
    - spike / trapdoor / boulder, each with sealed / armed / triggered states plus a scorch decal.
    - `trigger()`, `reset()`, and `trapTypeFor(defenderId, fork)`.
    - `SealedCell` (fog, hex glyphs, padlock) is ready for M4's `fog.ts`. A sealed cell hides the trap completely (§9.4).
  - `Vault.ts` and `Coin.ts`: vault states closed / rattle / open / empty. `rattle()` uses amplitudes 2/4/6 px. `open(loot)` gives a simple 12-coin burst that M4 will replace with the pooled fountain. The coin has `spin()`.
  - `Emote.ts`: `?` `!` `♥` `…` bubbles, dizzy star, poof, sparkle and sweat drop, each with `pop()`.
- **Environment:**
  - `layout.ts`: `computeLayout` and `cellRect` for landscape and portrait, with junctions, floor points and a gate column 1.15× wide. 87 unit tests.
  - `tiles.ts`: lane chambers, shafts, gate stone arches, and seeded roots, pebbles, lanterns and footprints.
  - `paper.ts`: tiled value-noise grain, multiplied over the soil at 7%.
  - `/burrow` now shows the full cutaway.
- **UI icons** (`src/ui/icons.tsx`, inline SVG): heart, coin, padlock, bolt, shield, trophy, and the 4 emote bubbles.
- **`/dev/gallery`** (dev only; `notFound()` in production):
  - DOM cards with ▶ action buttons. One fixed transparent Pixi canvas draws each entry at its card's slot.
  - Toggles: boil, reduced motion, silhouette.
  - Sections: Mouse crew / faces / parts, Mole, Emotes & FX, Traps, Vault, Tiles, UI icons.
  - Each area registers itself through `src/art/parts/<area>.ts` and `src/art/gallery/<area>.ts`.
- **32 px silhouette check:** every unit is rendered at 32 px with feet aligned, and the alpha masks are compared pairwise. A pair passes when at least 10% of its pixels differ.
  - Result: **PASS**. The closest pair is scout / bandit at 12.4%; every mouse differs from the mole by more than 50%.
  - This is an automated proxy, so please also eyeball `M1-gallery-silhouette-check.png` and `M1-gallery-silhouette-mode.png`.
- **Tests:**
  - Vitest: 101 web tests (shapes, boil clock, layout, trap helpers) and 21 rules tests.
  - Playwright gallery suite (`pnpm gallery:shots`, runs on `next dev` at :3101):
    - every part bakes and no entry throws
    - no console errors or warnings
    - the silhouette check passes
    - every action button is clicked twice, with reduced motion off and then on, with no errors

### Verification
- `pnpm check` passes.
- `pnpm build` passes.
- `pnpm shots` passes (M0 prod suite 2/2, gallery suite 2/2).

### Bundle sizes (`next build`)
| Route | Size | First Load JS |
|---|---|---|
| `/` | 162 B | 106 kB |
| `/burrow` | 1.32 kB | 104 kB (Pixi, GSAP and the art kit load in a lazy chunk) |
| `/dev/gallery` | 1.32 kB | 104 kB (renders 404 in production) |

### Screenshots
`docs/shots/`:
- `M1-gallery-mouse-crew.png`, `-mouse-faces.png`, `-mouse-parts.png`
- `-mole.png`, `-emotes-fx.png`, `-traps.png`, `-vault.png`, `-tiles.png`, `-ui-icons.png`
- `-silhouette-check.png`, `-silhouette-mode.png`
- `M0-burrow.png` (now shows the tunnels)

### How it was built
I wrote the foundation (pen, bake pipeline, gallery contract and runtime, silhouette check). Five parallel subagents then built mouse, mole + FX, traps, vault, and tiles/layout/icons, each in its own files. I reviewed every screenshot and integrated.

### Next: M2, rig motions
All §9.1 methods on `Mouse` (idle, hopTo, lookAround, anticipate, hurt, dizzy, fallInPit, celebrate, sadDroop), follow-the-leader, and gallery play buttons, at 60 fps.

### Open questions (M1)
1. **Hurt flash.** `tint` can only darken, so the §9.1 "white flash" needs a white overlay sprite or a `ColorMatrixFilter`. To be decided in M2. The bandit's fur tint (`trapMetal`, which gives a grey "rat") must be restored after the flash.
2. **Portrait burrow.** At 375 px, the soil between lanes reads as dark "I" shapes. Polish this in M6.
3. **Bake time.** Baking every part with boil variants adds noticeable load time to `/burrow` (about 2.4 s total on the dev server). Options:
   - bake boil variants lazily, only when boil is switched on
   - skip boil variants in `lowPower` (`getArtKit(renderer, { boilVariants: false })` already supports this)
   - pack the parts into an atlas

   Decide in M7.
4. **Animation review tooling.** Playwright's fake clock doesn't drive GSAP's ticker. A dev-only time-scale or step hook in the gallery would make animation review and video capture easier (useful for M2–M4).
5. **Dev server output.** `next dev` now writes to `.next-dev/` (see `next.config.ts`), so the gallery dev server and `next build` can run at the same time.

## M0 Scaffold — done (2026-11-21)

### Done
- **pnpm monorepo**: `packages/rules` (`@squeakeasy/rules`) and `apps/web` (`@squeakeasy/web`). Shared `tsconfig.base.json` (`strict`, `noUncheckedIndexedAccess`).
- **Root scripts**: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm check` (all three), `pnpm build`, `pnpm dev`, `pnpm shots` (Playwright).
- **CI**: `.github/workflows/ci.yml` runs install → typecheck → lint → test → build on Node 22 (`.nvmrc`).
- **Rules** (`packages/rules/src`):
  - `constants.ts`: all §4 placeholder numbers plus the slice/vault divisors and the trophy table.
  - `types.ts`: `Lane`, `Layout`, `Route`, `RaidOutcome`, `Stars`, `TargetKind`.
  - `resolveRaid.ts`: `resolveRaid`, `starsFor`, `raiderTrophyDelta`, `defenderTrophyDelta`. Rejects malformed routes, layouts and amounts with `RangeError`.
  - `derive.ts`: `reached`, `trapped`, `gateReached`, and `revealedCells(outcome, route)`, the single source for which cells a replay may open.
  - Tests (21): every `resolveRaid` branch, the stars table, the trophy tables, and derive edge cases. A seeded property test runs 5,000 random route/layout pairs and checks three things: reveals are only on walked lanes in reached columns, every reveal matches the hidden layout, and unreached forks are never `trapped`.
- **Web** (`apps/web`): Next.js 15.5 App Router, React 19, Pixi v8, GSAP and Zustand installed (GSAP and Zustand not used yet).
  - `app/layout.tsx`: Fredoka + Nunito through `next/font/google`, title template `Squeakeasy · %s`, tagline as the meta description, and a minimal header with the wordmark.
  - `src/ui/Wordmark.tsx` + `app/icon.svg`: the mascot mark as inline SVG built from the tokens.
  - `src/art/tokens.ts`: the §7.2 tokens, `OUTLINE_PX`, `UNIT`, and a `css()` helper.
  - `src/art/tiles.ts`: `drawSoilBackground` draws sky, grass with tufts, three wavy strata, bedrock and seeded pebbles.
  - `src/scene/TunnelScene.ts`: the full §8.1 layer tree (`cameraRig → world → bg/tunnels/decals/props/fog/actors/fx`) and a `frozen` flag. The background redraws only when the stage is resized.
  - `src/scene/PixiStage.tsx`: `app.init` with the §8.4 options. Also adds a `ResizeObserver` on the host (Pixi's `resizeTo` only listens to window resizes), pauses the ticker while the tab is hidden, and tears down safely under Strict Mode's double mount.
  - `src/scene/PixiStageLazy.tsx`: `next/dynamic(..., { ssr: false })`. `/burrow` mounts it.
- **Playwright** (`apps/web/e2e/m0.spec.ts`):
  - Home shows the title and tagline.
  - `/burrow` server HTML contains no `<canvas>`, and the client canvas renders: sampled top pixel = `sky`, bottom pixel = `bedrock`.
  - No console errors or warnings, in either the production build or `next dev` (`PW_DEV=1`).

### Verification
- `pnpm check` passes (typecheck, lint, 21 tests).
- `pnpm build` passes.
- `pnpm shots` passes (2 tests), and passes again with `PW_DEV=1`.

### Bundle sizes (`next build`)
| Route | Size | First Load JS |
|---|---|---|
| `/` | 162 B | 106 kB |
| `/burrow` | 1.3 kB | 104 kB (Pixi chunk loads lazily after hydration) |
| shared | — | 103 kB |

### Screenshots
- `docs/shots/M0-home.png`
- `docs/shots/M0-burrow.png`

### Next: M1, art kit + gallery
- `ArtKit` bake pipeline (`generateTexture`, resolution `min(dpr, 2)`).
- Mouse rig with 4 headpieces and 7 faces, the mole, 3 traps × 4 states, the vault × 4 states, and tiles.
- `/dev/gallery` with play buttons and the silhouette toggle (32 px check).

### Open questions
1. ~~**Reference docs are missing.**~~ Resolved 2026-11-21: the files are in `docs/`, and the rules match the prototype (see "Reference docs check" under M4).
2. **`resolveRaid` signature.** §4 lists 6 parameters, but `trophyDelta` depends on rival vs camp. I added an optional 7th parameter, `kind: TargetKind = 'rival'`. Confirm, or move the trophy calculation out of `RaidOutcome`.
3. ~~**Not a git repo yet.**~~ Resolved 2026-11-21: the repo is on GitHub as TyronVT/squeakeasy. CI is blocked by account billing; see Status at a glance.
4. **Version pins.** TypeScript is pinned to `~5.9` (7.x is current, but typescript-eslint supports only `<6.1`). ESLint is on 9 and Vitest on 3 to match `eslint-config-next@15`. Next is pinned to `~15.5` as the spec asks (16.x is current).
5. **pnpm 12 build approvals.** `pnpm-workspace.yaml` has `allowBuilds: { esbuild: true }`, which Vitest needs. pnpm also reports "Agent skills awaiting approval: pixi.js"; I left that unapproved.
6. **Playwright on macOS** runs Chromium with `--use-angle=metal`. Headless Chromium's default backend (ANGLE on OpenGL) logs `GPU stall due to ReadPixels` driver warnings during Pixi init, which would fail the "no console warnings" check.
7. **`next/font`** failed once with a transient Google Fonts error (`Cannot read properties of null (reading '1')`) and passed on retry. CI builds need network access to Google Fonts.
8. **Mascot mark.** The padlock shackle overlaps the mouth. Refine it in M1 alongside the real face parts.
