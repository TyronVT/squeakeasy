// SPEC §5: `getClient()` picks the mock or (M8) the FHEVM client from NEXT_PUBLIC_CHAIN_MODE.
import type { GameClient } from './GameClient';
import { MockGameClient } from './MockGameClient';

export * from './GameClient';
export { MockGameClient, clockLabel, durationLabel } from './MockGameClient';

export type ChainMode = 'mock' | 'fhevm';

export function chainMode(): ChainMode {
  return process.env.NEXT_PUBLIC_CHAIN_MODE === 'fhevm' ? 'fhevm' : 'mock';
}

let client: GameClient | null = null;

/** The one client for this browser tab (client components only). */
export function getClient(): GameClient {
  if (client) return client;
  if (chainMode() === 'fhevm') {
    // M8: FhevmGameClient. Until then the mock keeps the app playable.
    console.warn('Squeakeasy: NEXT_PUBLIC_CHAIN_MODE=fhevm is not built yet (M8); using the mock client.');
  }
  client = new MockGameClient();
  return client;
}

/** Tests only: drop the cached client. */
export function resetClientForTests(): void {
  client = null;
}
