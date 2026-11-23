# Playing on the chain (M8)

Squeakeasy runs on two game clients (SPEC §5, §12):

- **Mock** (default): everything in the browser, no wallet, no chain. `pnpm dev` and play.
- **FHEVM**: the `SqueakeasyGame` contract on a local Hardhat node or on Sepolia. Gold, vault and layouts
  are encrypted on chain; only your wallet can decrypt them.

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

# 2. Deploy SqueakeasyGame (writes packages/contracts/deployments/31337.json, which the web app reads)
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
It also draws today's bandit camps, so the game is raidable right away.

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

## Contract v2 ("Crews & Kinds", not deployed yet)

`SqueakeasyGameV2` (PIVOT P2) sits beside v1 and isn't wired to the web app or the deploy scripts yet (P5 and P7). It links the `SqueakeasyV2Logic` library, so deploy the library first and pass its address:

```ts
const lib = await ethers.deployContract('SqueakeasyV2Logic');
const game = await ethers.deployContract('SqueakeasyGameV2', [secondsPerMinute], {
  libraries: { SqueakeasyV2Logic: await lib.getAddress() },
});
```

Its ABI is exported as `@squeakeasy/contracts/v2` (`pnpm --filter @squeakeasy/contracts abi` writes both). A raid uses about 11.5M gas on the local stack, under the 16,777,216 per-transaction gas cap (EIP-7825). See `docs/PROGRESS.md` (P2) for the HCU and gas measurements.

Sniff and revenge (P5):

- `sniff(target, question)` takes the one-byte question from rules v2 `packSniff`. It spends whiskers (`whiskersOf`, `whiskerCap`, also in `getPlayer`) and asks the target's next-defending seal. The `Sniffed` event names the asker, target, slot, question and the answer handle. Only the asker may decrypt the answer (`sniffAnswer(id)`); the defender sees the question in the event, never the answer. `sniffRoom(asker, target)` says how many whiskers' worth are left on that seal.
- `revenge(raidId, encRouteCrew, proof)` is the defender's free raid back on that raid's raider, through their shutters. It works for `REVENGE_TTL_MIN` game minutes after the raid, once. A client can tell whether a token is ready from `getRaid(raidId)`: `defender`, `revenge` (a revenge raid earns no token), `revengeUsed` and `at`. Add `REVENGE_TTL_MIN × secondsPerMinute` to `at` for the expiry.
- The game contract is near the 24,576-byte limit (EIP-170). New ciphertext work belongs in `SqueakeasyV2Logic`.

## Secrets

- `.env`, `.env.*` and `.env*.local` are git-ignored (only `.env.example` is tracked). Never commit a real
  env file, the relayer key, or a private key.
- `ZAMA_RELAYER_API_KEY` is read only by the server route. The browser never sees it.
- The Hardhat dev accounts are public keys: never send real funds to them.
