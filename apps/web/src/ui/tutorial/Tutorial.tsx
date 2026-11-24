'use client';
// /tutorial, "Heist school": the first-run tutorial. The player plays one pass of the loop with
// their own hands instead of reading about it (docs/PROGRESS.md "Onboarding", PIVOT §3.3):
//   Raid  → read a sleeping rival's manifest, kit out a crew that counters it, send one scout (its
//           answer is pinned on the board), pick a route, watch the replay (ember melting frost),
//           collect loot, notice the lanes you skipped stay sealed;
//   Rig   → the rival wakes up angry: spend your rig budget on pieces, hide the vault, seal, and look
//           at it through their eyes (fog plus the manifest);
//   Bank  → tuck pantry gold behind the back door;
//   Sleep → go to bed, get raided while offline, watch your pieces stop their crew, then the report
//           with their crew and the revenge token it earned you;
//   Grow  → buy an unlock (Trap kinds brings the axe), then the loop ring recaps what you just did.
// Usual game first-run patterns: a coach character with one short line per step, a dimmed screen
// with a spotlight and a pointing paw on the one thing to do, rewards flying into the resource
// bar, chapter pips, and Skip always on screen. Everything runs in a local sandbox
// (src/tutorial/sandbox.ts): no wallet, no transactions, same in mock and chain mode.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement, type ReactNode } from 'react';
import { PRODUCTION_PER_HOUR } from '@squeakeasy/rules';
import { describeSniffAnswer, GATE, PIECES, type Crew, type Element } from '@squeakeasy/rules/v2';
import type { DefenseReport, LoopPhase, RaidResult, RaidStage, SniffRecord } from '@/client/GameClient';
import { useMusic } from '@/audio/music';
import { sfx } from '@/audio/sfx';
import type { ReplayController } from '@/replay/ReplayController';
import { completeRoute, EMPTY_PICKS, pickLane, pickedCount, type RoutePicks } from '@/scene/routePicks';
import { NO_HINTS, sniffHints } from '@/scene/sniffHints';
import { selectReducedMotion, useGame } from '@/store/useGame';
import { markOnboarded, safeNext } from '@/tutorial/onboarded';
import {
  completeDraft,
  counterRaid,
  COUNTER_ELEMENT,
  CREW_ELEMENTS,
  crewCounters,
  draftCost,
  draftManifest,
  draftProblem,
  EMPTY_DRAFT,
  fillForks,
  hoursLabel,
  nextEmpty,
  piecesPlaced,
  placeInDraft,
  raidNyx,
  RIG_POINTS,
  RIVAL,
  RIVAL_MANIFEST,
  RIVAL_PIECES,
  RIVAL_POINTS,
  SCOUT,
  scoutNyx,
  SHUTTER_MINUTES,
  START,
  START_CREW,
  suggestedLane,
  TUTORIAL_UPGRADE,
  UNLOCKED_KINDS,
  WHISKERS,
  type Draft,
} from '@/tutorial/sandbox';
import { CHAPTERS, chapterIndex, nextStep, stageViewFor, stepDef, type StepId } from '@/tutorial/script';
import { MascotMark } from '@/ui/Wordmark';
import { ReportCard } from '@/ui/burrow/ReportCard';
import { ManifestPreview } from '@/ui/burrow/editor/ManifestPreview';
import { RigKit } from '@/ui/burrow/editor/RigKit';
import { editSound, pendingCost, type EditorTool } from '@/ui/burrow/editor/logic';
import { ShuttersIcon, TrapIcon, VaultIcon, goldNum } from '@/ui/common';
import { LoopRing } from '@/ui/home/LoopMap';
import { CoinIcon, CrossIcon, MoonIcon, PadlockIcon, PlayIcon, TrophyIcon } from '@/ui/icons';
import { HudButton, InfoTip, ResourcePill, navigate, shake } from '@/ui/kit';
import { ElementToken } from '@/ui/raid/CrewPicker';
import { CREW_INDEXES, elementChoices, withSlot, type CrewIndex } from '@/ui/raid/crewCopy';
import raidStyles from '@/ui/raid/raid.module.css';
import { StageStepper } from '@/ui/raid/StageStepper';
import { ReplayControls } from '@/ui/replay/ReplayControls';
import { ResultCard } from '@/ui/replay/ResultCard';
import type { Face } from '@/ui/scenes/SceneMouse';
import { UpgradePreview } from '@/ui/upgrades/UpgradePreview';
import { upgradePreview, upgradeStep } from '@/ui/upgrades/effects';
import { CrewSlotCard, ManifestRow, ScoutPickerChip, WhiskerCounter } from '@/ui/v2';
import { CoachMark, type CoachMarkProps } from './CoachMark';
import TutorialStageLazy from './TutorialStageLazy';
import styles from './tutorial.module.css';

const SEND_STAGES: RaidStage[] = ['encrypting', 'submitted', 'computing', 'decrypting', 'done'];
const SEND_STEP_MS = 520;
const NIGHT_MS = 2600;
const BUILD_MS = 1800;
/** Gold the mine digs overnight (8h at level 1). */
const OVERNIGHT = 8 * PRODUCTION_PER_HOUR[0];
const RING_ORDER: LoopPhase[] = ['rig', 'bank', 'raid', 'replay', 'loot', 'upgrade'];
/** A short beat after the third mouse gets its element, so the card flip lands before the step moves on. */
const CREW_DONE_MS = 450;

const T = (id: string) => `[data-tut="${id}"]`;
const COL = (col: number) => `[data-testid="tutorial-stage"] [data-col="${col}"]`;
const CELL = (col: number, lane: number) => `[data-testid="tutorial-stage"] [data-col="${col}"][data-lane="${lane}"]`;
const GRID = '[data-testid="tutorial-stage"] [data-col]';
const TOKEN = (el: Element) => `[data-tut="crew"] [data-testid="crew-element"][data-element="${el}"]`;

const UPGRADE_STEP = upgradeStep(TUTORIAL_UPGRADE.key, TUTORIAL_UPGRADE.level);
const UPGRADE_PREVIEW = upgradePreview(TUTORIAL_UPGRADE.key, TUTORIAL_UPGRADE.level);
const NEW_PIECE = PIECES[TUTORIAL_UPGRADE.unlocks[0] ?? 'axe'].name.toLowerCase();

interface Purse {
  store: number;
  vault: number;
  trophies: number;
}

function Pips({ step }: { step: StepId }): ReactElement {
  const at = chapterIndex(step);
  return (
    <ol className={styles.pips} aria-label="Tutorial progress">
      {CHAPTERS.map((c, i) => (
        <li key={c.id} className={styles.pip} data-state={i < at ? 'done' : i === at ? 'now' : 'todo'} aria-current={i === at ? 'step' : undefined}>
          <span className={styles.pipDot} aria-hidden>
            {i < at ? '✓' : i + 1}
          </span>
          <span className={styles.pipLabel}>{c.label}</span>
        </li>
      ))}
    </ol>
  );
}

function EyeIcon(): ReactElement {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden focusable={false}>
      <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z" fill="var(--fog)" stroke="var(--outline)" strokeWidth="2" strokeLinejoin="round" />
      <circle cx="12" cy="12" r="3.6" fill="var(--cipher)" stroke="var(--outline)" strokeWidth="2" />
    </svg>
  );
}

/** Nyx's case file: the public manifest, pinned to a paper slip. Positions stay sealed. */
function CaseFile(): ReactElement {
  return (
    <section className={styles.caseFile} data-tut="manifest" aria-labelledby="tut-case-title" data-testid="tut-manifest">
      <span className={styles.caseTack} aria-hidden />
      <h2 id="tut-case-title" className={styles.caseTitle}>
        {RIVAL.name}&apos;s manifest
      </h2>
      <ManifestRow manifest={RIVAL_MANIFEST} label={`${RIVAL.name}'s pieces`} />
      <p className={styles.caseLine}>
        {RIVAL_PIECES} pieces · {RIVAL_POINTS} rig points. Which fork each one guards stays sealed.
      </p>
    </section>
  );
}

/** The crew lesson: three mice in lead order and the element tray (plain and ember unlocked). */
function CrewMini({ crew, active, onActive, onPick }: { crew: Crew; active: CrewIndex; onActive(i: CrewIndex): void; onPick(e: Element): void }): ReactElement {
  const choices = useMemo(() => elementChoices(CREW_ELEMENTS), []);
  return (
    <section className={`${raidStyles.roster} ${styles.crew}`} data-tut="crew" aria-labelledby="tut-crew-title" data-testid="tut-crew">
      <h2 id="tut-crew-title" className={raidStyles.rosterTitle}>
        Pick your crew
      </h2>
      <ol className={raidStyles.crewSlots} aria-label="Your crew, in lead order">
        {CREW_INDEXES.map((i) => (
          <li key={i} style={{ '--i': i } as CSSProperties} data-testid="crew-slot" data-element={crew[i]}>
            <CrewSlotCard index={i} element={crew[i]} state={active === i ? 'selected' : 'default'} onSelect={onActive} />
          </li>
        ))}
      </ol>
      <div className={raidStyles.tray} role="group" aria-labelledby="tut-crew-tray">
        <p id="tut-crew-tray" className={raidStyles.trayTitle}>
          Mouse {active + 1} carries
        </p>
        <ul className={raidStyles.trayRow}>
          {choices.map((c) => (
            <li key={c.element}>
              <ElementToken choice={c} on={crew[active] === c.element} onPick={onPick} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** The one sniff: a scout down a lane through F1–F3, for a whisker. */
function ScoutMini({ picked, whiskers, onPick, onSend }: { picked: boolean; whiskers: number; onPick(): void; onSend(): void }): ReactElement {
  return (
    <section className={styles.scout} data-tut="scout" aria-labelledby="tut-scout-title" data-testid="tut-scout">
      <div className={styles.scoutHead}>
        <h2 id="tut-scout-title" className={styles.caseTitle}>
          Sniff
        </h2>
        <WhiskerCounter have={whiskers} max={WHISKERS} spend={picked ? 1 : 0} />
      </div>
      <p className={styles.caseLine}>Only you can read the answer.</p>
      <div className={styles.scoutRow}>
        <span data-tut="scout-chip">
          <ScoutPickerChip lane={SCOUT.lane} from={SCOUT.from} state={picked ? 'selected' : 'default'} onSelect={onPick} />
        </span>
        <HudButton variant="play" disabled={!picked} onClick={onSend} testId="tut-scout-go" data-tut="scout-go">
          Send the scout · 1 whisker
        </HudButton>
      </div>
    </section>
  );
}

/** The bank chapter: one slider, one button. */
function BankMini({ purse, onMove }: { purse: Purse; onMove(amount: number): void }): ReactElement {
  const [amount, setAmount] = useState(purse.store);
  useEffect(() => setAmount(purse.store), [purse.store]);
  return (
    <div className={styles.bank} data-tut="bank">
      <div className={styles.bankRow}>
        <span className={styles.bankSide}>
          <CoinIcon size={22} /> Pantry <b>{goldNum(purse.store - amount)}</b>
        </span>
        <span className={styles.bankArrow} aria-hidden>
          →
        </span>
        <span className={styles.bankSide}>
          <VaultIcon size={22} /> Vault <b>{goldNum(purse.vault + amount)}</b>
        </span>
      </div>
      <label className={styles.bankSlider}>
        <span className="sr-only">Gold to move into the vault</span>
        <input type="range" min={0} max={purse.store} step={10} value={amount} onChange={(e) => setAmount(Number(e.target.value))} />
      </label>
      <HudButton variant="play" icon={<VaultIcon size={22} />} disabled={amount <= 0} onClick={() => onMove(amount)} testId="tut-bank-move" data-tut="bank-move">
        Move {goldNum(amount)} to the vault
      </HudButton>
    </div>
  );
}

/** Lights out: the moon rises, the clock spins through the night, then the siren. */
function NightFall({ alarm }: { alarm: boolean }): ReactElement {
  return (
    <div className={styles.night} data-alarm={alarm ? '' : undefined} data-tut="night" role="status" aria-live="assertive">
      <span className={styles.moon} aria-hidden>
        <MoonIcon size={88} />
      </span>
      <span className={styles.zzz} aria-hidden>
        z<span>z</span>
        <span>z</span>
      </span>
      <p className={styles.nightClock}>{alarm ? '02:13' : '22:00 → 06:00'}</p>
      <p className={styles.nightLine}>{alarm ? `${RIVAL.name} is raiding your burrow!` : 'Sleeping…'}</p>
    </div>
  );
}

export function Tutorial(): ReactElement {
  const reducedMotion = useGame(selectReducedMotion);
  const [step, setStep] = useState<StepId>('hello');
  const [crew, setCrew] = useState<Crew>(START_CREW);
  const [mouse, setMouse] = useState<CrewIndex>(0);
  const [scoutPicked, setScoutPicked] = useState(false);
  const [sniff, setSniff] = useState<SniffRecord | null>(null);
  const [whiskers, setWhiskers] = useState(WHISKERS);
  const [picks, setPicks] = useState<RoutePicks>(EMPTY_PICKS);
  const [sendStage, setSendStage] = useState<RaidStage | null>(null);
  const [raid, setRaid] = useState<RaidResult | null>(null);
  const [ctl, setCtl] = useState<ReplayController | null>(null);
  const [purse, setPurse] = useState<Purse>({ ...START });
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [tool, setTool] = useState<EditorTool>('grate');
  const [rigNote, setRigNote] = useState<string | null>(null);
  const [sealKey, setSealKey] = useState(0);
  const [observer, setObserver] = useState(false);
  const [eyeSeen, setEyeSeen] = useState(false);
  const [alarm, setAlarm] = useState(false);
  const [defense, setDefense] = useState<DefenseReport | null>(null);
  const [shutters, setShutters] = useState(false);
  const [kindsLevel, setKindsLevel] = useState<number>(TUTORIAL_UPGRADE.level);
  const [ringPhase, setRingPhase] = useState<LoopPhase | null>(null);
  const [skipAsk, setSkipAsk] = useState(false);
  const [loot, setLoot] = useState(0);
  const next = useRef('/');
  const timers = useRef<number[]>([]);

  const later = useCallback((fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  }, []);
  // Steps change the page height; keep the scrollbar's space reserved so nothing shifts sideways.
  useEffect(() => {
    const root = document.documentElement;
    const prev = root.style.scrollbarGutter;
    root.style.scrollbarGutter = 'stable';
    return () => {
      root.style.scrollbarGutter = prev;
    };
  }, []);

  useEffect(() => {
    sfx.init();
    next.current = safeNext(new URLSearchParams(window.location.search).get('next'));
    const t = timers.current;
    return () => t.forEach((id) => window.clearTimeout(id));
  }, []);

  const go = useCallback((id: StepId) => setStep(id), []);
  const advance = useCallback(() => setStep((s) => nextStep(s) ?? s), []);

  const finish = useCallback(() => {
    markOnboarded();
    navigate(next.current);
  }, []);

  const view = stageViewFor(step);
  // Practice replays chase; the rest of Heist school keeps the route's base track.
  useMusic(step === 'replay' || step === 'defense' ? 'chase' : null);
  const route = completeRoute(picks);
  const hints = useMemo(() => (sniff ? sniffHints([sniff]) : NO_HINTS), [sniff]);

  // ---- Raid: crew and scout --------------------------------------------------------
  const pickElement = (el: Element) => {
    if (step !== 'crew') return;
    const n = withSlot(crew, mouse, el);
    setCrew(n);
    if (crewCounters(n)) {
      sfx.play('sizzle');
      later(() => setStep((s) => (s === 'crew' ? 'sniff' : s)), CREW_DONE_MS);
      return;
    }
    // Hand the tray to the next mouse still waiting for the counter element.
    if (el === COUNTER_ELEMENT) {
      const waiting = CREW_INDEXES.find((i) => n[i] !== COUNTER_ELEMENT);
      if (waiting !== undefined) setMouse(waiting);
    }
  };

  const sendScout = () => {
    if (step !== 'sniff' || !scoutPicked) return;
    sfx.play('sniff');
    later(() => sfx.play('scoutPatter'), 260);
    setWhiskers((w) => w - 1);
    setSniff(scoutNyx());
    go('pick');
  };

  // ---- Raid: route ------------------------------------------------------------------
  const onPick = useCallback(
    (col: number, lane: number) => {
      if (step === 'pick' || step === 'launch') {
        sfx.play('uiClick');
        const n = pickLane(picks, col, lane);
        setPicks(n);
        setStep(completeRoute(n) ? 'launch' : 'pick');
      } else if (step === 'rig' || step === 'seal') {
        const r = placeInDraft(draft, col, lane, tool);
        if (!r.ok) {
          setRigNote(r.message);
          return;
        }
        setRigNote(null);
        if (r.changed) sfx.play(editSound(col, tool));
        setDraft(r.draft);
        setStep(draftProblem(r.draft) === null ? 'seal' : 'rig');
      }
    },
    [step, picks, draft, tool],
  );

  const launch = () => {
    if (!route || step !== 'launch') return;
    shake(undefined, 5);
    go('sending');
    SEND_STAGES.forEach((s, i) => later(() => setSendStage(s), SEND_STEP_MS * i));
    later(() => {
      setRaid(raidNyx(route, crew));
      go('replay');
    }, SEND_STEP_MS * SEND_STAGES.length + 200);
  };

  // Replays end → the next step (raid: the loot splash; defense: the report).
  useEffect(() => {
    if (!ctl) return;
    const done = () => {
      setStep((s) => (s === 'replay' ? 'loot' : s === 'defense' ? 'report' : s));
    };
    if (ctl.done) done();
    return ctl.on('complete', done);
  }, [ctl]);

  const collect = () => {
    if (!raid) return;
    const gold = raid.outcome.storeLoot + raid.outcome.vaultLoot;
    setLoot(gold);
    setPurse((p) => ({ ...p, store: p.store + gold, trophies: Math.max(0, p.trophies + raid.outcome.trophyDelta) }));
    if (gold > 0) sfx.play('coin');
    go('fog');
  };

  // ---- Rig ----------------------------------------------------------------------
  const fill = () => {
    sfx.play('uiClick');
    const n = fillForks(draft);
    setDraft(n);
    setStep(draftProblem(n) === null ? 'seal' : 'rig');
  };
  const seal = () => {
    if (!completeDraft(draft) || draftProblem(draft) !== null || step !== 'seal') return;
    go('sealing');
    setSealKey((k) => k + 1);
  };
  const onSealed = useCallback(() => {
    shake(undefined, 6);
    setStep((s) => (s === 'sealing' ? 'eye' : s));
  }, []);
  const toggleEye = () => {
    sfx.play('fogWhoosh');
    setObserver((o) => !o);
    setEyeSeen(true);
  };

  // ---- Bank ---------------------------------------------------------------------
  const bank = (amount: number) => {
    sfx.play('coin');
    setPurse((p) => ({ ...p, store: p.store - amount, vault: p.vault + amount }));
    later(() => go('sleep'), 650);
  };

  // ---- Sleep --------------------------------------------------------------------
  const sleep = () => {
    const layout = completeDraft(draft);
    if (!layout) return;
    sfx.play('uiClick');
    setObserver(false);
    setAlarm(false);
    go('night');
    later(() => {
      setAlarm(true);
      sfx.play('eep');
      shake(document.querySelector<HTMLElement>('[data-tut="night"]'), 9);
    }, NIGHT_MS * 0.6);
    later(() => {
      setDefense(counterRaid(layout, purse.store, purse.vault, 2 * 60 + 13));
      go('defense');
    }, NIGHT_MS);
  };

  const wakeUp = () => {
    if (!defense) return;
    const lost = defense.outcome.storeLoot + defense.outcome.vaultLoot;
    sfx.play('fanfare');
    setPurse((p) => ({
      ...p,
      store: Math.max(0, p.store - defense.outcome.storeLoot) + OVERNIGHT,
      vault: Math.max(0, p.vault - (lost - defense.outcome.storeLoot)),
      trophies: p.trophies + defense.trophyDelta,
    }));
    setShutters(true);
    go('upgrade');
  };

  // ---- Grow ---------------------------------------------------------------------
  const upgrade = () => {
    const cost = TUTORIAL_UPGRADE.cost;
    setPurse((p) => {
      const fromStore = Math.min(p.store, cost);
      return { ...p, store: p.store - fromStore, vault: p.vault - (cost - fromStore) };
    });
    sfx.play('uiClick');
    go('building');
    later(() => {
      setKindsLevel(TUTORIAL_UPGRADE.level + 1);
      sfx.play('fanfare');
      shake(undefined, 5);
      go('done');
    }, BUILD_MS);
  };

  // The recap ring lights up the loop the player just played, one node at a time.
  useEffect(() => {
    if (step !== 'done') return;
    let i = 0;
    setRingPhase(RING_ORDER[0]!);
    const id = window.setInterval(() => {
      i = (i + 1) % RING_ORDER.length;
      setRingPhase(RING_ORDER[i]!);
    }, reducedMotion ? 1600 : 900);
    return () => window.clearInterval(id);
  }, [step, reducedMotion]);

  // ---- Coach ----------------------------------------------------------------------
  const coach = useMemo((): (CoachMarkProps & { mood?: Face }) | null => {
    const nextPick = picks.findIndex((l) => l === null);
    const nextRig = nextEmpty(draft);
    switch (step) {
      case 'hello':
        return {
          mode: 'talk',
          mood: 'happy',
          text: `Psst! ${RIVAL.name} is fast asleep, and ${RIVAL.name}'s burrow is stuffed with gold.`,
          target: '[data-testid="tutorial-stage"]',
          hand: null,
          onNext: advance,
          nextLabel: "Let's sneak in",
        };
      case 'manifest':
        return {
          mode: 'talk',
          mood: 'focus',
          text: 'Every burrow posts a manifest: what is inside, never where.',
          target: T('manifest'),
          hand: null,
          onNext: advance,
          nextLabel: 'Pick my crew',
        };
      case 'crew': {
        const ready = crew.filter((e) => e === COUNTER_ELEMENT).length;
        // The picked mouse already carries ember: point at the next one still waiting instead.
        const waiting = CREW_INDEXES.find((i) => crew[i] !== COUNTER_ELEMENT);
        const onDone = crew[mouse] === COUNTER_ELEMENT;
        const text = crewCounters(crew)
          ? 'Three ember mice. Frost doesn’t stand a chance.'
          : onDone && waiting !== undefined
            ? `Mouse ${waiting + 1} still needs ember. Tap its card.`
            : ready === 0
              ? 'Frost everywhere. Ember melts frost: hand mouse 1 ember!'
              : `Ember for mouse ${mouse + 1} too.`;
        const slot = waiting === undefined ? null : `[data-tut="crew"] [data-testid="crew-slot"]:nth-child(${waiting + 1}) button`;
        const at = onDone ? slot : TOKEN(COUNTER_ELEMENT);
        return { mode: 'do', mood: 'focus', text, target: T('crew'), hand: at, focus: at };
      }
      case 'sniff':
        return scoutPicked
          ? { mode: 'do', mood: 'shout', text: 'Off you go, scout!', target: T('scout'), hand: T('scout-go'), focus: T('scout-go') }
          : {
              mode: 'do',
              mood: 'focus',
              text: `Spend a whisker: send a scout down lane ${SCOUT.lane + 1}.`,
              target: T('scout'),
              hand: `${T('scout-chip')} button`,
              focus: `${T('scout-chip')} button`,
            };
      case 'pick': {
        const lane = nextPick >= 0 ? suggestedLane(nextPick) : null;
        const blocked = lane !== null && hints.scouts.some((h) => h.col === nextPick && h.lane === lane && h.mark === 'blocked');
        const text =
          nextPick === GATE
            ? 'Last one: the vault hides behind one back door.'
            : lane === null
              ? `One lane per fork. ${7 - pickedCount(picks)} to go.`
              : blocked
                ? 'Blocked? Probably frost. Ember melts it: walk right in!'
                : 'Your scout ran clear here. Easy gold.';
        const at = nextPick < 0 ? null : lane !== null ? CELL(nextPick, lane) : COL(nextPick);
        return { mode: 'do', mood: 'focus', text, target: GRID, hand: at, focus: at };
      }
      case 'launch':
        return { mode: 'do', mood: 'shout', text: 'Route set. Send the crew!', target: [GRID, T('go')], hand: T('go'), focus: T('go') };
      case 'sending':
      case 'replay':
        return { mode: 'watch', text: '', quiet: true };
      case 'loot': {
        const o = raid?.outcome;
        const counters = o ? o.forkEvents.filter((e) => e === 'countered').length : 0;
        const text = !o
          ? ''
          : o.vaulted
            ? `Jackpot! You cracked ${RIVAL.name}'s vault.`
            : counters > 0
              ? 'See the frost melt? Ember counters frost: no damage at all!'
              : o.storeLoot > 0
                ? 'Not a whiff of frost on your path, but the pantry paid out.'
                : 'Ouch! Every raid teaches you something.';
        return { mode: 'do', mood: o?.vaulted ? 'shout' : 'happy', text, target: T('collect'), focus: T('collect') };
      }
      case 'fog':
        return {
          mode: 'talk',
          mood: 'determined',
          say: "See the fog where you didn't walk? Still sealed. Even we can't peek.",
          text: (
            <>
              See the fog where you didn&apos;t walk? Still sealed. Even we can&apos;t peek.
              <InfoTip label="Why it stays sealed">
                {RIVAL.name}&apos;s layout is encrypted. The raid is worked out on the sealed data, so you only learn what happened on the lanes your crew
                actually walked, plus what your own scout told you.
              </InfoTip>
            </>
          ),
          target: T('fog-cell'),
          hand: T('fog-cell'),
          onNext: advance,
        };
      case 'angry':
        return {
          mode: 'talk',
          mood: 'worried',
          text: `Uh-oh. ${RIVAL.name} woke up, and ${RIVAL.name} is mad. Rig your burrow, quick!`,
          target: '[data-testid="tutorial-stage"]',
          hand: null,
          onNext: advance,
          nextLabel: 'Rig my burrow',
        };
      case 'rig': {
        const forks = piecesPlaced(draft);
        const left = RIG_POINTS - draftCost(draft);
        const text =
          forks === 0
            ? `Pick a piece, tap a fork. You have ${RIG_POINTS} rig points.`
            : nextRig === GATE
              ? 'Now hide your vault behind one back door.'
              : forks === 1
                ? `${RIVAL.name} loves frost. Ember grates hit frost mice twice as hard.`
                : `${left} ${left === 1 ? 'point' : 'points'} left, ${GATE - forks} ${GATE - forks === 1 ? 'fork' : 'forks'} to go.`;
        const targets = forks >= 2 && nextRig !== GATE ? [GRID, T('kit'), T('fill')] : [GRID, T('kit')];
        return { mode: 'do', mood: 'focus', text, target: targets, hand: nextRig !== null ? COL(nextRig) : null, focus: nextRig !== null ? COL(nextRig) : null };
      }
      case 'seal':
        return {
          mode: 'do',
          mood: 'shout',
          text: `Looks nasty. Seal it: ${RIVAL.name} reads the manifest, never where.`,
          target: [GRID, T('manifest-slip'), T('seal')],
          hand: T('seal'),
          focus: T('seal'),
        };
      case 'sealing':
        return { mode: 'watch', text: '', quiet: true };
      case 'eye':
        return eyeSeen && observer
          ? {
              mode: 'talk',
              mood: 'happy',
              text: `Fog and a manifest. That's all ${RIVAL.name} gets.`,
              target: [GRID, T('eye'), T('manifest-slip')],
              hand: null,
              onNext: () => {
                setObserver(false);
                advance();
              },
            }
          : { mode: 'do', mood: 'focus', text: `Tap Raider's eye to see your burrow the way ${RIVAL.name} does.`, target: [GRID, T('eye')], hand: T('eye'), focus: T('eye') };
      case 'bank':
        return { mode: 'do', mood: 'focus', text: 'Raiders nick pantry gold at every fork. Tuck it in the vault!', target: T('bank'), hand: T('bank-move'), focus: T('bank-move') };
      case 'sleep':
        return { mode: 'do', mood: 'happy', text: 'Big day. Time for bed.', target: T('sleep'), focus: T('sleep') };
      case 'night':
      case 'defense':
        return { mode: 'watch', text: '', quiet: true };
      case 'report': {
        const o = defense?.outcome;
        const text = !o
          ? ''
          : o.stars === 0
            ? `Defended! Study ${RIVAL.name}'s crew: your revenge raid is free for a day.`
            : `${RIVAL.name} got through. Study that crew: your revenge raid is free for a day.`;
        return {
          mode: 'do',
          mood: o && o.stars === 0 ? 'shout' : 'determined',
          text,
          target: ['[data-testid="report-crew"]', '[data-testid="revenge-slip"]', T('wake')],
          hand: T('wake'),
          focus: T('wake'),
        };
      }
      case 'upgrade':
        return {
          mode: 'do',
          mood: 'determined',
          text: `Shutters down, gold dug. Spend it: the ${NEW_PIECE}!`,
          target: T('upgrade'),
          hand: T('upgrade-go'),
          focus: T('upgrade-go'),
        };
      case 'building':
        return { mode: 'watch', text: '', quiet: true };
      case 'done':
        // The finale card speaks for itself; the coach just points.
        return { mode: 'do', mood: 'shout', text: "That's the whole loop. Now go raid for real!", target: T('finish'), focus: T('finish'), quiet: true };
    }
  }, [step, crew, mouse, scoutPicked, picks, hints, draft, raid, defense, eyeSeen, observer, advance]);

  // ---- render -------------------------------------------------------------------
  const interactive = step === 'pick' || step === 'launch' || step === 'rig' || step === 'seal';
  const replaying = step === 'replay' || step === 'defense';
  // A lane the crew never walked, past the forks the scout looked at.
  const fogCell = step === 'fog' && raid ? { col: 3, lane: ((raid.route[3]! + 2) % 4) as 0 | 1 | 2 | 3 } : null;
  const def = stepDef(step);
  const manifest = draftManifest(draft);
  const used = draftCost(draft);
  const nextRig = nextEmpty(draft);
  const pending = step === 'rig' && nextRig !== null && nextRig < GATE ? pendingCost({ forks: draft.forks, vault: 0 }, tool, nextRig) : 0;

  let deck: ReactNode = null;
  if (step === 'manifest') {
    deck = <CaseFile />;
  } else if (step === 'crew') {
    deck = (
      <div className={styles.deckStack}>
        <CaseFile />
        <CrewMini crew={crew} active={mouse} onActive={setMouse} onPick={pickElement} />
      </div>
    );
  } else if (step === 'sniff') {
    deck = (
      <ScoutMini
        picked={scoutPicked}
        whiskers={whiskers}
        onPick={() => {
          sfx.play('uiClick');
          setScoutPicked(true);
        }}
        onSend={sendScout}
      />
    );
  } else if (step === 'pick' || step === 'launch') {
    deck = (
      <div className={styles.deckStack}>
        {sniff && (
          <p className={styles.heard} data-testid="tut-scout-answer">
            <b>Scout:</b> {describeSniffAnswer(sniff.question, sniff.answer)}
          </p>
        )}
        <div className={styles.deckRow}>
          <span className={styles.meter} aria-live="polite">
            <b>{pickedCount(picks)}</b>/7 picked
          </span>
          <HudButton variant="play" size="lg" icon={<PlayIcon />} disabled={!route} onClick={launch} testId="tut-go" data-tut="go">
            Go!
          </HudButton>
        </div>
      </div>
    );
  } else if (step === 'sending') {
    deck = <StageStepper stage={sendStage} latency="fast" />;
  } else if (replaying && ctl) {
    deck = <ReplayControls controller={ctl} className={styles.transport} />;
  } else if (step === 'rig' || step === 'seal' || step === 'sealing') {
    const placedN = piecesPlaced(draft);
    const showFill = placedN >= 2 && placedN < GATE;
    const vaultHidden = draft.vault !== null;
    deck = (
      <div className={styles.deckStack}>
        <div className={styles.rigDeck}>
          <div data-tut="kit">
            <RigKit tool={tool} unlocked={UNLOCKED_KINDS} onSelect={setTool} used={used} total={RIG_POINTS} pending={pending} />
          </div>
          <div data-tut="manifest-slip">
            <ManifestPreview manifest={manifest} used={used} total={RIG_POINTS} problem={null} />
          </div>
        </div>
        {rigNote && (
          <p className={styles.rigNote} role="status" data-testid="tut-rig-note">
            {rigNote}
          </p>
        )}
        {/* Fixed-size pieces: the row must not re-centre as the counts change or Fill comes and goes. */}
        <div className={styles.deckRow}>
          <span className={`${styles.meter} ${styles.rigMeter}`} aria-live="polite">
            <TrapIcon size={20} /> <b>{placedN}</b>/6 forks
            <span className={styles.vaultMark} data-on={vaultHidden ? '' : undefined}>
              <VaultIcon size={18} />
              <span className={styles.vaultGlyph} aria-hidden>
                {vaultHidden ? '✓' : '–'}
              </span>
              <span className="sr-only">{vaultHidden ? ', vault hidden' : ', vault not hidden yet'}</span>
            </span>
          </span>
          <HudButton
            variant="ops"
            onClick={fill}
            testId={showFill ? 'tut-fill' : undefined}
            data-tut={showFill ? 'fill' : undefined}
            className={showFill ? undefined : styles.reserved}
            disabled={!showFill}
            aria-hidden={showFill ? undefined : true}
            tabIndex={showFill ? undefined : -1}
          >
            Spikes for the rest
          </HudButton>
          <HudButton variant="play" size="lg" icon={<PadlockIcon size={22} />} disabled={step !== 'seal'} onClick={seal} testId="tut-seal" data-tut="seal">
            Seal it
          </HudButton>
        </div>
      </div>
    );
  } else if (step === 'eye') {
    deck = (
      <div className={styles.deckStack}>
        <div className={styles.deckRow}>
          <HudButton variant={observer ? 'ops' : 'paper'} icon={<EyeIcon />} aria-pressed={observer} onClick={toggleEye} testId="tut-eye" data-tut="eye">
            Raider&apos;s eye {observer ? 'on' : 'off'}
          </HudButton>
        </div>
        <div data-tut="manifest-slip" className={styles.slipSolo}>
          <ManifestPreview manifest={manifest} used={used} total={RIG_POINTS} problem={null} observer={observer} />
        </div>
      </div>
    );
  } else if (step === 'bank') {
    deck = <BankMini purse={purse} onMove={bank} />;
  } else if (step === 'sleep') {
    deck = (
      <div className={styles.deckRow}>
        <HudButton variant="ops" size="lg" icon={<MoonIcon size={24} />} onClick={sleep} testId="tut-sleep" data-tut="sleep">
          Sleep 8h
        </HudButton>
      </div>
    );
  }

  const theirs = view === 'route' || view === 'raidReplay';

  return (
    <main id="main" className={styles.page} data-step={step} data-kind={def.kind} data-testid="tutorial">
      <header className={styles.top}>
        <span className={styles.brand}>
          <MascotMark size={34} />
          <span>
            <span className={styles.kicker}>Heist school</span>
            <h1 className={styles.title}>Learn the ropes</h1>
          </span>
        </span>
        <Pips step={step} />
        <HudButton variant="ghost" size="sm" icon={<CrossIcon />} sound="back" onClick={() => setSkipAsk(true)} testId="tut-skip" className={styles.skip}>
          Skip
        </HudButton>
      </header>

      <div className={styles.res}>
        <ResourcePill icon={<CoinIcon />} label="Pantry" className={styles.pill} tone="gold" value={purse.store} format={goldNum} testId="tut-pantry" />
        <ResourcePill icon={<VaultIcon />} label="Vault" className={styles.pill} tone="gold" value={purse.vault} format={goldNum} testId="tut-vault" />
        <ResourcePill icon={<TrophyIcon />} label="Trophies" className={styles.pill} value={purse.trophies} testId="tut-trophies" />
        {shutters && (
          <span className={styles.shutters} data-testid="tut-shutters">
            <ShuttersIcon size={20} /> <span className={styles.shuttersWord}>Shutters down · </span>
            {hoursLabel(SHUTTER_MINUTES)}
          </span>
        )}
      </div>

      {/* The shake root (kit `shake()`): the stage only. Shaking <main> would put a transform on the
          ancestor of the coach and overlays, and fixed elements under a transform lay out against it
          (they jump sideways until the shake ends). */}
      <section className={styles.stageWrap} data-shake-root="" aria-label={theirs ? `${RIVAL.name}'s burrow` : 'Your burrow'}>
        <span className={styles.stageTag} data-own={theirs ? undefined : ''}>
          {theirs ? `${RIVAL.name}'s burrow · asleep` : step === 'defense' ? `${RIVAL.name} raids you` : 'Your burrow'}
        </span>
        <TutorialStageLazy
          view={view}
          picks={picks}
          hints={hints}
          raid={raid}
          draft={draft}
          defense={defense}
          sealKey={sealKey}
          onSealed={onSealed}
          observer={observer}
          interactive={interactive}
          onPick={onPick}
          reducedMotion={reducedMotion}
          onController={setCtl}
          markCell={fogCell}
        />
      </section>

      {deck && <div className={styles.deck}>{deck}</div>}

      {step === 'loot' && ctl && raid && (
        <div className={styles.overlay}>
          <ResultCard plan={ctl.plan} breakdown variant="splash">
            <div className={styles.overlayActions}>
              <HudButton variant="play" size="lg" icon={<CoinIcon size={24} />} onClick={collect} testId="tut-collect" data-tut="collect">
                {raid.outcome.storeLoot + raid.outcome.vaultLoot > 0 ? 'Collect loot' : 'Shake it off'}
              </HudButton>
            </div>
          </ResultCard>
        </div>
      )}

      {step === 'night' && <NightFall alarm={alarm} />}

      {step === 'report' && defense && (
        <div className={styles.overlay}>
          <div className={styles.reportWrap} data-tut="report">
            <ReportCard
              report={defense}
              observer={false}
              watching={false}
              practice
              onWatch={() => {
                ctl?.restart();
                go('defense');
              }}
            />
            <p className={styles.morning}>
              <CoinIcon size={20} /> Your mine dug <b>{goldNum(OVERNIGHT)}</b> gold overnight.
            </p>
            <HudButton variant="play" size="lg" icon={<PlayIcon />} onClick={wakeUp} testId="tut-wake" data-tut="wake">
              Rise and shine
            </HudButton>
          </div>
        </div>
      )}

      {(step === 'upgrade' || step === 'building') && (
        <div className={styles.overlay}>
          <div className={styles.upgrade} data-tut="upgrade" data-building={step === 'building' ? '' : undefined} data-testid="tut-upgrade-card">
            <span className={styles.upKicker}>Workshop</span>
            <h2 className={styles.upTitle}>
              <TrapIcon size={26} /> {TUTORIAL_UPGRADE.name}
            </h2>
            <p className={styles.upLevels}>
              <span>Lv {kindsLevel + 1}</span> → <b>Lv {kindsLevel + 2}</b>
            </p>
            <p className={styles.upEffect}>{UPGRADE_STEP.headline}</p>
            {UPGRADE_PREVIEW && <UpgradePreview data={UPGRADE_PREVIEW} />}
            <p className={styles.small}>{UPGRADE_STEP.detail}</p>
            {step === 'building' ? (
              <div className={styles.build} role="status" aria-live="polite">
                <span className={styles.buildBar} style={{ '--ms': `${BUILD_MS}ms` } as CSSProperties} />
                <span>Builders at work · {hoursLabel(TUTORIAL_UPGRADE.minutes)} (sped up for practice)</span>
              </div>
            ) : (
              <HudButton variant="play" size="lg" icon={<CoinIcon size={22} />} onClick={upgrade} testId="tut-upgrade" data-tut="upgrade-go">
                Upgrade · {goldNum(TUTORIAL_UPGRADE.cost)} gold
              </HudButton>
            )}
          </div>
        </div>
      )}

      {step === 'done' && (
        <div className={styles.overlay}>
          <div className={styles.finale} data-tut="finale">
            <span className={styles.upKicker}>Heist school · graduated</span>
            <h2 className={styles.finTitle}>You played the whole loop</h2>
            <div className={styles.ring}>
              <LoopRing phase={ringPhase} />
            </div>
            <ul className={styles.recap}>
              <li>
                <CoinIcon size={18} /> Raided {RIVAL.name} with an ember crew for <b>{goldNum(loot)}</b> gold
              </li>
              <li>
                <PadlockIcon size={18} /> Sealed a burrow nobody can see into
              </li>
              <li>
                <ShuttersIcon size={18} /> Fought off {RIVAL.name} in your sleep, and earned a grudge to settle
              </li>
              <li data-testid="tut-recap-upgrade">
                <TrapIcon size={18} /> {TUTORIAL_UPGRADE.name} Lv {kindsLevel + 1}: the {NEW_PIECE} is yours
              </li>
            </ul>
            <p className={styles.small}>Practice gold stays here. Your real burrow starts fresh.</p>
            <HudButton variant="play" size="lg" icon={<PlayIcon />} onClick={finish} testId="tut-finish" data-tut="finish">
              Start for real
            </HudButton>
          </div>
        </div>
      )}

      {coach && !skipAsk && <CoachMark {...coach} />}

      {skipAsk && (
        <div className={styles.overlay} data-top="">
          <div className={styles.confirm} role="alertdialog" aria-modal="true" aria-labelledby="tut-skip-title" aria-describedby="tut-skip-body">
            <h2 id="tut-skip-title" className={styles.upTitle}>
              Skip Heist school?
            </h2>
            <p id="tut-skip-body">It takes about 3 minutes. You can replay it any time from Settings.</p>
            <div className={styles.overlayActions}>
              <HudButton variant="play" autoFocus onClick={() => setSkipAsk(false)} testId="tut-skip-cancel">
                Keep playing
              </HudButton>
              <HudButton variant="paper" sound="back" onClick={finish} testId="tut-skip-confirm">
                Skip tutorial
              </HudButton>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

export default Tutorial;
