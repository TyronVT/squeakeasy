'use client';
// Does the game client have this optional power (time skip, simulated raids, reset)? The mock and
// the local chain (evm_increaseTime) do; Sepolia doesn't, so its controls stay hidden (M8).
import { useSyncExternalStore } from 'react';
import { chainMode, getClient } from '@/client';
import { hasCap, type ClientCap } from './format';

const noSubscribe = () => () => undefined;

/**
 * `true` when `getClient()[cap]` is a function. The server render (and hydration) assume the mock's
 * answer in mock mode and "no" on a chain, so mock markup is unchanged and nothing flashes on Sepolia.
 */
export function useClientCap(cap: ClientCap): boolean {
  return useSyncExternalStore(
    noSubscribe,
    () => hasCap(getClient(), cap),
    () => chainMode() === 'mock',
  );
}
