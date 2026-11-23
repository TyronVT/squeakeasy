// Rules tried by the simulation. Round 0 is PIVOT §2 as written; rounds 1–2 are the two constant-tuning
// rounds PIVOT §5 allows. Rounds 3–4 are rule changes the owner asked for after P1's first gate
// (hits cost gold, the vault question costs both whiskers). The verdict is decided on the last round.
import { PIECE_COST, type RulesConfig } from '../src/v2';

export interface Round {
  name: string;
  why: string;
  cfg: RulesConfig;
  /** Whiskers the vault question costs (each other question costs 1; a raider has 2 per seal). */
  vaultCost: number;
}

const pivot: RulesConfig = { crewHp: 100, pieceDamage: 40, guardDamage: 30, weakMultiplier: 2, cost: { ...PIECE_COST }, baseBudget: 10, hitDropsSlice: false };

export const ROUNDS: Round[] = [
  { name: 'round 0', why: 'PIVOT §2 starting values', cfg: pivot, vaultCost: 1 },
  {
    name: 'round 1',
    why: 'deadlier hazards (40 → 50, guards 30 → 35): round 0 crews survived F6 81% of the time blind, so information had little to win',
    cfg: { ...pivot, pieceDamage: 50, guardDamage: 35 },
    vaultCost: 1,
  },
  {
    name: 'round 2',
    why: 'round 1 plus rig budget 10 → 12: more pieces per burrow, so knowing where they are is worth more',
    cfg: { ...pivot, pieceDamage: 50, guardDamage: 35, baseBudget: 12 },
    vaultCost: 1,
  },
  {
    name: 'round 3',
    why: 'rule change: a hit costs that fork\u2019s pantry slice, so knowing where hazards are is worth gold, not just HP',
    cfg: { ...pivot, pieceDamage: 50, guardDamage: 35, baseBudget: 12, hitDropsSlice: true },
    vaultCost: 1,
  },
  {
    name: 'round 4',
    why: 'round 3 plus: the vault question costs both whiskers, so a raider picks the vault or two fork questions',
    cfg: { ...pivot, pieceDamage: 50, guardDamage: 35, baseBudget: 12, hitDropsSlice: true },
    vaultCost: 2,
  },
];
