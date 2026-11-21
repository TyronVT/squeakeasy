// What the next level of each upgrade track does (prototype `eff`), in UI terms (SPEC §1.1).
import { BASE_DECK, PRODUCTION_PER_HOUR, SQUAD_HP, STORE_CAP, TRAP_DMG, type UpgradeKey } from '@squeakeasy/rules';

const n = (v: number | undefined) => (v ?? 0).toLocaleString('en-US');

export const UPGRADE_BLURB: Record<UpgradeKey, string> = {
  trap: 'Every trap in your burrow bites harder.',
  hp: 'Your crew can take more hits on a raid.',
  cap: 'Your pantry holds more gold before it spills over.',
  prod: 'Your burrow digs up more gold every hour.',
  slot: 'One more layout in the rotation, so raider intel goes stale faster.',
};

/** `40 → 50 damage per hit` for level index `l` (0 = level 1). */
export function upgradeEffect(key: UpgradeKey, l: number): string {
  switch (key) {
    case 'trap':
      return `${TRAP_DMG[l]} → ${TRAP_DMG[l + 1]} damage per hit`;
    case 'hp':
      return `${SQUAD_HP[l]} → ${SQUAD_HP[l + 1]} crew HP per raid`;
    case 'cap':
      return `${n(STORE_CAP[l])} → ${n(STORE_CAP[l + 1])} gold in the pantry`;
    case 'prod':
      return `${PRODUCTION_PER_HOUR[l]} → ${PRODUCTION_PER_HOUR[l + 1]} gold per hour`;
    case 'slot':
      return `${BASE_DECK} → ${BASE_DECK + 1} rotating layouts`;
  }
}

/** What the track gives right now (shown when maxed). */
export function upgradeNow(key: UpgradeKey, l: number): string {
  switch (key) {
    case 'trap':
      return `${TRAP_DMG[l]} damage per hit`;
    case 'hp':
      return `${SQUAD_HP[l]} crew HP per raid`;
    case 'cap':
      return `${n(STORE_CAP[l])} gold in the pantry`;
    case 'prod':
      return `${PRODUCTION_PER_HOUR[l]} gold per hour`;
    case 'slot':
      return `${BASE_DECK + l} rotating layouts`;
  }
}
