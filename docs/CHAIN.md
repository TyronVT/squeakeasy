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
raid a camp with an ember mouse, Sleep 8h (a dev rival raids you), sniff that rival (answers checked
against rules v2 `answerSniff` on the rival's own seal; the rival is refused the answer), take revenge
(free, single use), upgrade the nose, and read the log. It needs a fresh deployment for every run:

```sh
pnpm --filter @squeakeasy/contracts node              # terminal 1
pnpm --filter @squeakeasy/contracts deploy:local      # terminal 2, before each run
cd apps/web && CHAIN_IT=1 NEXT_PUBLIC_CHAIN_MODE=fhevm pnpm vitest run src/client/chain/FhevmGameClient.it.test.ts
```

Without `CHAIN_IT` it is skipped, so `pnpm check` never needs a node. The browser version of the same loop
is `e2e/m8-chain.spec.ts` (`npx playwright test -c playwright.chain.config.ts`, with the node running).

### Deploying v1

`deploy:local` and `deploy:sepolia` deploy v2 by default. `SQUEAKEASY_CONTRACT=v1` in front of either
deploys the old `SqueakeasyGame` instead (no library). The deployment record says which one it is
(`contract`, `version`; v2 also records the `library` address). The web app refuses a v1 address.

## Sepolia

### 1. Deploy the contract

You need a Sepolia RPC and a deployer wallet holding some Sepolia ETH (from a faucet). Use a throwaway
wallet for this, not your main one.

1. **RPC:** put a free Alchemy API key (https://dashboard.alchemy.com/, an app with Ethereum Sepolia enabled)
   in `apps/web/.env.local` as `ALCHEMY_API_KEY=…`. The deploy builds the Alchemy Sepolia URL from it. To use
   another provider, set `SEPOLIA_RPC_URL` instead.
2. **Deploy**, from the repo root:

   ```sh
   pnpm --filter @squeakeasy/contracts deploy:sepolia
   ```

   It asks for the deployer's private key with the input hidden, so the key never lands in a file or your
   shell history (or set `SEPOLIA_PRIVATE_KEY` in the environment yourself). It prints the deployer's
   balance and stops before sending anything if the wallet is empty. Put `SECONDS_PER_MINUTE=6` in front
   for a 10x game clock (the default is one game minute per real minute; it is fixed at deploy time).

The script prints the contract address and deploy block and writes `packages/contracts/deployments/11155111.json`.
It deploys `SqueakeasyV2Logic` first, links it into `SqueakeasyGameV2`, and draws today's bandit camps, so
the game is raidable right away. Note that `deployments/11155111.json` and any `NEXT_PUBLIC_GAME_ADDRESS`
from before P5 point at a v1 contract, which the web app no longer talks to: deploy v2 and update both.

### 2. Configure the web app

Copy `apps/web/.env.example` to `apps/web/.env.local` and fill it in:

| Variable | Where it is used | Value |
|---|---|---|
| `NEXT_PUBLIC_CHAIN_MODE` | browser | `fhevm` |
| `NEXT_PUBLIC_CHAIN_ID` | browser | `11155111` |
| `NEXT_PUBLIC_GAME_ADDRESS` | browser | `address` from `deployments/11155111.json` |
| `NEXT_PUBLIC_GAME_DEPLOY_BLOCK` | browser | `deployBlock` from the same file (event scans start here) |
| `NEXT_PUBLIC_RPC_URL` | browser | a Sepolia JSON-RPC URL for reads (default: a public node) |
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

`NEXT_PUBLIC_RELAYER_URL` overrides the proxy URL if you host the relayer proxy somewhere else.

### 4. Play

`pnpm dev` (or `pnpm build && pnpm --filter @squeakeasy/web start`), then **Connect wallet** with a browser
wallet (MetaMask, Rabby…) holding Sepolia ETH. The gate asks the wallet to switch to Sepolia if needed, then
asks for a burrow name.

There is no time skip, simulated raid or reset on Sepolia: time passes on its own and raids come from real
players. **To raid another player you need two wallets**, each with Sepolia ETH and a named burrow, for example
two browser profiles. Bandit camps work with a single wallet.

## Contract v2 ("Crews & Kinds")

`SqueakeasyGameV2` (PIVOT P2, P5) sits beside v1 and is what the web app's chain client talks to. It links
the `SqueakeasyV2Logic` library; `scripts/deploy.ts` deploys the library first and passes its address:

```ts
const lib = await ethers.deployContract('SqueakeasyV2Logic');
const game = await ethers.deployContract('SqueakeasyGameV2', [secondsPerMinute], {
  libraries: { SqueakeasyV2Logic: await lib.getAddress() },
});
```

Its ABI is exported as `@squeakeasy/contracts/v2` (`pnpm --filter @squeakeasy/contracts abi` writes both). A raid uses about 11.5M gas on the local stack, under the 16,777,216 per-transaction gas cap (EIP-7825). See `docs/PROGRESS.md` (P2) for the HCU and gas measurements.

### How the chain client maps onto it

`apps/web/src/client/chain/FhevmGameClient.ts` uses rules v2's encodings, the same bits the contract reads:

| GameClient call | Contract | Encoding |
|---|---|---|
| `sealLayout(slot, layout, manifest)` | `rig(slot, encLayout, proof, manifest)` | `packLayout` → `euint32`; `packManifest` → plain `uint32`. `manifestProblem` is checked first, with the contract's wording. |
| `raid(target, route, crew)` | `raid` / `raidCamp` | `packRoute(route, crew)` → `euint32`. A locked crew element is refused client-side (the contract would quietly fight it as plain). |
| `revenge(raidId, route, crew)` | `revenge(raidId, encRouteCrew, proof)` | as `raid`; no energy, shutters ignored, single use |
| `sniff(target, question)` | `sniff(target, question)` | `packSniff` → one byte; the answer handle from the `Sniffed` event is user-decrypted by the asker |
| `startUpgrade(key)` | `startUpgrade(k)` + `confirmUpgrade` | `k` = index in rules v2 `UPGRADE_KEYS` (cap, prod, slot, kinds, crew, budget, nose) |

Reads:

- **Your deck** decrypts to the layout that defends (rules v2 `effectiveLayout`): a seal that did not match
  its manifest reads back as empty forks, vault lane kept. Manifests come from `getPlayer().manifests`.
- **Outcomes**: `hpAfter`, `forkEvent` (`unpackForkEvents`), slice, loot, vaulted and `route` (`unpackRoute`
  gives the route and the crew) are user-decrypted by the raider or the defender; stars are public and
  `settle`d for trophies right after the raid.
- **Target cards**: a rival's manifest is `getPlayer().manifests[next]`; `sniffsLeft` is
  `sniffRoom(you, target)`. Camps show the chain's manifest once drawn (before that, the same templates
  from `CAMP_MANIFESTS`). Camps cannot be sniffed on chain: the contract sniffs player burrows only.
- **Whiskers**: `getPlayer().whiskers` / `whiskersNextAt`; the cap follows the `nose` level shown.
- **Your sniffs on a target** (`getSniffs`): your `Sniffed` events on the slot that defends them next, with
  no `Rigged` of that slot since (the contract's per-seal count works the same way).
- **Revenge tokens** come from events alone: each `Raided` on you by a rival that is not itself a revenge
  raid (a `RevengeTaken` names those) earns one, issued at that block's timestamp; a `RevengeTaken` with its
  `tokenRaidId` marks it used. Expiry is checked like the contract does it: whole game minutes since the
  raid, `>= REVENGE_TTL_MIN` is expired. (`getRaid(raidId)` also has `revenge`, `revengeUsed` and `at`.)

### Sniff and revenge (P5)

- `sniff(target, question)` takes the one-byte question from rules v2 `packSniff`. It spends whiskers (`whiskersOf`, `whiskerCap`, also in `getPlayer`) and asks the target's next-defending seal. The `Sniffed` event names the asker, target, slot, question and the answer handle. Only the asker may decrypt the answer (`sniffAnswer(id)`); the defender sees the question in the event, never the answer. `sniffRoom(asker, target)` says how many whiskers' worth are left on that seal.
- `revenge(raidId, encRouteCrew, proof)` is the defender's free raid back on that raid's raider, through their shutters. It works for `REVENGE_TTL_MIN` game minutes after the raid, once. A revenge raid earns no token back.
- The game contract is near the 24,576-byte limit (EIP-170). New ciphertext work belongs in `SqueakeasyV2Logic`.

## Secrets

- `.env`, `.env.*` and `.env*.local` are git-ignored (only `.env.example` is tracked). Never commit a real
  env file, the relayer key, or a private key.
- `ZAMA_RELAYER_API_KEY` is read only by the server route. The browser never sees it.
- The Hardhat dev accounts are public keys: never send real funds to them.
