import { describe, expect, it, vi } from 'vitest';
import gsap from 'gsap';
import {
  BEATS,
  ELEMENTS,
  eventAt,
  leadAt,
  manifestOf,
  PIECE_KINDS,
  reached,
  resolveRaid,
  type Crew,
  type Lane,
  type Layout,
  type RaidOutcome,
} from '@squeakeasy/rules/v2';
import { stageBuild } from '@/scene/replayStage';
import { BURST_SOUND } from './looks';
import type { Squad } from '@/art/Squad';
import { FLASH_MIN_GAP } from '@/scene/juice';
import { compileReplay } from './compile';
import { planReplay } from './plan';
import { SCENARIOS, scenarioById } from './scenarios';
import type { ReplayStage } from './stage';
import type { ReplayInput } from './types';

/** A random v2 raid (any pieces, guards, crew). */
function randomRaid(rand: () => number): { route: Lane[]; crew: Crew; layout: Layout; outcome: RaidOutcome } {
  const lane = () => Math.floor(rand() * 4) as Lane;
  const route = Array.from({ length: 7 }, lane);
  const layout: Layout = {
    forks: Array.from({ length: 6 }, () => ({ kind: PIECE_KINDS[Math.floor(rand() * PIECE_KINDS.length)]!, lane: lane() })),
    vault: lane(),
  };
  const crew = [0, 1, 2].map(() => ELEMENTS[Math.floor(rand() * 4)]!) as unknown as Crew;
  return { route, crew, layout, outcome: resolveRaid(route, crew, layout, 1600, 900) };
}

/** A hit or weak hit at fork j. */
const trapped = (o: RaidOutcome, j: number) => {
  const e = eventAt(o, j);
  return e === 'hit' || e === 'weak';
};

interface Call {
  method: string;
  col: number;
  lane: number;
  kind?: string;
}

/** A child timeline tagged with the call that produced it, so we can read where it was placed. */
const tagged = (call: Call) => gsap.timeline({ data: call });
const blank = () => gsap.timeline();

function fakeMouse(role: string) {
  return {
    role,
    sack: role === 'hauler' ? { scale: { x: 1, y: 1 } } : null,
    dizzy: blank,
    sweat: blank,
    lookAround: blank,
  };
}

interface CrewCall {
  method: 'crewUse' | 'crewHurt';
  index: number;
  dir?: number;
  weak?: boolean;
}

function fakeStage(): ReplayStage & { calls: Call[]; crew: CrewCall[] } {
  const calls: Call[] = [];
  const crew: CrewCall[] = [];
  let planned = { x: 0, y: 0, facing: 1 as 1 | -1 };
  const members = ['tank', 'scout', 'tank', 'hauler'].map(fakeMouse);
  const squad = {
    reducedMotion: false,
    members,
    leader: members[0],
    get planned() {
      return planned;
    },
    place(x: number, y: number, facing: 1 | -1 = 1) {
      planned = { x, y, facing };
      return squad;
    },
    walkPath(points: { x: number; y: number }[]) {
      const last = points.at(-1)!;
      planned = { x: last.x, y: last.y, facing: last.x >= planned.x ? 1 : -1 };
      return blank();
    },
    lookAround: blank,
    anticipate: blank,
    // Tagged (not recorded as a stage call): the hurt flash, for the WCAG 2.3.1 check.
    hurtFront: () => gsap.timeline({ data: { method: 'flash', col: -1, lane: -1 } }),
    celebrate: blank,
    sadDroop: blank,
    fallInPit: blank,
  } as unknown as Squad;

  const rec = (method: string) => (col: number, lane: Lane, kind?: unknown) => {
    const call: Call = { method, col, lane, kind: typeof kind === 'string' ? kind : undefined };
    calls.push(call);
    return tagged(call);
  };

  return {
    calls,
    crew,
    squad,
    setup: () => {},
    start: () => ({ x: -50, y: 0 }),
    junction: (col: number, lane: Lane) => ({ x: col * 100 + 10, y: lane * 50 }),
    floor: (col: number, lane: Lane) => ({ x: col * 100 + 60, y: lane * 50 }),
    commitCell: rec('commitCell'),
    revealCell: rec('revealCell'),
    triggerTrap: rec('triggerTrap'),
    safeLoot: rec('safeLoot'),
    crewUse: (index) => {
      crew.push({ method: 'crewUse', index });
      return blank();
    },
    // Tagged: the hurt flash, for the WCAG 2.3.1 check.
    crewHurt: (index, dir, weak) => {
      crew.push({ method: 'crewHurt', index, dir, weak });
      return gsap.timeline({ data: { method: 'flash', col: -1, lane: -1 } });
    },
    counterPiece: rec('counterPiece'),
    guardFight: (col, lane, dir) => rec('guardFight')(col, lane, String(dir)),
    guardImpactAt: () => 0.61,
    elementBurst: (col, lane, element) => rec('elementBurst')(col, lane, element),
    vaultRattle: (lane: Lane) => rec('vaultRattle')(6, lane),
    vaultOpen: (lane: Lane) => rec('vaultOpen')(6, lane),
    emptyChamber: (lane: Lane) => rec('emptyChamber')(6, lane),
    cameraPush: () => blank(),
    cameraReset: () => blank(),
    shake: () => blank(),
    footprints: () => blank(),
    setFrozen: () => {},
    doorSwingAt: () => 1,
    destroy: () => {},
  };
}

/** Every tagged child timeline with its absolute start time. */
function placed(tl: gsap.core.Timeline): (Call & { at: number })[] {
  return tl
    .getChildren(false, false, true)
    .filter((c) => (c as gsap.core.Timeline).data)
    .map((c) => ({ ...((c as gsap.core.Timeline).data as Call), at: c.startTime() }));
}

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('compileReplay', () => {
  it('builds a paused master timeline with every label at its planned time', () => {
    for (const s of SCENARIOS) {
      const ctl = compileReplay(s.input, fakeStage());
      const plan = planReplay(s.input);
      expect(ctl.timeline.paused()).toBe(true);
      for (const [name, time] of Object.entries(plan.labels)) expect(ctl.timeline.labels[name]).toBeCloseTo(time, 6);
      expect(ctl.timeline.duration()).toBeCloseTo(plan.duration, 6);
      ctl.destroy();
    }
  });

  it('places reveals on landing and the gate outcome after the drum roll', () => {
    const stage = fakeStage();
    const ctl = compileReplay(scenarioById('full-run')!.input, stage);
    const plan = ctl.plan;
    const calls = placed(ctl.timeline);
    const reveals = calls.filter((c) => c.method === 'revealCell');
    expect(reveals.map((r) => r.col)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(reveals.at(-1)!.kind).toBe('door');
    for (const r of reveals.slice(0, 6)) {
      const resolve = plan.beats.find((b) => b.kind === 'resolve' && b.col === r.col)!;
      expect(r.at).toBeCloseTo(resolve.start - 0.05, 6);
    }
    const open = calls.find((c) => c.method === 'vaultOpen')!;
    const rattle = calls.find((c) => c.method === 'vaultRattle')!;
    expect(rattle.at).toBeLessThan(open.at);
    expect(open.at).toBeCloseTo(plan.labels.outro! - 1.6, 6);
    ctl.destroy();
  });

  it('squad down: no gate calls, nothing after the fatal fork', () => {
    const ctl = compileReplay(scenarioById('down-f2')!.input, fakeStage());
    const calls = placed(ctl.timeline);
    expect(calls.some((c) => c.col === 6)).toBe(false);
    expect(Math.max(...calls.map((c) => c.col))).toBe(1);
    expect(calls.filter((c) => c.method === 'triggerTrap').map((c) => c.col)).toEqual([0, 1]);
    ctl.destroy();
  });

  it('NO-REVEAL RULE: never touches a cell off the route or past where the crew fell (SPEC §9.4)', () => {
    const rand = rng(2026);
    for (let i = 0; i < 1500; i++) {
      const { route, crew, layout, outcome } = randomRaid(rand);
      const perspective = rand() < 0.5 ? 'raider' : 'defender';
      const input: ReplayInput = {
        perspective,
        route,
        crew,
        outcome,
        layout: perspective === 'defender' ? layout : undefined,
        attackerName: 'a',
        defenderName: 'd',
        trapTypes: ['spike', 'trapdoor', 'boulder', 'spike', 'trapdoor', 'boulder'],
      };
      const stage = fakeStage();
      const ctl = compileReplay(input, stage);
      for (const c of stage.calls) {
        expect(c.lane, `${c.method} col ${c.col}`).toBe(route[c.col]);
        expect(reached(outcome, c.col), `${c.method} col ${c.col}`).toBe(true);
        const ev = c.col < 6 ? eventAt(outcome, c.col) : null;
        if (c.method === 'triggerTrap' || c.method === 'guardFight') expect(trapped(outcome, c.col)).toBe(true);
        if (c.method === 'counterPiece') expect(ev).toBe('countered');
        if (c.method === 'elementBurst') expect(ev === 'countered' || ev === 'weak').toBe(true);
        if (c.method === 'revealCell' && c.col < 6) expect(c.kind).toBe(ev === 'clear' ? 'safe' : 'trap');
        if (c.method === 'vaultOpen') expect(outcome.vaulted).toBe(true);
        if (c.method === 'emptyChamber') expect(outcome.vaulted).toBe(false);
      }
      ctl.destroy();
    }
  });

  it('emits beat events in order while playing', () => {
    const s = scenarioById('vault-found')!;
    const ctl = compileReplay(s.input, fakeStage());
    const seen: number[] = [];
    let completed = false;
    ctl.on('beat', (_b, i) => seen.push(i));
    ctl.on('complete', () => (completed = true));
    for (let t = 0; t <= ctl.duration + 0.1; t += 0.05) ctl.timeline.time(Math.min(t, ctl.duration), false);
    expect(seen).toEqual(ctl.plan.beats.map((_, i) => i));
    expect(completed).toBe(true);
    ctl.destroy();
  });
});

describe('ReplayController', () => {
  it('skip goes to the gate, then the outro, then the end', () => {
    const ctl = compileReplay(scenarioById('full-run')!.input, fakeStage());
    const { labels } = ctl.plan;
    ctl.skip();
    expect(ctl.time).toBeCloseTo(labels.gate!, 6);
    ctl.pause();
    ctl.skip();
    expect(ctl.time).toBeCloseTo(labels.outro!, 6);
    ctl.pause();
    ctl.skip();
    expect(ctl.done).toBe(true);
    ctl.destroy();
  });

  it('skip without a gate goes straight to the outro', () => {
    const ctl = compileReplay(scenarioById('down-f2')!.input, fakeStage());
    ctl.skip();
    expect(ctl.time).toBeCloseTo(ctl.plan.labels.outro!, 6);
    ctl.destroy();
  });

  it('speed maps to timeScale; restart rewinds; play after the end restarts', () => {
    const ctl = compileReplay(scenarioById('empty-chamber')!.input, fakeStage());
    let changes = 0;
    ctl.on('change', () => changes++);
    ctl.setSpeed(2);
    expect(ctl.timeline.timeScale()).toBe(2);
    expect(ctl.speed).toBe(2);
    ctl.timeline.progress(1);
    expect(ctl.done).toBe(true);
    ctl.play();
    expect(ctl.time).toBe(0);
    expect(ctl.playing).toBe(true);
    ctl.pause();
    expect(ctl.playing).toBe(false);
    ctl.restart();
    expect(ctl.time).toBe(0);
    expect(changes).toBeGreaterThanOrEqual(4);
    ctl.destroy();
  });
});

describe('juice and sound cues (M4)', () => {
  /** Drive the timeline by hand: unpaused, but the global ticker asleep. */
  function drive(ctl: ReturnType<typeof compileReplay>, until: number, step = 1 / 60) {
    for (let t = ctl.timeline.time() + step; t <= until; t += step) {
      if (ctl.holding) break;
      ctl.timeline.time(t, false);
    }
  }

  it('reveal sounds are the same for traps and safe cells (SPEC §9.4: sound leaks nothing)', () => {
    gsap.ticker.sleep();
    try {
      const input = scenarioById('full-run')!.input;
      const heard: { name: string; at: number }[] = [];
      let ctl: ReturnType<typeof compileReplay> | null = null;
      ctl = compileReplay(input, fakeStage(), { audio: (name) => heard.push({ name, at: ctl!.timeline.time() }) });
      ctl.timeline.paused(false);
      // Skip hit-stops so the drive runs straight through.
      ctl.hitStop = () => {};
      drive(ctl, ctl.duration + 0.1);
      const plan = ctl.plan;
      for (const r of plan.reveals) {
        const land = plan.beats.find((b) => (b.kind === 'resolve' || b.kind === 'drumRoll') && b.col === r.col)!.start;
        const near = heard.filter((h) => h.at >= land - 0.07 && h.at <= land + 0.02).map((h) => h.name);
        expect(near.filter((n) => n === 'padlockPop' || n === 'fogWhoosh').sort(), `col ${r.col}`).toEqual(['fogWhoosh', 'padlockPop']);
        expect(near).not.toContain('trapClick');
      }
      // Nothing trap-like before the step lands.
      for (const b of plan.beats.filter((x) => x.kind === 'commit')) {
        const during = heard.filter((h) => h.at >= b.start && h.at < b.start + b.duration).map((h) => h.name);
        expect(during.every((n) => n === 'step')).toBe(true);
      }
      ctl.destroy();
    } finally {
      gsap.ticker.wake();
    }
  });

  it('hit-stop holds the timeline, freezes the stage, then resumes', () => {
    vi.useFakeTimers();
    gsap.ticker.sleep();
    try {
      const frozen: boolean[] = [];
      const stage = fakeStage();
      stage.setFrozen = (on) => void frozen.push(on);
      const input = scenarioById('down-f2')!.input;
      const ctl = compileReplay(input, stage);
      ctl.timeline.paused(false);
      const hit = ctl.plan.beats.find((b) => b.kind === 'resolve' && b.hpAfter < b.hpBefore)!;
      drive(ctl, hit.start + 0.5);
      expect(ctl.holding).toBe(true);
      expect(ctl.playing).toBe(true);
      expect(ctl.timeline.paused()).toBe(true);
      expect(frozen).toEqual([true]);
      vi.advanceTimersByTime(81);
      expect(ctl.holding).toBe(false);
      expect(ctl.timeline.paused()).toBe(false);
      expect(frozen).toEqual([true, false]);
      ctl.destroy();
    } finally {
      gsap.ticker.wake();
      vi.useRealTimers();
    }
  });

  it('pausing during a hit-stop stays paused; seeks and restarts play no sounds', () => {
    vi.useFakeTimers();
    gsap.ticker.sleep();
    try {
      const heard: string[] = [];
      const ctl = compileReplay(scenarioById('down-f2')!.input, fakeStage(), { audio: (n) => heard.push(n) });
      ctl.timeline.paused(false);
      const hit = ctl.plan.beats.find((b) => b.kind === 'resolve' && b.hpAfter < b.hpBefore)!;
      drive(ctl, hit.start + 0.5);
      expect(ctl.holding).toBe(true);
      ctl.pause();
      vi.advanceTimersByTime(500);
      expect(ctl.playing).toBe(false);
      expect(ctl.timeline.paused()).toBe(true);

      heard.length = 0;
      ctl.skip();
      ctl.seek(ctl.plan.labels.outro!);
      ctl.restart();
      expect(heard).toEqual([]);
      ctl.destroy();
    } finally {
      gsap.ticker.wake();
      vi.useRealTimers();
    }
  });
});

describe('flashes (WCAG 2.3.1, SPEC §11)', () => {
  it('never more than 3 per second, even at 2x speed, over random raids', () => {
    const rand = rng(334);
    let checked = 0;
    for (let i = 0; i < 2000; i++) {
      const { route, crew, outcome } = randomRaid(rand);
      const input: ReplayInput = {
        perspective: 'raider',
        route,
        crew,
        outcome,
        attackerName: 'a',
        defenderName: 'd',
        trapTypes: ['spike', 'trapdoor', 'boulder', 'spike', 'trapdoor', 'boulder'],
      };
      const stage = fakeStage();
      const ctl = compileReplay(input, stage);
      const all = placed(ctl.timeline);
      // Flashes: the hurt flash on a hit, and the warm tint pulse when the vault door swings.
      const times = [
        ...all.filter((c) => c.method === 'flash').map((c) => c.at),
        ...all.filter((c) => c.method === 'vaultOpen').map((c) => c.at + stage.doorSwingAt()),
      ].sort((a, b) => a - b);
      for (let k = 1; k < times.length; k++) {
        // At 2x the real gap halves, so the timeline gap must be ≥ 2 × 334 ms.
        expect(times[k]! - times[k - 1]!).toBeGreaterThanOrEqual(2 * FLASH_MIN_GAP);
        checked++;
      }
      ctl.destroy();
    }
    expect(checked).toBeGreaterThan(500);
  });
});

describe('ReplayController after destroy', () => {
  it('ignores every control so a stale controller cannot drive destroyed sprites', () => {
    const ctl = compileReplay(scenarioById('full-run')!.input, fakeStage());
    // Stands in for a destroyed Mouse: Pixi nulls its transforms, so any write throws.
    const gone = {
      get x() {
        return 0;
      },
      set x(_v: number) {
        throw new TypeError("Cannot set properties of null (setting 'x')");
      },
    };
    ctl.timeline.set(gone, { x: 1 }, ctl.duration / 2);
    ctl.destroy();
    expect(ctl.isDestroyed).toBe(true);
    expect(() => {
      ctl.skip();
      ctl.seek(ctl.duration);
      ctl.restart();
      ctl.play();
      ctl.toggle();
      ctl.setSpeed(2);
      ctl.hitStop(0.2);
      ctl.pause();
      ctl.destroy();
    }).not.toThrow();
    expect(ctl.time).toBe(0);
  });
});

describe('v2 beats (P4): counter, weak hit, guard fight', () => {
  it('counter: the lead uses its gear, the piece is countered, an element burst and its sound', () => {
    const heard: { name: string; at: number }[] = [];
    let ctl: ReturnType<typeof compileReplay> | null = null;
    const stage = fakeStage();
    gsap.ticker.sleep();
    try {
      ctl = compileReplay(scenarioById('counter')!.input, stage, { audio: (name) => heard.push({ name, at: ctl!.timeline.time() }) });
      const calls = placed(ctl.timeline);
      const counters = calls.filter((c) => c.method === 'counterPiece');
      expect(counters.map((c) => c.col)).toEqual([1, 2, 4]);
      expect(calls.filter((c) => c.method === 'elementBurst').map((c) => [c.col, c.kind])).toEqual([
        [1, 'iron'],
        [2, 'frost'],
        [4, 'iron'],
      ]);
      // The lead rotates: forks 2, 3 and 5 are led by mice 2, 3 and 2.
      expect(stage.crew.filter((c) => c.method === 'crewUse').map((c) => c.index)).toEqual([1, 2, 1]);
      expect(stage.crew.some((c) => c.method === 'crewHurt')).toBe(false);
      expect(calls.some((c) => c.method === 'triggerTrap' || c.method === 'guardFight')).toBe(false);
      ctl.timeline.paused(false);
      ctl.hitStop = () => {};
      for (let t = 0; t <= ctl.duration; t += 1 / 60) ctl.timeline.time(t, false);
      const names = heard.map((h) => h.name);
      expect(names.filter((n) => n === 'clang').length).toBe(2);
      expect(names.filter((n) => n === 'freeze').length).toBe(1);
      ctl.destroy();
    } finally {
      gsap.ticker.wake();
    }
  });

  it('weak hit: the hazard fires, double-damage hurt on the lead, a bigger shake and a burst', () => {
    const stage = fakeStage();
    const ctl = compileReplay(scenarioById('weak-hit')!.input, stage);
    const calls = placed(ctl.timeline);
    expect(calls.filter((c) => c.method === 'triggerTrap').map((c) => c.col)).toEqual([2]);
    expect(calls.filter((c) => c.method === 'elementBurst').map((c) => [c.col, c.kind])).toEqual([[2, 'iron']]);
    expect(stage.crew).toEqual([{ method: 'crewHurt', index: 2, dir: 1, weak: true }]);
    ctl.destroy();
  });

  it('guard fight: alert and strike, the hurt lands on the strike, no trap fires', () => {
    const stage = fakeStage();
    const ctl = compileReplay(scenarioById('guard-fight')!.input, stage);
    const calls = placed(ctl.timeline);
    const fight = calls.filter((c) => c.method === 'guardFight');
    expect(fight.map((c) => c.col)).toEqual([4]);
    expect(calls.some((c) => c.method === 'triggerTrap')).toBe(false);
    const flash = calls.find((c) => c.method === 'flash')!;
    expect(flash.at).toBeCloseTo(fight[0]!.at + 0.61, 6);
    expect(stage.crew).toEqual([{ method: 'crewHurt', index: 1, dir: 1, weak: false }]);
    ctl.destroy();
  });

  it('burst sounds follow PIVOT §2.1: ember sizzles, frost freezes, iron clangs', () => {
    expect(BURST_SOUND).toEqual({ ember: 'sizzle', frost: 'freeze', iron: 'clang' });
  });
});

describe('RAIDER PRIVACY: stage and compile depend only on (route, crew, outcome)', () => {
  /** Everything the raider's replay asks the scene for, in order. */
  function trace(input: ReplayInput): string {
    const stage = fakeStage();
    const ctl = compileReplay(input, stage);
    const out = JSON.stringify({ build: stageBuild(input), calls: stage.calls, crew: stage.crew });
    ctl.destroy();
    return out;
  }

  const base = (route: Lane[], crew: Crew, outcome: RaidOutcome): ReplayInput => ({
    perspective: 'raider',
    route,
    crew,
    outcome,
    attackerName: 'a',
    defenderName: 'd',
    trapTypes: ['spike', 'trapdoor', 'boulder', 'spike', 'trapdoor', 'boulder'],
  });

  it('different layouts with the same outcome build and play the same raider replay', () => {
    const rand = rng(4242);
    let groupsCompared = 0;
    for (let trial = 0; trial < 60; trial++) {
      const lane = () => Math.floor(rand() * 4) as Lane;
      const route = Array.from({ length: 7 }, lane);
      const crew = [0, 1, 2].map(() => ELEMENTS[Math.floor(rand() * 4)]!) as unknown as Crew;
      const byOutcome = new Map<string, string>();
      for (let k = 0; k < 60; k++) {
        const layout: Layout = {
          forks: Array.from({ length: 6 }, () => ({ kind: PIECE_KINDS[Math.floor(rand() * PIECE_KINDS.length)]!, lane: lane() })),
          vault: lane(),
        };
        const outcome = resolveRaid(route, crew, layout, 1600, 900);
        const plain = trace(base(route, crew, outcome));
        // A layout (and its manifest) leaked into a raider input by mistake changes nothing.
        expect(trace({ ...base(route, crew, outcome), layout, manifest: manifestOf(layout) })).toBe(plain);
        const id = JSON.stringify(outcome);
        const seen = byOutcome.get(id);
        if (seen === undefined) byOutcome.set(id, plain);
        else {
          expect(plain).toBe(seen);
          groupsCompared++;
        }
      }
    }
    expect(groupsCompared).toBeGreaterThan(200);
  });

  it('draws only what the outcome implies, on walked cells of reached forks', () => {
    const rand = rng(99);
    const kinds = new Set<string>();
    for (let i = 0; i < 2000; i++) {
      const { route, crew, outcome } = randomRaid(rand);
      const build = stageBuild(base(route, crew, outcome));
      const all = [...build.traps, ...build.pieces, ...build.safes, ...build.bursts];
      for (const c of all) {
        expect(c.lane).toBe(route[c.col]);
        expect(reached(outcome, c.col)).toBe(true);
      }
      for (const t of build.traps) expect(['hit', 'weak']).toContain(eventAt(outcome, t.col));
      for (const p of build.pieces) {
        kinds.add(p.art);
        const ev = eventAt(outcome, p.col);
        const lead = leadAt(crew, p.col);
        if (ev === 'countered') {
          // The element the lead beats.
          expect(p.art).toBe({ ember: 'vent', frost: 'axe', iron: 'grate' }[lead as 'ember' | 'frost' | 'iron']);
          expect(BEATS[lead as 'ember' | 'frost' | 'iron']).toBe({ vent: 'frost', axe: 'iron', grate: 'ember' }[p.art as 'vent']);
        } else if (ev === 'weak') {
          // The element that beats the lead.
          const by = (Object.keys(BEATS) as ('ember' | 'frost' | 'iron')[]).find((e) => BEATS[e] === lead)!;
          expect([{ ember: 'grate', frost: 'vent', iron: 'axe' }[by], { ember: 'guardEmber', frost: 'guardFrost', iron: 'guardIron' }[by]]).toContain(p.art);
        } else {
          // A plain hit by a guard: a guard on the walked lane, never a hazard.
          expect(ev).toBe('hit');
          expect(p.art.startsWith('guard') || p.art === 'shadowGuard').toBe(true);
        }
      }
      expect(build.doors.length).toBeLessThanOrEqual(1);
    }
    // The property was exercised over every kind of look.
    for (const k of ['grate', 'axe', 'vent', 'guardEmber', 'shadowGuard']) expect(kinds.has(k), k).toBe(true);
  });
});
