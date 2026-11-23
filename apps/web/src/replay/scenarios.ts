// Mock raids for the replay engine (M3 acceptance, v2 since P4). Outcomes come from the real rules
// (`resolveRaid` v2, DEFAULT_RULES), so they are exactly what the contract would return for these
// routes, crews and layouts.
import { DEFAULT_RULES, resolveRaid, type Crew, type ForkPiece, type Lane, type Layout, type Route } from '@squeakeasy/rules/v2';
import type { ReplayInput, ReplayTrapType } from './types';

const L = (...l: Lane[]): Lane[] => l;
const P = (kind: ForkPiece['kind'], lane: Lane): ForkPiece => ({ kind, lane });
const TRAPS: ReplayTrapType[] = ['spike', 'trapdoor', 'boulder', 'spike', 'boulder', 'trapdoor'];
const PLAIN: Crew = ['plain', 'plain', 'plain'];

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
  opts: { perspective?: 'raider' | 'defender'; crew?: Crew; store?: number; vault?: number } = {},
): ReplayScenario {
  const { perspective = 'raider', crew = PLAIN, store = 1600, vault = 900 } = opts;
  return {
    id,
    label,
    input: {
      perspective,
      route,
      crew,
      outcome: resolveRaid(route, crew, layout, store, vault, 'rival', DEFAULT_RULES),
      layout: perspective === 'defender' ? layout : undefined,
      attackerName: 'pip.eth',
      defenderName: 'nyx.eth',
      trapTypes: TRAPS,
    },
  };
}

/**
 * Defender layout used by every scenario (11 rig points): F1 spike (lane 1), F2 ember grate (2),
 * F3 swinging axe (3), F4 frost vent (4), F5 ember guard (lanes 1–2), F6 spike (2); vault in lane 3.
 * (Lanes 1-based here, as players read them.)
 */
const LAYOUT: Layout = {
  forks: [P('spike', 0), P('grate', 1), P('axe', 2), P('vent', 3), P('guardEmber', 0), P('spike', 1)],
  vault: 2,
};

export const SCENARIOS: ReplayScenario[] = [
  // Every fork clear, right gate lane: the longest raider replay.
  scenario('full-run', 'Full run · vault found', L(3, 3, 3, 2, 2, 2, 2), LAYOUT),
  // Spike at F1, ember grate at F2: 50 + 50, down at F2 (column 1).
  scenario('down-f2', 'Squad down at F2', L(0, 1, 0, 0, 1, 1, 1), LAYOUT),
  // Spike at F1 (50), the ember guard's second lane at F5 (35): survives on 15 HP, finds the vault.
  scenario('vault-found', 'Vault found (2 hits)', L(0, 0, 0, 2, 1, 2, 2), LAYOUT),
  // All forks survived, wrong gate lane.
  scenario('empty-chamber', 'Empty chamber', L(3, 3, 3, 2, 2, 2, 0), LAYOUT),
  // Iron counters the ember grate (F2), frost counters the axe (F3); seen by the defender.
  scenario('defender', 'Defender view', L(3, 1, 2, 2, 2, 2, 2), LAYOUT, { perspective: 'defender', crew: ['plain', 'iron', 'frost'] }),
  ...v2Pair(
    'counter',
    'Counters',
    // Iron counters the ember grate (F2), frost the axe (F3), iron the ember guard (F5); vault found.
    L(3, 1, 2, 2, 0, 3, 2),
    ['plain', 'iron', 'frost'],
  ),
  ...v2Pair(
    'weak-hit',
    'Weak hit',
    // The swinging axe (iron) meets the Ember lead at F3: double damage, down at F3.
    L(3, 3, 2, 0, 0, 0, 0),
    ['plain', 'plain', 'ember'],
  ),
  ...v2Pair(
    'guard-fight',
    'Guard fight',
    // The Ember lead walks lane 2 at F5, the ember guard's second lane: a guard fight (35); vault found.
    L(3, 3, 3, 2, 1, 3, 2),
    ['plain', 'ember', 'plain'],
  ),
];

/** A raider scenario and its defender twin (the same raid seen from the burrow): ids `id` and `defender-id`. */
function v2Pair(id: string, label: string, route: Route, crew: Crew): ReplayScenario[] {
  return [
    scenario(id, label, route, LAYOUT, { crew }),
    scenario(`defender-${id}`, `${label} · defender`, route, LAYOUT, { perspective: 'defender', crew }),
  ];
}

export function scenarioById(id: string): ReplayScenario | undefined {
  return SCENARIOS.find((s) => s.id === id);
}
