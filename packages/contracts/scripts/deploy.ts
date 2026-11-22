// Deploy SqueakeasyGame and record where it lives, for the web app.
//   local:   pnpm --filter @squeakeasy/contracts node          (terminal 1)
//            pnpm --filter @squeakeasy/contracts deploy:local  (terminal 2)
//   sepolia: set SEPOLIA_RPC_URL and SEPOLIA_PRIVATE_KEY in the environment (never in a file), then
//            pnpm --filter @squeakeasy/contracts deploy:sepolia
// SECONDS_PER_MINUTE sets the game clock (default 60: one game minute per real minute).
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { network } from 'hardhat';

const { ethers } = await network.create();
const secondsPerMinute = Number(process.env.SECONDS_PER_MINUTE ?? 60);
const [deployer] = await ethers.getSigners();
const { chainId } = await ethers.provider.getNetwork();

console.log(`Deploying SqueakeasyGame to chain ${chainId} from ${deployer!.address} (secondsPerMinute=${secondsPerMinute})`);
const game = await ethers.deployContract('SqueakeasyGame', [secondsPerMinute]);
await game.waitForDeployment();
const address = await game.getAddress();
const block = (await game.deploymentTransaction()?.wait())?.blockNumber ?? 0;
// Draw today's bandit camps so a fresh deployment is raidable right away.
await (await game.refreshCamps()).wait();

const root = fileURLToPath(new URL('..', import.meta.url));
mkdirSync(`${root}deployments`, { recursive: true });
const record = { chainId: Number(chainId), address, secondsPerMinute, deployBlock: block, deployedAt: new Date().toISOString() };
writeFileSync(`${root}deployments/${chainId}.json`, `${JSON.stringify(record, null, 2)}\n`);
console.log(`SqueakeasyGame at ${address} (block ${block}); wrote deployments/${chainId}.json`);
