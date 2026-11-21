// Mock raids for the replay engine (M3 acceptance). Outcomes come from the real rules,
// so they are exactly what the contract would return for these routes and layouts.
import { resolveRaid, type Lane, type Layout, type Route } from '@squeakeasy/rules';
import type { ReplayInput, ReplayTrapType } from './types';

const L = (...l: Lane[]): Lane[] => l;
const TRAPS: ReplayTrapType[] = ['spike', 'trapdoor', 'boulder', 'spike', 'boulder', 'trapdoor'];

export interface ReplayScenario {
  id: string;
  label: string;
  input: ReplayInput;
}

function scenario(
  id: string,
  label: string,
  route: Route,
  layout: Layout,
  opts: { perspective?: 'raider' | 'defender'; hp?: number; dmg?: number; store?: number; vault?: number } = {},
): ReplayScenario {
  const { perspective = 'raider', hp = 100, dmg = 40, store = 1600, vault = 900 } = opts;
  return {
    id,
    label,
    input: {
      perspective,
      route,
      outcome: resolveRaid(route, layout, hp, dmg, store, vault),
      layout: perspective === 'defender' ? layout : undefined,
      attackerName: 'pip.eth',
      defenderName: 'nyx.eth',
      trapTypes: TRAPS,
    },
  };
}

// Defender layout used by every scenario: traps in lanes 0,1,2,3,0,1; vault in lane 2.
const LAYOUT: Layout = L(0, 1, 2, 3, 0, 1, 2);

export const SCENARIOS: ReplayScenario[] = [
  // Every fork safe, right gate lane: the longest raider replay.
  scenario('full-run', 'Full run · vault found', L(3, 3, 3, 2, 2, 2, 2), LAYOUT),
  // Hit at F1 and F2 with 60 damage: down at F2 (column 1).
  scenario('down-f2', 'Squad down at F2', L(0, 1, 0, 0, 1, 1, 1), LAYOUT, { dmg: 60 }),
  // Two hits, survives, finds the vault.
  scenario('vault-found', 'Vault found (2 hits)', L(0, 0, 2, 0, 3, 3, 2), LAYOUT),
  // All forks survived, wrong gate lane.
  scenario('empty-chamber', 'Empty chamber', L(3, 3, 3, 2, 2, 2, 0), LAYOUT),
  // Same raid as vault-found, seen by the defender (their layout visible).
  scenario('defender', 'Defender view', L(0, 0, 2, 0, 3, 3, 2), LAYOUT, { perspective: 'defender' }),
];

export function scenarioById(id: string): ReplayScenario | undefined {
  return SCENARIOS.find((s) => s.id === id);
}
