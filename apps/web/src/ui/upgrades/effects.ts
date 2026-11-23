// What the next level of each upgrade track does (prototype `eff`), in UI terms (SPEC §1.1).
// v2 tracks (PIVOT §2.7): `trap` and `hp` are gone; `kinds`, `crew`, `budget` and `nose` unlock options.
import { BASE_DECK, PRODUCTION_PER_HOUR, STORE_CAP } from '@squeakeasy/rules';
import {
  budgetFor,
  CREW_UNLOCKS,
  KIND_UNLOCKS,
  PIECES,
  unlockedElements,
  unlockedKinds,
  WHISKERS_MAX,
  WHISKERS_PER_NOSE,
  type UpgradeKey,
} from '@squeakeasy/rules/v2';

const n = (v: number | undefined) => (v ?? 0).toLocaleString('en-US');
const list = (xs: readonly string[]) => (xs.length ? xs.join(', ') : 'nothing new');
const pieceNames = (kinds: readonly (keyof typeof PIECES)[]) => list(kinds.map((k) => PIECES[k].name.toLowerCase()));
const mice = (els: readonly string[]) => list(els.map((e) => `${e} mice`));

export const UPGRADE_BLURB: Record<UpgradeKey, string> = {
  cap: 'Your pantry holds more gold before it spills over.',
  prod: 'Your burrow digs up more gold every hour.',
  slot: 'One more layout in the rotation, so raider intel goes stale faster.',
  kinds: 'New pieces for your forks: axes, frost vents, then guard mice.',
  crew: 'New elements for your raiding crew, to counter what a burrow shows.',
  budget: 'One more rig point per layout.',
  nose: 'One more whisker, for one more sniff.',
};

/** `12 → 13 rig points` for level index `l` (0 = level 1). */
export function upgradeEffect(key: UpgradeKey, l: number): string {
  switch (key) {
    case 'cap':
      return `${n(STORE_CAP[l])} → ${n(STORE_CAP[l + 1])} gold in the pantry`;
    case 'prod':
      return `${PRODUCTION_PER_HOUR[l]} → ${PRODUCTION_PER_HOUR[l + 1]} gold per hour`;
    case 'slot':
      return `${BASE_DECK} → ${BASE_DECK + 1} rotating layouts`;
    case 'kinds':
      return `unlocks ${pieceNames(KIND_UNLOCKS[l + 1] ?? [])}`;
    case 'crew':
      return `unlocks ${mice(CREW_UNLOCKS[l + 1] ?? [])}`;
    case 'budget':
      return `${budgetFor(l)} → ${budgetFor(l + 1)} rig points`;
    case 'nose':
      return `${WHISKERS_MAX + WHISKERS_PER_NOSE * l} → ${WHISKERS_MAX + WHISKERS_PER_NOSE * (l + 1)} whiskers`;
  }
}

/** What the track gives right now (shown when maxed). */
export function upgradeNow(key: UpgradeKey, l: number): string {
  switch (key) {
    case 'cap':
      return `${n(STORE_CAP[l])} gold in the pantry`;
    case 'prod':
      return `${PRODUCTION_PER_HOUR[l]} gold per hour`;
    case 'slot':
      return `${BASE_DECK + l} rotating layouts`;
    case 'kinds':
      return pieceNames(unlockedKinds(l));
    case 'crew':
      return mice(unlockedElements(l));
    case 'budget':
      return `${budgetFor(l)} rig points`;
    case 'nose':
      return `${WHISKERS_MAX + WHISKERS_PER_NOSE * l} whiskers`;
  }
}
