# Playing on the chain (M8)

Squeakeasy runs on two game clients (SPEC §5, §12):

- **Mock** (default): everything in the browser, no wallet, no chain. `pnpm dev` and play.
- **FHEVM**: the `SqueakeasyGameV2` contract ("Crews & Kinds", PIVOT P5) on a local Hardhat node or on
  Sepolia. Gold, vault, layouts, routes and crews are encrypted on chain; only your wallet can decrypt them.
  The old `SqueakeasyGame` (v1) is still in the repo and deployable, but the web app talks to v2 only.

`NEXT_PUBLIC_CHAIN_MODE=fhevm` switches the web app to the chain client. In chain mode every page sits behind
the **chain gate** until a wallet is connected, on the right network, and has named its burrow (one
`register` transaction on the first visit). The HUD then shows a wallet chip (short address + chain);
**Settings → Wallet → Disconnect** signs out.

All commands run from the repo root.

## Local chain (Hardhat)

Three terminals:

```sh
# 1. A local FHEVM-enabled Hardhat node on http://127.0.0.1:8545
pnpm --filter @squeakeasy/contracts node

# 2. Deploy SqueakeasyV2Logic + SqueakeasyGameV2 (writes packages/contracts/deployments/31337.json, which the web app reads)
pnpm --filter @squeakeasy/contracts deploy:local

# 3. The web app in chain mode
NEXT_PUBLIC_CHAIN_MODE=fhevm pnpm dev
```

Open http://localhost:3000 and pick **Use local dev wallet**. That is Hardhat dev account #1, already funded
with test ETH for gas; its private key is public, so never use it anywhere real. Accounts #2 and #3 are the
local rivals: **Sleep 8h** and **Simulate an incoming raid** make one of them raid you.

Notes:

- `deploy:local` runs the game clock fast: one game minute per 6 real seconds (`SECONDS_PER_MINUTE=6`;
  set it yourself to change it). `+1h`, **Sleep 8h**, **Simulate an incoming raid** use `evm_increaseTime`
  and only exist on the local chain.
- Restarting the node wipes the chain: deploy again (step 2) and reload the page.
- A browser wallet works too: add the network (RPC `http://127.0.0.1:8545`, chain id `31337`), import a
  Hardhat dev key, then use **Connect wallet**. The gate offers **Switch to Local Hardhat** when the wallet is
  on another network.
- No env file is needed: the address and deploy block come from `deployments/31337.json`.
- If the gate says there is no `SqueakeasyGameV2` at the configured address, the node was restarted or
  the deployment is a v1 one: run `deploy:local` again.

### Integration test (the chain client on a local node)

`apps/web/src/client/chain/FhevmGameClient.it.test.ts` drives the real `FhevmGameClient` against the node:
register, seal a layout with its manifest (and a mismatched one, which reads back as empty forks), bank,
raid a camp with an ember mouse, Sleep 8h (a dev rival raids you; the defense replay is checked against rules
v2 `resolveRaid` on the layout that defended), sniff that rival (answers checked against rules v2
`answerSniff` on the rival's own seal; the rival is refused the answer), take revenge (free, single use; the
rival decrypts its replay data as the defender, a third wallet is refused), upgrade the nose, and read the log. It needs a fresh deployment for every run:

```sh
pnpm --filter @squeakeasy/contracts node              # terminal 1
pnpm --filter @squeakeasy/contracts deploy:local      # terminal 2, before each run
cd apps/web && CHAIN_IT=1 NEXT_PUBLIC_CHAIN_MODE=fhevm pnpm vitest run src/client/chain/FhevmGameClient.it.test.ts
```

Without `CHAIN_IT` it is skipped, so `pnpm check` never needs a node. The browser version of the same loop
is `e2e/m8-chain.spec.ts` (`npx playwright test -c playwright.chain.config.ts`, with the node running).

### Deploying v1 locally

`deploy:local` and `deploy:sepolia` deploy v2 by default. `SQUEAKEASY_CONTRACT=v1` in front of either
deploys the old `SqueakeasyGame` instead (no library) and writes `deployments/<chainId>.v1.json`, so it never
overwrites the v2 record the web app reads. Every record says which contract it is (`contract`, `version`;
v2 also records the `library` address). The web app refuses a v1 address.

## Sepolia

### 1. Deploy V2 to Sepolia

You run this, on your own machine (never in a cloud or automated session). You need:

- a **deployer wallet** with Sepolia ETH. Use a throwaway wallet. The deploy is three transactions. On the
  local stack they take about 16.5M gas in all (library 2.95M, game 5.39M, camp draw 8.1M); Sepolia estimates
  far more for contract creation (library about 21M, game about 38.5M, measured 2026-11-24). The script prices
  them from the chain's base fee (a few wei on Sepolia), so a small balance is enough;
- a **Sepolia RPC**: `ALCHEMY_API_KEY=…` in `apps/web/.env.local` (an Alchemy app with Ethereum Sepolia
  enabled), or `SEPOLIA_RPC_URL=…` in your shell for any other provider.

From the repo root, on this branch (or main once it is merged):

```sh
pnpm install --frozen-lockfile
pnpm --filter @squeakeasy/contracts deploy:sepolia
# 10x game clock for the demo (fixed at deploy time; the default is 1 game minute per real minute):
# SECONDS_PER_MINUTE=6 pnpm --filter @squeakeasy/contracts deploy:sepolia
```

It asks for the deployer's private key with the input hidden (or reads `SEPOLIA_PRIVATE_KEY` from your shell),
so the key never lands in a file or your shell history. Then it prints:

```
Deployer 0x… on chain 11155111: … ETH   (it stops here if the balance is 0)
Deploying SqueakeasyV2Logic
SqueakeasyV2Logic at 0x…
Deploying SqueakeasyGameV2 (secondsPerMinute=60)
SqueakeasyGameV2 at 0x… (block …); wrote deployments/11155111.json
Drew today's bandit camps.

Web app (apps/web/.env.local):
NEXT_PUBLIC_CHAIN_MODE=fhevm
NEXT_PUBLIC_CHAIN_ID=11155111
NEXT_PUBLIC_GAME_ADDRESS=0x…
NEXT_PUBLIC_GAME_DEPLOY_BLOCK=…
```

`packages/contracts/deployments/11155111.json` holds `contract` (`SqueakeasyGameV2`), `version` (2), `address`,
`library`, `secondsPerMinute`, `deployBlock` and `deployedAt`. Commit it on a branch. The record is written before the
camp draw; if the draw fails, the game still works (the first camp raid draws the camps).

Then paste the four printed lines into `apps/web/.env.local` (next step), and restart `pnpm dev` or rebuild.
The v1 baseline's record is kept in `deployments/11155111.v1.json`; the web app does not use it.

### 2. Configure the web app

Copy `apps/web/.env.example` to `apps/web/.env.local` and fill it in:

| Variable | Where it is used | Value |
|---|---|---|
| `NEXT_PUBLIC_CHAIN_MODE` | browser | `fhevm` |
| `NEXT_PUBLIC_CHAIN_ID` | browser | `11155111` |
| `NEXT_PUBLIC_GAME_ADDRESS` | browser | `address` from `deployments/11155111.json` (the `SqueakeasyGameV2`, not the library) |
| `NEXT_PUBLIC_GAME_DEPLOY_BLOCK` | browser | `deployBlock` from the same file (event scans start here) |
| `NEXT_PUBLIC_RPC_URL` | browser | a Sepolia JSON-RPC URL for reads (default: publicnode). On Sepolia, a read it refuses goes to a second public RPC (Tenderly's gateway): publicnode prunes old logs (`pruned history unavailable`), and the event scan starts at the deploy block |
| `ZAMA_RELAYER_API_KEY` | **server only** | your Zama relayer API key |

`NEXT_PUBLIC_*` values are baked into the client bundle at build time, so rebuild or restart `pnpm dev` after
changing them. Never put a secret in a `NEXT_PUBLIC_` variable.

### 3. The relayer proxy

The Zama SDK in the browser encrypts inputs and decrypts results through Zama's relayer. The browser never
talks to it directly. It calls this app's proxy, `/api/relayer/11155111/…`
(`apps/web/app/api/relayer/[chainId]/[[...path]]/route.ts`), which:

- forwards the method, path, query and body to `https://relayer.testnet.zama.org` (the SDK's `sepolia`
  preset), streaming both ways;
- adds the key from `ZAMA_RELAYER_API_KEY` as the `x-api-key` header when it is set (the only form Zama's
  hosted relayer accepts; without a key the testnet relayer still answers, rate-limited), and passes through only the SDK's own headers (`content-type`, `accept`, `zama-sdk-*`,
  `x-zama-sdk-*`), never cookies or auth;
- answers **404** for chains it doesn't proxy (only Sepolia) and **403** for cross-site browser requests.

The proxy also mirrors Zama's FHE key files. The relayer's `v2/keyurl` answer links to the public key and
the CRS (4.6 MB) in an S3 bucket in `eu-west-1`, which downloads at a few KB/s from some networks, so the
first encryption waited minutes on "Seal your orders". The proxy rewrites those links to
`/api/relayer/11155111/keys/<bucket>/<path>`, fetches the file server-side and returns it unchanged with
long cache headers, so the host's CDN serves it. Only Zama's key bucket is ever fetched this way.

`NEXT_PUBLIC_RELAYER_URL` overrides the proxy URL if you host the relayer proxy somewhere else.

### 4. Play

`pnpm dev` (or `pnpm build && pnpm --filter @squeakeasy/web start`), then **Connect wallet** with a browser
wallet (MetaMask, Rabby…) holding Sepolia ETH. The gate asks the wallet to switch to Sepolia if needed, then
asks for a burrow name.

There is no time skip, simulated raid or reset on Sepolia: time passes on its own and raids come from real
players. **To raid another player you need two wallets**, each with Sepolia ETH and a named burrow, for example
two browser profiles. Bandit camps work with a single wallet.

### The v1 baseline (P0), from a checkout of main

P0's safety net is the pre-pivot game (`SqueakeasyGame`, v1) on Sepolia, played by main's web app. It is
already deployed: `0xE83f4C73EAB2A9Dc53d10250dCaDfb7B693273c4`, block 12193539, one game minute per real minute
(`deployments/11155111.json` on main, `deployments/11155111.v1.json` here). main's `deploy.ts` knows v1 only,
so a baseline (re)deploy or a baseline web app runs from a separate checkout of main:

```sh
git worktree add ../squeakeasy-v0 main
cd ../squeakeasy-v0
pnpm install --frozen-lockfile
cp ../squeakeasy/apps/web/.env.local apps/web/.env.local   # from your usual checkout: ALCHEMY_API_KEY, ZAMA_RELAYER_API_KEY
# Only for a fresh baseline (it overwrites main's deployments/11155111.json):
pnpm --filter @squeakeasy/contracts deploy:sepolia
```

In that checkout's `apps/web/.env.local`, set `NEXT_PUBLIC_CHAIN_MODE=fhevm`, `NEXT_PUBLIC_CHAIN_ID=11155111`
and `NEXT_PUBLIC_GAME_ADDRESS` / `NEXT_PUBLIC_GAME_DEPLOY_BLOCK` to the v1 address and block (the same names
as v2), then `pnpm dev`. Play the two-wallet loop and tag that commit `v0-baseline`. Never point this branch's
web app at the v1 address: it refuses it on connect.

## Contract v2 ("Crews & Kinds")

`SqueakeasyGameV2` (PIVOT P2, P5) sits beside v1 and is what the web app's chain client talks to. It links
the `SqueakeasyV2Logic` library; `scripts/deploy.ts` deploys the library first and passes its address:

```ts
const lib = await ethers.deployContract('SqueakeasyV2Logic');
const game = await ethers.deployContract('SqueakeasyGameV2', [secondsPerMinute], {
  libraries: { SqueakeasyV2Logic: await lib.getAddress() },
});
```

Its ABI is exported as `@squeakeasy/contracts/v2` (`pnpm --filter @squeakeasy/contracts abi` writes both).

### Sizes and costs (measured 2026-11-24, P7)

Runtime bytecode against EIP-170's 24,576 bytes: `SqueakeasyGameV2` **24,473** (103 left; init code 25,352 of
49,152; it was 24,336 before the owner's 2026-11-24 changes: no sniffs through shutters, newest revenge token
only, guards level at 1,500 gold), `SqueakeasyV2Logic` 13,396 (11,180 left), v1 `SqueakeasyGame` 20,679.

Per transaction on the local cleartext FHEVM stack (worst case over the contract suite; caps: 20,000,000 HCU
global and 5,000,000 HCU depth per transaction, gate 80%; gas cap 16,777,216, EIP-7825):

| Transaction | HCU global | HCU depth | Gas used | Gas vs cap |
|---|---|---|---|---|
| `register` | 9,333,272 (46.7%) | 529,064 (10.6%) | 10.57M | 63% |
| `rig` | 6,586,248 (32.9%) | 1,159,096 (23.2%) | 7.72M | 46% |
| `raid` | 12,020,148 (60.1%) | 2,361,128 (47.2%) | 11.47M | 68% |
| `raidCamp` | 12,232,148 (61.2%) | 2,361,128 (47.2%) | 11.00M | 66% |
| `sniff` | 434,092 (2.2%) | 215,964 (4.3%) | 1.17M | 7% |
| `revenge` | 12,444,148 (62.2%) | 2,361,128 (47.2%) | 10.78M (10.95M in the integration run before the newest-token check) | 64% |
| `refreshCamps` | 7,249,568 (36.2%) | 529,064 (10.6%) | 8.37M | 50% |

Everything fits. The tightest is gas on `raid`: Hardhat's estimate runs about 15-20% above gas used (13.2M in P2,
79% of the cap). The local stack also writes every result to its CleartextDB, so Sepolia gas should be lower,
but it is unmeasured there, and so are Sepolia's HCU caps (the numbers above are the protocol defaults). If a
raid fails on Sepolia with an out-of-gas or HCU error, that is the first thing to look at. Players need some
Sepolia ETH too: about 10.5M gas to register, 7.5M per seal and 11M per raid.

### How the chain client maps onto it

`apps/web/src/client/chain/FhevmGameClient.ts` uses rules v2's encodings, the same bits the contract reads:

| GameClient call | Contract | Encoding |
|---|---|---|
| `sealLayout(slot, layout, manifest)` | `rig(slot, encLayout, proof, manifest)` | `packLayout` → `euint32`; `packManifest` → plain `uint32`. `manifestProblem` is checked first, with the contract's wording. |
| `raid(target, route, crew)` | `raid` / `raidCamp` | `packRoute(route, crew)` → `euint32`. A locked crew element is refused client-side (the contract would quietly fight it as plain). |
| `revenge(raidId, route, crew)` | `revenge(raidId, encRouteCrew, proof)` | as `raid`; no energy, shutters ignored, single use, newest token per rival only. Used, replaced and expired tokens are refused client-side first (rules v2 `revengeSuperseded` on the tokens in raid order), in the contract's order. |
| `sniff(target, question)` | `sniff(target, question)` | `packSniff` → one byte; the answer handle from the `Sniffed` event is user-decrypted by the asker. Camps and shuttered targets are refused client-side first (rules v2 `sniffProblem` with `shieldUntil`); a `Shielded` revert on a sniff gets the sniff's line. |
| `startUpgrade(key)` | `startUpgrade(k)` + `confirmUpgrade` | `k` = index in rules v2 `UPGRADE_KEYS` (cap, prod, slot, kinds, crew, budget, nose) |

Reads:

- **Your deck** decrypts to the layout that defends (rules v2 `effectiveLayout`): a seal that did not match
  its manifest reads back as empty forks, vault lane kept. Manifests come from `getPlayer().manifests`.
- **Outcomes**: `hpAfter`, `forkEvent` (`unpackForkEvents`), slice, loot, vaulted and `route` (`unpackRoute`
  gives the route and the crew) are user-decrypted by the raider or the defender; stars are public and
  `settle`d for trophies right after the raid.
- **Target cards**: a rival's manifest is `getPlayer().manifests[next]`; `sniffsLeft` is
  `sniffRoom(you, target)`. Camps show the chain's manifest once drawn (before that, the same templates
  from `CAMP_MANIFESTS`). Camps cannot be sniffed: the contract sniffs player burrows only (the mock refuses them too).
- **Whiskers**: `getPlayer().whiskers` / `whiskersNextAt`; the cap follows the `nose` level shown.
- **Your sniffs on a target** (`getSniffs`): your `Sniffed` events on the slot that defends them next, with
  no `Rigged` of that slot since (the contract's per-seal count works the same way).
- **Revenge tokens** come from events alone: each `Raided` on you by a rival that is not itself a revenge
  raid (a `RevengeTaken` names those) earns one, issued at that block's timestamp; a `RevengeTaken` with its
  `tokenRaidId` marks it used. Expiry is checked like the contract does it: whole game minutes since the
  raid, `>= REVENGE_TTL_MIN` is expired. (`getRaid(raidId)` also has `revenge`, `revengeUsed` and `at`.)
  Only the newest token per rival is listed: the contract keeps each (defender, raider) pair's newest
  token-earning raid id privately and has no view for it, so the client takes the newest non-revenge `Raided`
  per rival (rules v2 `newestRevenge`, ordered by raid id).
- **Sniffs on you** (/burrow's "Noses at your door"): `Sniffed` events naming you as the target from the last
  day, five at most: asker, question, slot and time (one block-time and one name lookup each). Never the answer.

### Sniff and revenge (P5)

- `sniff(target, question)` takes the one-byte question from rules v2 `packSniff`. It spends whiskers (`whiskersOf`, `whiskerCap`, also in `getPlayer`) and asks the target's next-defending seal. The `Sniffed` event names the asker, target, slot, question and the answer handle. Only the asker may decrypt the answer (`sniffAnswer(id)`); the defender sees the question in the event, never the answer. `sniffRoom(asker, target)` says how many whiskers' worth are left on that seal.
- `sniff` reverts `Shielded` while the target's shutters are down (`block.timestamp < shieldUntil`), before the seal's limit and whiskers are checked. There is no revenge exception for sniffs.
- `revenge(raidId, encRouteCrew, proof)` is the defender's free raid back on that raid's raider, through their shutters. It works for `REVENGE_TTL_MIN` game minutes after the raid, once. A revenge raid earns no token back. Only the pair's newest token works: a newer token-earning raid by the same raider replaces the older token (`RevengeSuperseded`, checked after `RevengeUsed` and before `RevengeExpired`, so a replaced token says so even once it would have expired), and the new token's 24 h start at the newer raid.
- Upgrade prices: `upgradeCost(kinds, 2)`, the level that unlocks guards, is 1,500 gold (rules v2 `GUARD_UNLOCK_COST`); every other level matches rules v2 `UPGRADES`.
- The game contract is near the 24,576-byte limit (EIP-170). New ciphertext work belongs in `SqueakeasyV2Logic`.

## Secrets

- `.env`, `.env.*` and `.env*.local` are git-ignored (only `.env.example` is tracked). Never commit a real
  env file, the relayer key, or a private key.
- `ZAMA_RELAYER_API_KEY` is read only by the server route. The browser never sees it.
- The Hardhat dev accounts are public keys: never send real funds to them.
