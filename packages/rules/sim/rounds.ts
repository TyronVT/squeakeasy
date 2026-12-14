// Rules tried by the simulation. Round 0 is the original starting values; rounds 1–2 are the two constant-tuning
// rounds the balance gate allows. Rounds 3–4 are rule changes tried after the first gate
// (hits cost gold, the vault question costs both whiskers). Round 5 is P6's balance re-run (G5 and G6
// failed narrowly on round 4). The verdict is decided on the last round.
import { PIECE_COST, type RulesConfig } from '../src/v2';

export interface Round {
  name: string;
  why: string;
  cfg: RulesConfig;
  /** Whiskers the vault question costs (each other question costs 1; a raider has 2 per seal). */
  vaultCost: number;
}

const pivot: RulesConfig = { crewHp: 100, pieceDamage: 40, guardDamage: 30, weakMultiplier: 2, cost: { ...PIECE_COST }, baseBudget: 10, hitDropsSlice: false, vaultLootDiv: 2 };

export const ROUNDS: Round[] = [
  { name: 'round 0', why: 'original starting values', cfg: pivot, vaultCost: 1 },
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
  {
    name: 'round 5',
    why: 'round 4 plus: a vaulted raid takes a quarter of the vault, not half: G5 and G6 were mostly the vault\u2019s weight (budget, costs and damage barely moved them)',
    cfg: { ...pivot, pieceDamage: 50, guardDamage: 35, baseBudget: 12, hitDropsSlice: true, vaultLootDiv: 4 },
    vaultCost: 2,
  },
];
