'use client';
// Replay compiler (SPEC §9.2): one paused master timeline with labels col0..col5, gate, outro.
// `plan.ts` decides what happens and when; this file only maps beats onto the stage and squad.
import gsap from 'gsap';
import type { Lane } from '@squeakeasy/rules/v2';
import type { SfxName } from '@/audio/names';
import { COIN_PITCH_STEP, JUICE } from '@/scene/juice';
import { BURST_SOUND, leadIndexAt } from './looks';
import { lowHp, planReplay } from './plan';
import { ReplayController, type ControllerOptions, type SoundCue } from './ReplayController';
import type { ReplayStage, StagePoint } from './stage';
import type { ReplayInput, ReplayPlan } from './types';

export interface CompileOptions {
  /** Reduced-motion variant (SPEC §9.6); same timings, calmer motion. */
  reducedMotion?: boolean;
  /** Sound sink (the page passes `sfx.play`). Without it the replay is silent. */
  audio?: ControllerOptions['audio'];
}

/** Offsets inside beats, seconds at 1x. */
const AT = {
  sweat: 0.35,
  hurt: 0.12,
  lootAfterHit: 0.5,
  fall: 0.9,
  sack: 0.25,
  /** Hop period for step sounds (Mouse HOP period). */
  stepEvery: 0.3,
  /** Celebrate / sad droop after the door swings. */
  afterSwing: 0.25,
  /** Counter: the piece reacts as the lead winds up; the burst lands on the gear's impact (USE_T.impact). */
  counterPiece: 0.12,
  counterImpact: 0.2,
  lootAfterCounter: 0.35,
  /** Guard fight: the alert squeak, just after the guard spots the crew. */
  guardSqueak: 0.05,
} as const;

/** Weak hit (PIVOT §2.1, double damage): a bigger shake than a plain hit. */
export const WEAK_TRAUMA = Math.min(1, JUICE.hit.trauma * 1.6);

/** Sack scale range (matches Mouse.setSackFill: 0.6 + 0.6 * fill). */
const SACK_MIN_FILL = 0.2;

export function compileReplay(input: ReplayInput, stage: ReplayStage, opts: CompileOptions = {}): ReplayController {
  const plan = planReplay(input);
  return compilePlan(plan, stage, opts);
}

export function compilePlan(plan: ReplayPlan, stage: ReplayStage, opts: CompileOptions = {}): ReplayController {
  const { input } = plan;
  const { route } = input;
  const squad = stage.squad;
  squad.reducedMotion = !!opts.reducedMotion;

  const tl = gsap.timeline({ paused: true });
  let controller: ReplayController | null = null;
  const raider = input.perspective !== 'defender' || input.layout === undefined;

  /** Sound at `at` (dropped by the controller while seeking or paused). */
  const cue = (at: number, name: SfxName, c: SoundCue = {}) => {
    tl.call(() => controller?.cue(name, c), undefined, Math.max(0, at));
  };
  /** Hit-stop at `at` (SPEC §9.5): the controller holds the timeline in real time. */
  const hitStop = (at: number, seconds: number) => {
    if (seconds > 0) tl.call(() => controller?.hitStop(seconds), undefined, at);
  };
  let stepN = 0;
  /** Coin ting pitch rises 6% per consecutive safe fork; a hit resets it (SPEC §9.5). */
  let coinStreak = 0;

  for (const [name, time] of Object.entries(plan.labels)) tl.addLabel(name, time);

  // Start: crew at the hole, facing into the burrow.
  const start = stage.start();
  squad.place(start.x, start.y, 1);

  const hauler = squad.members.find((m) => m.role === 'hauler');
  const sack = hauler?.sack ?? null;
  const sackScale = (fill: number) => 0.6 + 0.6 * fill;
  if (sack) tl.set(sack.scale, { x: sackScale(SACK_MIN_FILL), y: sackScale(SACK_MIN_FILL) }, 0);
  let looted = 0;

  const walk = (points: StagePoint[], at: number, dur: number) => {
    const from = squad.planned;
    let len = 0;
    let prev: StagePoint = from;
    for (const p of points) {
      len += Math.hypot(p.x - prev.x, p.y - prev.y);
      prev = p;
    }
    if (len < 0.5) return;
    tl.add(squad.walkPath(points, len / dur), at);
    for (let t = AT.stepEvery / 2; t < dur; t += AT.stepEvery) {
      cue(at + t, 'step', { volume: 0.5, rate: 0.94 + ((stepN++ * 7) % 5) * 0.03 });
    }
  };

  const growSack = (at: number) => {
    if (!sack || plan.totalLoot <= 0) return;
    const fill = SACK_MIN_FILL + (1 - SACK_MIN_FILL) * Math.min(1, looted / plan.totalLoot);
    tl.to(sack.scale, { x: sackScale(fill), y: sackScale(fill), duration: 0.3, ease: 'back.out(3)' }, at);
  };

  const revealAt = new Map(plan.reveals.map((r) => [r.col, r] as const));

  plan.beats.forEach((beat, i) => {
    const at = beat.start;
    tl.call(() => controller?.emitBeat(i), undefined, at);
    const col = beat.col;
    const lane = beat.lane;

    switch (beat.kind) {
      case 'enter':
      case 'gateEnter': {
        // Walk to the junction in front of this column, still on the lane we came from.
        const fromLane = (col === 0 ? route[0] : route[col - 1]) as Lane;
        walk([stage.junction(col, fromLane)], at, beat.duration);
        break;
      }

      case 'forkPause': {
        // The lead rotates (PIVOT §2.4): crew mouse j % 3 sizes up fork j.
        const lead = squad.members[leadIndexAt(col)] ?? squad.leader;
        tl.add(lead.lookAround(), at);
        cue(at + 0.15, 'hmm', { volume: 0.7 });
        if (lowHp(beat.hpBefore)) tl.add(lead.sweat(), at + AT.sweat);
        break;
      }

      case 'commit':
        tl.add(stage.commitCell(col, lane), at);
        tl.add(squad.anticipate(), at + beat.duration - 0.4);
        break;

      case 'gatePush':
        tl.add(stage.cameraPush(opts.reducedMotion ? 0 : 0.12), at);
        tl.add(stage.commitCell(col, lane), at);
        break;

      case 'step':
      case 'gateStep': {
        walk([stage.junction(col, lane), stage.floor(col, lane)], at, beat.duration);
        tl.add(stage.footprints(col, lane), at);
        const landing = at + beat.duration;
        let revealed = false;
        if (beat.kind === 'gateStep') {
          // Same closed door in every gate chamber: reveals nothing about the vault.
          tl.add(stage.revealCell(col, lane, 'door', 'spike'), landing - 0.05);
          revealed = true;
        } else {
          const r = revealAt.get(col);
          const look = plan.beats.find((b) => b.kind === 'resolve' && b.col === col)?.look;
          if (r && r.lane === lane && r.kind !== 'vault' && r.kind !== 'empty') {
            // A clear fork opens on a safe check; anything else on the cell's piece (whatever setup() built).
            const shown = look && look.style !== 'clear' ? 'trap' : 'safe';
            tl.add(stage.revealCell(col, lane, shown, input.trapTypes?.[col] ?? 'spike'), landing - 0.05);
            revealed = true;
          }
        }
        // The same two sounds for every reveal, whatever is behind the fog (SPEC §9.4).
        if (revealed && raider) {
          cue(landing - 0.05, 'padlockPop', { volume: 0.8 });
          cue(landing, 'fogWhoosh', { volume: 0.45 });
        }
        break;
      }

      case 'resolve': {
        const look = beat.look;
        const style = look?.style ?? (beat.event === 'hit' || beat.event === 'weak' ? 'hit' : 'clear');
        const hit = style === 'hit' || style === 'weak' || style === 'guard';
        const lead = look?.leadIndex ?? leadIndexAt(col);
        const facing = squad.planned.facing;
        const weak = !!look?.weak;
        let lootAfter = 0;

        if (style === 'counter') {
          // The lead's gear meets the piece: no damage, an element burst and its sound.
          tl.add(stage.crewUse(lead), at);
          tl.add(stage.counterPiece(col, lane), at + AT.counterPiece);
          if (look?.burst) {
            tl.add(stage.elementBurst(col, lane, look.burst), at + AT.counterImpact);
            cue(at + AT.counterImpact, BURST_SOUND[look.burst], { volume: 0.85 });
          }
          lootAfter = AT.lootAfterCounter;
        } else if (hit) {
          let impact = at + AT.hurt;
          if (style === 'guard') {
            // Guard fight: alert ("!" + squeak), then the strike lands on the lead.
            tl.add(stage.guardFight(col, lane, facing === 1 ? -1 : 1), at);
            impact = at + stage.guardImpactAt();
            cue(at + AT.guardSqueak, 'guardSqueak', { volume: 0.85 });
            cue(impact - 0.04, 'bonk', { volume: 0.7 });
          } else {
            const trapType = input.trapTypes?.[col] ?? 'spike';
            tl.add(stage.triggerTrap(col, lane), at);
            cue(at, 'trapClick', { volume: 0.8 });
            cue(impact - 0.04, style === 'hit' && trapType === 'boulder' ? 'bonk' : 'snap');
          }
          tl.add(stage.crewHurt(lead, facing, weak), impact);
          tl.add(stage.shake(weak ? WEAK_TRAUMA : JUICE.hit.trauma, facing), impact);
          if (weak && look?.burst) {
            tl.add(stage.elementBurst(col, lane, look.burst), impact);
            cue(impact, BURST_SOUND[look.burst], { volume: 0.85 });
          }
          cue(impact, 'eep', { volume: 0.8 });
          // Hold on the impact frame, just before the hurt flash.
          hitStop(impact - 0.01, JUICE.hit.freeze);
          coinStreak = 0;
          lootAfter = AT.lootAfterHit;
        }
        if (beat.loot > 0) {
          looted += beat.loot;
          const lootAt = at + lootAfter;
          tl.add(stage.safeLoot(col, lane, beat.loot), lootAt);
          cue(lootAt, 'coin', { rate: COIN_PITCH_STEP ** Math.min(coinStreak, 8), volume: 0.8 });
          coinStreak++;
          growSack(lootAt + AT.sack);
        }
        break;
      }

      case 'down': {
        squad.members.forEach((m, k) => tl.add(m.dizzy(), at + k * 0.05));
        cue(at, 'eep', { rate: 0.85, volume: 0.7 });
        const fall = at + AT.fall;
        tl.add(squad.fallInPit(), fall);
        tl.add(stage.shake(JUICE.down.trauma, 0), fall);
        hitStop(fall, JUICE.down.freeze);
        cue(fall + 0.45, 'poof');
        break;
      }

      case 'drumRoll':
        tl.add(stage.vaultRattle(lane), at);
        cue(at, 'drumRoll', { volume: 0.8 });
        [0.5, 0.75, 1].forEach((volume, i) => cue(at + 0.1 + i * 0.36, 'lockRattle', { volume }));
        break;

      case 'vaultOpen': {
        looted += beat.loot;
        tl.add(stage.vaultOpen(lane, beat.loot), at);
        const swing = at + stage.doorSwingAt();
        tl.add(stage.shake(JUICE.vault.trauma, 0), swing);
        hitStop(swing, JUICE.vault.freeze);
        cue(swing, 'fanfare');
        [0, 1, 2, 3, 4].forEach((i) => cue(swing + 0.15 + i * 0.09, 'coin', { rate: COIN_PITCH_STEP ** i, volume: 0.6 }));
        tl.add(squad.celebrate(), swing + AT.afterSwing);
        growSack(swing + AT.afterSwing);
        break;
      }

      case 'emptyChamber': {
        tl.add(stage.emptyChamber(lane), at);
        const swing = at + stage.doorSwingAt();
        cue(swing + 0.1, 'poof', { volume: 0.45, rate: 0.8 });
        tl.add(squad.sadDroop(), swing + AT.afterSwing);
        cue(swing + AT.afterSwing, 'sadSting');
        break;
      }

      case 'outro':
        if (plan.gateReached) tl.add(stage.cameraReset(), at);
        break;
    }
  });

  // Pin the end so the timeline lasts the whole outro even if nothing animates in it.
  tl.set({}, {}, plan.duration);

  controller = new ReplayController(tl, plan, { audio: opts.audio, onFreeze: (on) => stage.setFrozen(on) });
  return controller;
}

