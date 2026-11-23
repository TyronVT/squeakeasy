// Pack C: the scout run's schedule as pure data (no Pixi, no GSAP), so its timing rules are testable.
//
// Honest suspense (SPEC §9.4): the answer is the asker's own, so the run plays straight through.
// The approach and the sniff are the same for every fork whatever its mark, and a blocked fork's
// reaction (recoil + detour hop) takes exactly as long as a clear fork's trot, so the time the
// scout reaches each fork never depends on any answer, and nothing before a fork's reveal does
// either.
import type { ScoutMark, ScoutResult } from '@/art/v2/contracts';

/** Run tuning (px in the scout's parent space, seconds). Quicker and lighter than the crew's walk (`HOP`). */
export const SCOUT_RUN = {
  /** The scout starts this far left of fork 0. */
  lead: 64,
  /** It stops this far before a fork to sniff... */
  stopShort: 14,
  /** ...and carries on to this far past it. */
  past: 14,
  /** The scurry off ends this far past the last fork. */
  exit: 90,
  /** Run speed between forks (px/s) and the scurry speed. */
  speed: 150,
  scurrySpeed: 280,
  /** Shortest leg, so forks set very close together still get a hop. */
  minLeg: 0.12,
  sniff: 0.5,
  /** After the reveal: trot through (clear) or recoil + detour hop (blocked), same length. */
  post: 0.6,
  /** Blocked: the startled hop back takes this long and goes this far; the detour hop takes the rest. */
  recoil: 0.25,
  recoilBack: 12,
  /** Hop timings: quick small hops (crew `HOP`: 0.3 s, 5 px). */
  hop: { period: 0.18, height: 3.5 },
  scurryHop: { period: 0.13, height: 2.5 },
  recoilHeight: 7,
  detourHeight: 13,
  /** The scurry fades out over its last this-many seconds. */
  fadeOut: 0.25,
} as const;

export type ScoutStep =
  | { kind: 'run'; t: number; dur: number; from: number; to: number; fork: number }
  | { kind: 'sniff'; t: number; dur: number; fork: number; x: number }
  | { kind: 'reveal'; t: number; fork: number; mark: ScoutMark }
  | { kind: 'trot'; t: number; dur: number; from: number; to: number; fork: number }
  | { kind: 'recoil'; t: number; dur: number; from: number; to: number; fork: number }
  | { kind: 'detour'; t: number; dur: number; from: number; to: number; fork: number }
  | { kind: 'scurry'; t: number; dur: number; from: number; to: number };

export interface ScoutPlan {
  startX: number;
  endX: number;
  /** In time order. */
  steps: ScoutStep[];
  /** Reveal time of each fork: the `fork0..fork2` labels and the `onFork` calls. */
  forkAt: [number, number, number];
  duration: number;
}

function leg(from: number, to: number, speed: number): number {
  return Math.max(SCOUT_RUN.minLeg, Math.abs(to - from) / speed);
}

/** The scout's schedule along a lane with forks at `forkXs` (ascending, ~30 px apart or more; the scout runs toward +x). */
export function planScoutRun(forkXs: readonly [number, number, number], result: ScoutResult): ScoutPlan {
  const R = SCOUT_RUN;
  const steps: ScoutStep[] = [];
  const forkAt: [number, number, number] = [0, 0, 0];
  const startX = forkXs[0] - R.lead;
  let x = startX;
  let t = 0;
  for (let i = 0; i < 3; i++) {
    const fx = forkXs[i]!;
    // Never run backward to a fork set closer than stopShort + past to the last one.
    const stop = Math.max(x, fx - R.stopShort);
    const runDur = leg(x, stop, R.speed);
    steps.push({ kind: 'run', t, dur: runDur, from: x, to: stop, fork: i });
    t += runDur;
    steps.push({ kind: 'sniff', t, dur: R.sniff, fork: i, x: stop });
    t += R.sniff;
    const mark = result[i]!;
    forkAt[i] = t;
    steps.push({ kind: 'reveal', t, fork: i, mark });
    const past = fx + R.past;
    if (mark === 'blocked') {
      const back = stop - R.recoilBack;
      steps.push({ kind: 'recoil', t, dur: R.recoil, from: stop, to: back, fork: i });
      steps.push({ kind: 'detour', t: t + R.recoil, dur: R.post - R.recoil, from: back, to: past, fork: i });
    } else {
      steps.push({ kind: 'trot', t, dur: R.post, from: stop, to: past, fork: i });
    }
    t += R.post;
    x = past;
  }
  const endX = forkXs[2] + R.exit;
  const scurryDur = leg(x, endX, R.scurrySpeed);
  steps.push({ kind: 'scurry', t, dur: scurryDur, from: x, to: endX });
  t += scurryDur;
  return { startX, endX, steps, forkAt, duration: t };
}
