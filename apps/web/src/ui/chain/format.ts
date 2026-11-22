// Pure helpers for the chain gate and the HUD wallet chip (M8). No React.
import type { GameClient } from '@/client';

/** `0x1234567890abcdef…` → `0x1234…cdef` (what wallets show). */
export function shortAddress(address: string | undefined | null): string {
  if (!address) return '';
  return address.length <= 12 ? address : `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export const BURROW_NAME_MAX = 24;

export type NameCheck = { ok: true; name: string } | { ok: false; error: string };

/** UTF-8 bytes: what the contract measures (`register` reverts with BadName past 24). */
export function nameBytes(name: string): number {
  return new TextEncoder().encode(name).length;
}

/** The burrow name a player typed: trimmed, 1–24 characters (UTF-8 bytes, like the contract). */
export function checkBurrowName(raw: string): NameCheck {
  const name = raw.trim();
  if (!name) return { ok: false, error: 'Give your burrow a name first.' };
  if (nameBytes(name) > BURROW_NAME_MAX) {
    const plain = name.length === nameBytes(name);
    return { ok: false, error: plain ? `Keep it to ${BURROW_NAME_MAX} characters or fewer.` : `Too long: accents and symbols count double, keep it shorter.` };
  }
  return { ok: true, name };
}

/** Optional client powers the UI shows controls for (mock and local chain: yes; Sepolia: no). */
export type ClientCap = 'advanceTime' | 'sleep' | 'simulateIncomingRaid' | 'reset';

export function hasCap(client: Pick<GameClient, ClientCap>, cap: ClientCap): boolean {
  return typeof client[cap] === 'function';
}
