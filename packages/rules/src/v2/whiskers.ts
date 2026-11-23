// Whiskers (PIVOT §2.5, §2.7): the public sniff currency. Settled lazily the way the contract settles
// energy: one whisker every WHISKER_REGEN_MIN game minutes up to the cap; the regen clock restarts when a
// raider spends from full. All times are game minutes.
import { UPGRADES, WHISKERS_MAX, WHISKERS_PER_NOSE, WHISKER_REGEN_MIN } from './constants';
import type { WhiskerState } from './types';

/** Whisker cap at a `nose` level (clamped to the track: 3 → 5). */
export function whiskerCap(noseLevel = 0): number {
  const l = Math.min(UPGRADES.nose.max, Math.max(0, Math.floor(noseLevel)));
  return WHISKERS_MAX + WHISKERS_PER_NOSE * l;
}

/** A full set of whiskers at game minute `now`. */
export function fullWhiskers(now: number, cap: number = whiskerCap()): WhiskerState {
  return { whiskers: cap, since: now };
}

/** Whiskers at `now` after regeneration, and the game minute the next one arrives (null when full). */
export function whiskersAt(s: WhiskerState, now: number, cap: number = whiskerCap()): { whiskers: number; nextAt: number | null } {
  if (s.whiskers >= cap) return { whiskers: s.whiskers, nextAt: null };
  const gained = now <= s.since ? 0 : Math.floor((now - s.since) / WHISKER_REGEN_MIN);
  const w = s.whiskers + gained;
  if (w >= cap) return { whiskers: cap, nextAt: null };
  return { whiskers: w, nextAt: s.since + (gained + 1) * WHISKER_REGEN_MIN };
}

/** Settle regeneration into the stored state (the regen clock keeps its phase). */
export function settleWhiskers(s: WhiskerState, now: number, cap: number = whiskerCap()): WhiskerState {
  if (s.whiskers >= cap) return s;
  const { whiskers } = whiskersAt(s, now, cap);
  const gained = whiskers - s.whiskers;
  return { whiskers, since: s.since + gained * WHISKER_REGEN_MIN };
}

/** Spend `cost` whiskers at `now`. Throws if the raider has too few. */
export function spendWhiskers(s: WhiskerState, cost: number, now: number, cap: number = whiskerCap()): WhiskerState {
  if (!Number.isInteger(cost) || cost < 1) throw new RangeError('whisker cost must be a positive integer');
  const settled = settleWhiskers(s, now, cap);
  if (settled.whiskers < cost) throw new RangeError('not enough whiskers');
  const since = settled.whiskers >= cap ? now : settled.since;
  return { whiskers: settled.whiskers - cost, since };
}
