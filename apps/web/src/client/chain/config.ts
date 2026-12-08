// Which chain the FHEVM client talks to (SPEC §12, M8). Pure: read from NEXT_PUBLIC_* env at build time.
//
//   NEXT_PUBLIC_CHAIN_MODE=fhevm         turn on the chain client (default: mock)
//   NEXT_PUBLIC_CHAIN_ID=31337|11155111  local Hardhat node (default) or Sepolia
//   NEXT_PUBLIC_RPC_URL                  JSON-RPC for reads (default: the local node / a public Sepolia RPC)
//   NEXT_PUBLIC_GAME_ADDRESS             SqueakeasyGameV2 address (default: packages/contracts/deployments/<id>.json)
//   NEXT_PUBLIC_GAME_DEPLOY_BLOCK        first block to scan for events (default: from the deployment file)
//   NEXT_PUBLIC_RELAYER_URL              Sepolia only: our relayer proxy (default: /api/relayer/11155111);
//                                        the Zama relayer API key stays server-side (ZAMA_RELAYER_API_KEY)
import localDeployment from '@squeakeasy/contracts/deployments/31337.json';

export const LOCAL_CHAIN_ID = 31337;
export const SEPOLIA_CHAIN_ID = 11155111;

/**
 * The Hardhat 3 FHEVM plugin's cleartext stack signs inputs and decryptions for this gateway domain
 * (@fhevm/host-contracts-cleartext 0.13.1). The SDK's `hardhat` preset still points at the older mock
 * stack's domain (gateway 10901), which makes every input proof fail signer checks; we override it.
 */
export const CLEARTEXT_GATEWAY = {
  gatewayChainId: 100733346448153,
  verifyingContractAddressInputVerification: '0x6189F6c0c3E40B4a3c72ec86262295D78d845297',
  verifyingContractAddressDecryption: '0xEaaA2FC6BC259dF015Aa7Dc8e59e0B67df622721',
} as const;

/**
 * Sepolia contracts the SDK checks the FHE public key and CRS against before encrypting (from
 * @fhevm/sdk 0.13.9's own sepolia definition). @zama-fhe/sdk 3.8.0's preset omits them, and
 * @fhevm/sdk 0.13.9 refuses to encrypt without KMSGeneration, so patches/@zama-fhe__sdk@3.8.0.patch
 * passes these fields through. Drop both when @zama-fhe/sdk ships them in its preset.
 */
export const SEPOLIA_KEY_CONTRACTS = {
  kmsGenerationContractAddress: '0x77389113d7000EcBCfc2bDed57202f5f46109934',
  protocolConfigContractAddress: '0x51f9AFBc89Ea792e1a21a12AB802ab58D4dbee83',
} as const;

/** Hardhat's well-known dev accounts (public keys, local chain only; never fund them anywhere real). */
export const DEV_ACCOUNTS = [
  '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d', // #1: the player
  '0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a', // #2: rival who raids you on "Sleep 8h"
  '0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6', // #3: second rival
] as const;

export interface ChainConfig {
  chainId: number;
  chainName: string;
  rpcUrl: string;
  /** Second RPC for reads the first one refuses (publicnode prunes old logs: "pruned history unavailable"). */
  rpcFallbackUrl: string | null;
  gameAddress: `0x${string}` | null;
  deployBlock: bigint;
  /** Real seconds per game minute (the contract's clock); read on chain, this is the fallback. */
  secondsPerMinute: number;
  relayerUrl: string;
  local: boolean;
}

// Next.js inlines NEXT_PUBLIC_* into the browser bundle only where they are written out literally
// (`process.env.NEXT_PUBLIC_X`); a dynamic `process.env[name]` is undefined in the browser.
function publicEnv() {
  return {
    NEXT_PUBLIC_CHAIN_ID: process.env.NEXT_PUBLIC_CHAIN_ID,
    NEXT_PUBLIC_RPC_URL: process.env.NEXT_PUBLIC_RPC_URL,
    NEXT_PUBLIC_GAME_ADDRESS: process.env.NEXT_PUBLIC_GAME_ADDRESS,
    NEXT_PUBLIC_GAME_DEPLOY_BLOCK: process.env.NEXT_PUBLIC_GAME_DEPLOY_BLOCK,
    NEXT_PUBLIC_RELAYER_URL: process.env.NEXT_PUBLIC_RELAYER_URL,
  };
}

function env(name: keyof ReturnType<typeof publicEnv>): string | undefined {
  const v = publicEnv()[name];
  return v && v.trim() ? v.trim() : undefined;
}

export function chainConfig(): ChainConfig {
  const chainId = Number(env('NEXT_PUBLIC_CHAIN_ID') ?? LOCAL_CHAIN_ID);
  const local = chainId === LOCAL_CHAIN_ID;
  const dep = local ? localDeployment : null;
  const address = env('NEXT_PUBLIC_GAME_ADDRESS') ?? dep?.address ?? null;
  return {
    chainId,
    chainName: local ? 'Local Hardhat' : chainId === SEPOLIA_CHAIN_ID ? 'Sepolia' : `Chain ${chainId}`,
    rpcUrl: env('NEXT_PUBLIC_RPC_URL') ?? (local ? 'http://127.0.0.1:8545' : 'https://ethereum-sepolia-rpc.publicnode.com'),
    rpcFallbackUrl: chainId === SEPOLIA_CHAIN_ID ? 'https://sepolia.gateway.tenderly.co' : null,
    gameAddress: address ? (address as `0x${string}`) : null,
    deployBlock: BigInt(env('NEXT_PUBLIC_GAME_DEPLOY_BLOCK') ?? dep?.deployBlock ?? 0),
    secondsPerMinute: dep?.secondsPerMinute ?? 60,
    relayerUrl: env('NEXT_PUBLIC_RELAYER_URL') ?? `/api/relayer/${chainId}`,
    local,
  };
}
