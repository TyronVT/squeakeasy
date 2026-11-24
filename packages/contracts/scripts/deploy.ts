// Deploy the game contract and record where it lives, for the web app.
//   local:   pnpm --filter @squeakeasy/contracts node          (terminal 1)
//            pnpm --filter @squeakeasy/contracts deploy:local  (terminal 2)
//   sepolia: pnpm --filter @squeakeasy/contracts deploy:sepolia  (scripts/deploy-sepolia.sh: Alchemy RPC
//            from ALCHEMY_API_KEY, the private key asked for with input hidden)
// By default this deploys contract v2: the `SqueakeasyV2Logic` library first, then `SqueakeasyGameV2` linked
// to it. SQUEAKEASY_CONTRACT=v1 deploys the old `SqueakeasyGame` instead (the web app's chain client speaks
// v2 only since P5, so a v1 deployment is for the contract tests and comparisons).
// SECONDS_PER_MINUTE sets the game clock (default 60: one game minute per real minute).
// The record goes to deployments/<chainId>.json for v2 (what the web app reads) and deployments/<chainId>.v1.json
// for v1, so a v2 deploy never overwrites the v1 baseline's record. It is written before the camps are drawn,
// so a failed draw cannot lose the address (the web client draws them on the first camp raid anyway).
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { network } from 'hardhat';

const { ethers } = await network.create();
const secondsPerMinute = Number(process.env.SECONDS_PER_MINUTE ?? 60);
const which = (process.env.SQUEAKEASY_CONTRACT ?? 'v2').trim().toLowerCase();
if (which !== 'v1' && which !== 'v2') {
  console.error(`SQUEAKEASY_CONTRACT must be v1 or v2 (got "${which}").`);
  process.exit(1);
}
const version = which === 'v1' ? 1 : 2;
const contract = version === 1 ? 'SqueakeasyGame' : 'SqueakeasyGameV2';
const [deployer] = await ethers.getSigners();
const { chainId } = await ethers.provider.getNetwork();

const balance = await ethers.provider.getBalance(deployer!.address);
console.log(`Deployer ${deployer!.address} on chain ${chainId}: ${ethers.formatEther(balance)} ETH`);
if (balance === 0n) {
  console.error('The deployer has no ETH for gas. Fund it (a Sepolia faucet) and run this again.');
  process.exit(1);
}

// Price each transaction from the chain's own base fee. Hardhat's default falls back to a 1 gwei tip,
// and the node then refuses any deploy whose gas limit times that fee is more than the balance
// ("gas required exceeds"), even though Sepolia's base fee is a few wei. DEPLOY_TIP_WEI overrides the tip.
const fees: { maxFeePerGas?: bigint; maxPriorityFeePerGas?: bigint } = {};
if (chainId !== 31337n) {
  const baseFee = (await ethers.provider.getBlock('latest'))?.baseFeePerGas ?? null;
  if (baseFee !== null) {
    const tip = BigInt(process.env.DEPLOY_TIP_WEI ?? 1_000_000);
    fees.maxPriorityFeePerGas = tip;
    fees.maxFeePerGas = baseFee * 2n + tip;
    console.log(`Fees: base ${baseFee} wei, tip ${tip} wei`);
  }
}

let library: string | undefined;
if (version === 2) {
  // v2's ciphertext work lives in a linked library (EIP-170 size limit): deploy it, then link it.
  console.log('Deploying SqueakeasyV2Logic');
  const lib = await ethers.deployContract('SqueakeasyV2Logic', fees);
  await lib.waitForDeployment();
  library = await lib.getAddress();
  console.log(`SqueakeasyV2Logic at ${library}`);
}
console.log(`Deploying ${contract} (secondsPerMinute=${secondsPerMinute})`);
const game = library
  ? await ethers.deployContract(contract, [secondsPerMinute], { libraries: { SqueakeasyV2Logic: library }, ...fees })
  : await ethers.deployContract(contract, [secondsPerMinute], fees);
await game.waitForDeployment();
const address = await game.getAddress();
const block = (await game.deploymentTransaction()?.wait())?.blockNumber ?? 0;

const root = fileURLToPath(new URL('..', import.meta.url));
const file = `deployments/${chainId}${version === 1 ? '.v1' : ''}.json`;
mkdirSync(`${root}deployments`, { recursive: true });
const record = {
  chainId: Number(chainId),
  contract,
  version,
  address,
  ...(library ? { library } : {}),
  secondsPerMinute,
  deployBlock: block,
  deployedAt: new Date().toISOString(),
};
writeFileSync(`${root}${file}`, `${JSON.stringify(record, null, 2)}\n`);
console.log(`${contract} at ${address} (block ${block}); wrote ${file}`);

// Draw today's bandit camps so a fresh deployment is raidable right away.
try {
  await (await game.getFunction('refreshCamps')(fees)).wait();
  console.log("Drew today's bandit camps.");
} catch (e) {
  console.error(`refreshCamps failed (${(e as Error).message.split('\n')[0]}); the first camp raid draws them instead.`);
}

if (version === 2 && chainId !== 31337n) {
  // The local web app reads deployments/31337.json itself; elsewhere it needs these at build time.
  console.log(`\nWeb app (apps/web/.env.local):\n` +
    `NEXT_PUBLIC_CHAIN_MODE=fhevm\n` +
    `NEXT_PUBLIC_CHAIN_ID=${chainId}\n` +
    `NEXT_PUBLIC_GAME_ADDRESS=${address}\n` +
    `NEXT_PUBLIC_GAME_DEPLOY_BLOCK=${block}`);
}
