// Pure beat planner (SPEC §9.2): RaidOutcome → ordered beats with 1x times.
// No Pixi, no GSAP: everything here is unit-testable, and `compile.ts` only maps beats to visuals.
import {
  DEFAULT_RULES,
  FORKS,
  GATE,
  gateReached,
  lootAt,
  reached,
  revealedCells,
  type ForkEvent,
  type Lane,
} from '@squeakeasy/rules/v2';
import { forkLooks, hurts, type ForkLook } from './looks';
import type { Beat, BeatKind, PlannedReveal, ReplayInput, ReplayPlan } from './types';

/** Beat lengths at 1x, seconds (SPEC §9.2 table; gate beats split from its "~3 s"). */
export const BEAT = {
  enter: 1.2,
  forkPause: 0.8,
  /**
   * Extra pause when the next hit could finish the crew (real state, so allowed by §9.4). SPEC §9.2
   * says 0.4 s; v2's 50-damage hits put up to 5 forks in that range, so 0.3 s keeps a full run in 25–31 s.
   */
  lowHpPause: 0.3,
  commit: 0.5,
  step: 0.6,
  resolveSafe: 0.6,
  resolveHit: 0.9,
  /** dizzy (0.9) then everyone falls in the pit (~1.0). */
  down: 1.9,
  gateEnter: 1.2,
  gatePush: 0.4,
  drumRoll: 1.2,
  gateStep: 0.6,
  vaultOpen: 1.6,
  emptyChamber: 1.4,
  outro: 1.5,
} as const;

/** SPEC §13 M3: a full run at 1x lasts 25–31 s. */
export const FULL_RUN_RANGE = [25, 31] as const;

export function planReplay(input: ReplayInput): ReplayPlan {
  const { route, outcome: o } = input;
  if (route.length !== GATE + 1) throw new RangeError(`route must have ${GATE + 1} lanes`);
  if (o.hpAfter.length !== FORKS) throw new RangeError(`outcome.hpAfter must have ${FORKS} entries`);

  const beats: Beat[] = [];
  const labels: Record<string, number> = {};
  let t = 0;
  let downAt: number | null = null;
  let totalLoot = 0;
  const landedAt = new Map<number, number>();
  // What each reached fork plays (from the outcome's events, HP and the crew's lead order).
  const looks = forkLooks(input);

  const push = (
    kind: BeatKind,
    col: number,
    duration: number,
    hpBefore: number,
    hpAfter: number,
    loot = 0,
    event: ForkEvent | null = null,
    look?: ForkLook,
  ) => {
    const lane = (col >= 0 ? route[col] : 0) as Lane;
    const beat: Beat = { kind, col, lane, start: round(t), duration: round(duration), hpBefore, hpAfter, loot, event };
    if (look) beat.look = look;
    beats.push(beat);
    t += duration;
  };

  for (let j = 0; j < FORKS; j++) {
    if (!reached(o, j) || !looks[j]) break;
    const before = j === 0 ? o.hpStart : o.hpAfter[j - 1]!;
    const after = o.hpAfter[j]!;
    const look = looks[j]!;
    const event = look.event;
    // Hits, weak hits and guard fights take the longer resolve; clear and countered forks the short one.
    const hit = hurts(look.style);
    // From the rules: a hit drops the fork's slice (round 4), a clean or countered fork pays it.
    const loot = lootAt(o, j);

    labels[`col${j}`] = round(t);
    push('enter', j, BEAT.enter, before, before);
    push('forkPause', j, BEAT.forkPause + (lowHp(before) ? BEAT.lowHpPause : 0), before, before);
    push('commit', j, BEAT.commit, before, before);
    push('step', j, BEAT.step, before, before);
    landedAt.set(j, round(t));
    push('resolve', j, hit ? BEAT.resolveHit : BEAT.resolveSafe, before, after, loot, event, look);
    totalLoot += loot;

    if (after === 0) {
      push('down', j, BEAT.down, 0, 0);
      downAt = j;
      break;
    }
  }

  const atGate = downAt === null && gateReached(o);
  if (atGate) {
    const hp = o.hpAfter[FORKS - 1]!;
    labels.gate = round(t);
    push('gateEnter', GATE, BEAT.gateEnter, hp, hp);
    push('gatePush', GATE, BEAT.gatePush, hp, hp);
    push('gateStep', GATE, BEAT.gateStep, hp, hp);
    push('drumRoll', GATE, BEAT.drumRoll, hp, hp);
    // The true gate outcome shows when the door opens, not when the crew lands.
    landedAt.set(GATE, round(t));
    if (o.vaulted) {
      push('vaultOpen', GATE, BEAT.vaultOpen, hp, hp, o.vaultLoot);
      totalLoot += o.vaultLoot;
    } else {
      push('emptyChamber', GATE, BEAT.emptyChamber, hp, hp);
    }
  }

  labels.outro = round(t);
  const hpEnd = downAt !== null ? 0 : (o.hpAfter[FORKS - 1] ?? 0);
  push('outro', -1, BEAT.outro, hpEnd, hpEnd);

  // Reveals come only from the rules' derive helpers: walked cells in reached columns.
  const reveals: PlannedReveal[] = revealedCells(o, route).map((c) => ({
    col: c.col,
    lane: c.lane,
    kind: c.kind,
    at: landedAt.get(c.col) ?? 0,
  }));

  return { input, beats, reveals, labels, duration: round(t), downAt, gateReached: atGate, totalLoot };
}

/** One normal piece hit would finish the crew (real HP, so the pause gives nothing away). */
export function lowHp(hp: number): boolean {
  return hp <= DEFAULT_RULES.pieceDamage;
}

/** Kill float drift from summing 0.1-ish durations. */
function round(v: number): number {
  return Math.round(v * 1000) / 1000;
}
