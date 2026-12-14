# Squeakeasy

**Raid burrows nobody can see into, not even us.**

Squeakeasy is a raid-and-defend game built on [Zama FHEVM](https://docs.zama.ai/protocol). You rig traps in your burrow, seal the layout, and send a crew of three mice into other players' sealed burrows. Layouts, routes, crews and gold stay encrypted on chain. The contract works out every raid on ciphertext, and only the two players involved can read what happened.

Entry for the Zama Developer Program, Season 5 (Confidential Gaming).

> **Disclaimer:** This project is not audited, endorsed or operated by Zama. Use at your own risk.

- **Play:** https://squeakeasy.atalusan.com (Sepolia; needs a wallet with Sepolia ETH)
- **Contract:** `SqueakeasyGameV2` at [`0x4884A5184e4f817173c1cE51d3839784C456484A`](https://sepolia.etherscan.io/address/0x4884A5184e4f817173c1cE51d3839784C456484A) on Sepolia
- **No wallet?** `pnpm dev` runs the whole game in your browser in mock mode ([Run it](#run-it))

![Home: the burrow, missions and the raid button](docs/readme/home.png)

## How it plays

**Rig and seal.** Your burrow is a grid: six forks deep, four lanes wide, with a vault behind one of four back doors. Fill the forks with spikes, ember grates, swinging axes, frost vents and guard mice, within a 12-point budget. Sealing encrypts the layout in your browser before it goes on chain. What you publish is the **manifest**, a count of each piece ("5 ember grates"). Where the pieces sit, and which door hides the vault, stays secret.

![Rigging a layout: the rig kit, budget pips and the seal button](docs/readme/burrow.png)

**Read the manifest, pick a crew.** Ember melts frost, frost freezes iron, iron doesn't burn. Your three mice take turns leading, so crew order decides which element meets which fork first. A lead mouse that counters a hazard takes no damage. One that is weak to it takes double.

![Picking a crew against a rival's manifest](docs/readme/crew.png)

**Sniff, then raid.** Before raiding you can spend whiskers to ask a sealed burrow a question. A scout walks one lane through three forks and reports which of them are blocked. The vault question asks "Is the vault in the top two lanes?" The contract answers on ciphertext, and only you can decrypt the answer. Then you pick one lane per fork and a back door, and launch.

![A sealed rival burrow: every fork locked, a scout's private report on the side](docs/readme/sniff.png)

**Watch the replay.** The contract resolves the raid under encryption. Your browser decrypts only what your crew actually walked through and replays it: forks cleared, hazards countered, gold nicked, the vault cracked or the chamber empty.

![Replay: the crew counters a hazard on fork 2](docs/readme/replay.png)

![Raid result: stars, gold from the pantry and vault, trophies](docs/readme/result.png)

**Get raided, take revenge.** While you're away, rivals raid you. The raid report shows their route and crew, so you can study their habits. Each raid gives you a revenge token: one free raid back that ignores their shutters.

![Raid report: the attacker's crew, your manifest and a revenge button](docs/readme/report.png)

Between raids, upgrades unlock new piece kinds, crew elements, rig points and whiskers (sniffs). Upgrades open up options; none of them add raw damage or HP.

## Privacy model

On a public chain, a burrow whose contents are known but whose positions are hidden can't exist. Neither can a question whose answer only the asker can read. FHE makes both possible.

| | Who can read it |
|---|---|
| Layout (which piece sits on which fork and lane), vault door | the defender only |
| Manifest (how many of each piece), rig budget | everyone |
| Route and crew of a raid | the raider and that defender |
| Raid outcome (forks reached, damage, gold taken) | the raider and that defender |
| Stars and trophies of a raid | everyone (settled with a decryption proof) |
| Gold in pantry and vault | its owner only |
| A sniff's question / its answer | everyone / the asker only |
| That a raid or a sniff happened | everyone |

- The raider's browser packs the route and crew into one encrypted `euint32` and sends it with an input proof. The contract walks it through the encrypted layout with `FHE.*` operations (`SqueakeasyV2Logic.sol`) and grants decryption of the results only to the raider and the defender.
- **Nothing the raider can decrypt reveals a lane their route didn't walk, or any fork after the crew fell.** Property tests in `apps/web/src/replay/compile.test.ts` and `plan.test.ts` keep this true.
- The contract checks the encrypted layout against the public manifest under encryption. A layout that doesn't match defends as empty, so lying about your manifest leaves your burrow undefended.
- Decryption goes through the Zama relayer. The app asks the wallet for one `UserDecryptRequestVerification` signature per session, and nobody else (including us) can read your burrow.

## Architecture

```
packages/rules       Pure TypeScript game rules: raid resolution, pieces, elements, upgrades, balance.
                     The single source of truth; UI and replay code never recompute outcomes.
packages/contracts   SqueakeasyGameV2 + SqueakeasyV2Logic (Solidity, @fhevm/solidity 0.13), Hardhat,
                     local FHEVM tests, deploy scripts. SqueakeasyGame (v1) is the pre-pivot baseline.
apps/web             Next.js 15 app. GameClient interface with two implementations:
                       MockGameClient    everything in the browser, no wallet (default)
                       FhevmGameClient   viem + @zama-fhe/sdk against the contract
                     Server route /api/relayer proxies the Zama relayer so its API key stays server-side.
                     Rendering: DOM UI + one PixiJS v8 scene; GSAP replays compiled from the decrypted outcome.
```

Contract and mock agree with the rules package through parity tests (mock vs rules, contract vs rules). Chain setup and the environment variables are under [Run it](#run-it).

Measured gas on Sepolia (2026-12-03): `register` 11.9M, `raid` 10.4M, `revenge` 10.4M, `startUpgrade` 1.45M, `settle` 0.5M. The per-transaction cap is 16.8M (EIP-7825).

## Art and sound

Every character, trap and tile is drawn in code: PixiJS `Graphics` built from a small set of shared colour and shape tokens. **No AI-generated art, no downloaded images, no sprite packs.** Every piece has a play button in `/dev/gallery`.

![The hazards in /dev/gallery: sealed, armed, triggered and countered states](docs/readme/hazards.png)

The game works with a keyboard and a screen reader (zero axe violations across the Playwright suite), respects reduced motion, and has a phone layout.

<img src="docs/readme/phone.png" alt="Picking a crew on a phone" width="300">

## Run it

Node ≥ 22.12, pnpm via corepack.

```sh
pnpm install --frozen-lockfile
pnpm dev                     # http://localhost:3000, mock mode: no wallet, no chain
```

The home page checklist walks the loop: rig → bank → raid → replay → loot → upgrade, then sleep and get raided.

**On a local FHEVM chain** (three terminals):

```sh
pnpm --filter @squeakeasy/contracts node          # local FHEVM Hardhat node on :8545
pnpm --filter @squeakeasy/contracts deploy:local  # writes packages/contracts/deployments/31337.json
NEXT_PUBLIC_CHAIN_MODE=fhevm pnpm dev
```

Then pick **Use local dev wallet** (a funded Hardhat dev account; its key is public, never use it anywhere real). **Sleep 8h** and **Simulate an incoming raid** make a local rival raid you.

**On Sepolia:** `pnpm --filter @squeakeasy/contracts deploy:sepolia` asks for a deployer key (hidden input) and prints the lines for `apps/web/.env.local`. Copy `apps/web/.env.example` and fill in:

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_CHAIN_MODE` | `fhevm` |
| `NEXT_PUBLIC_CHAIN_ID` | `11155111` |
| `NEXT_PUBLIC_GAME_ADDRESS`, `NEXT_PUBLIC_GAME_DEPLOY_BLOCK` | printed by the deploy (also in `packages/contracts/deployments/11155111.json`) |
| `NEXT_PUBLIC_RPC_URL` | optional Sepolia RPC for reads |
| `ZAMA_RELAYER_API_KEY` | server only: your Zama relayer key |

The browser never calls the Zama relayer directly. It goes through `/api/relayer/11155111/…`, which adds the API key server-side and mirrors the FHE key files so the host's CDN serves them.

**Checks:**

```sh
pnpm check                                       # typecheck + lint + unit tests, all packages
pnpm build && pnpm --filter @squeakeasy/web check:bundles
pnpm --filter @squeakeasy/web exec playwright test
pnpm --filter @squeakeasy/contracts test         # contract tests on a local FHEVM, no network
```

## Credits

- **Fonts:** [Fredoka](https://fonts.google.com/specimen/Fredoka), [Lilita One](https://fonts.google.com/specimen/Lilita+One) and [Nunito](https://fonts.google.com/specimen/Nunito), SIL Open Font License, via `next/font`.
- **Sound effects:** synthesized from scratch by `apps/web/scripts/sfx/generate.mjs` (no samples), CC0. List in [`apps/web/public/sfx/CREDITS.md`](apps/web/public/sfx/CREDITS.md).
- **Music:** six tracks supplied by the author (`apps/web/public/music`).
- **Built with:** [Zama FHEVM](https://docs.zama.ai/protocol), [Next.js](https://nextjs.org), [PixiJS](https://pixijs.com), [GSAP](https://gsap.com), [howler.js](https://howlerjs.com), [viem](https://viem.sh).

## Licence

[BSD-3-Clause-Clear](LICENSE).
