// Constants tried by the simulation. Round 0 is PIVOT §2 as written; rounds 1–2 are the two tuning
// rounds PIVOT §5 allows. The verdict is decided on the last round.
import { PIECE_COST, type RulesConfig } from '../src/v2';

export interface Round {
  name: string;
  why: string;
  cfg: RulesConfig;
}

const pivot: RulesConfig = { crewHp: 100, pieceDamage: 40, guardDamage: 30, weakMultiplier: 2, cost: { ...PIECE_COST }, baseBudget: 10 };

export const ROUNDS: Round[] = [
  { name: 'round 0', why: 'PIVOT §2 starting values', cfg: pivot },
  {
    name: 'round 1',
    why: 'deadlier hazards (40 → 50, guards 30 → 35): round 0 crews survived F6 81% of the time blind, so information had little to win',
    cfg: { ...pivot, pieceDamage: 50, guardDamage: 35 },
  },
  {
    name: 'round 2',
    why: 'round 1 plus rig budget 10 → 12: more pieces per burrow, so knowing where they are is worth more',
    cfg: { ...pivot, pieceDamage: 50, guardDamage: 35, baseBudget: 12 },
  },
];
