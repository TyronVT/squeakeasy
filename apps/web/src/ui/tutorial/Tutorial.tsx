'use client';
// /tutorial, "Heist school": the first-run tutorial. The player plays one pass of the loop with
// their own hands instead of reading about it (docs/PROGRESS.md "Onboarding"):
//   Raid  → sneak through a sleeping rival's sealed burrow, watch the replay, collect loot, notice
//           the lanes you skipped stay sealed;
//   Rig   → the rival wakes up angry: trap your own burrow, seal it, look at it through their eyes;
//   Bank  → tuck pantry gold behind the back door;
//   Sleep → go to bed, get raided while offline, watch your traps work, shutters drop;
//   Grow  → spend the loot on an upgrade, then the loop ring recaps what you just did.
// Usual game first-run patterns: a coach character with one short line per step, a dimmed screen
// with a spotlight and a pointing paw on the one thing to do, rewards flying into the resource
// bar, chapter pips, and Skip always on screen. Everything runs in a local sandbox
// (src/tutorial/sandbox.ts): no wallet, no transactions, same in mock and chain mode.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement, type ReactNode } from 'react';
import { GATE, gateReached, type Lane } from '@squeakeasy/rules/v2';
import type { DefenseReport, LoopPhase, RaidResult, RaidStage } from '@/client/GameClient';
import { useMusic } from '@/audio/music';
import { sfx } from '@/audio/sfx';
import type { ReplayController } from '@/replay/ReplayController';
import { completeRoute, EMPTY_PICKS, pickLane, pickedCount, type RoutePicks } from '@/scene/routePicks';
import { selectReducedMotion, useGame } from '@/store/useGame';
import { markOnboarded, safeNext } from '@/tutorial/onboarded';
import {
  completeDraft,
  counterRaid,
  EMPTY_DRAFT,
  fillForks,
  hoursLabel,
  nextEmpty,
  placed,
  raidNyx,
  RIVAL,
  SHUTTER_MINUTES,
  START,
  TUTORIAL_UPGRADE,
  type Draft,
} from '@/tutorial/sandbox';
import { CHAPTERS, chapterIndex, nextStep, stageViewFor, stepDef, type StepId } from '@/tutorial/script';
import { MascotMark } from '@/ui/Wordmark';
import { ReportCard } from '@/ui/burrow/ReportCard';
import { ShuttersIcon, TrapIcon, VaultIcon, goldNum } from '@/ui/common';
import { LoopRing } from '@/ui/home/LoopMap';
import { CoinIcon, CrossIcon, MoonIcon, PadlockIcon, PlayIcon, TrophyIcon } from '@/ui/icons';
import { HudButton, InfoTip, ResourcePill, navigate, shake } from '@/ui/kit';
import { StageStepper } from '@/ui/raid/StageStepper';
import { ReplayControls } from '@/ui/replay/ReplayControls';
import { ResultCard } from '@/ui/replay/ResultCard';
import type { Face } from '@/ui/scenes/SceneMouse';
import { CoachMark, type CoachMarkProps } from './CoachMark';
import TutorialStageLazy from './TutorialStageLazy';
import styles from './tutorial.module.css';

const SEND_STAGES: RaidStage[] = ['encrypting', 'submitted', 'computing', 'decrypting', 'done'];
const SEND_STEP_MS = 520;
const NIGHT_MS = 2600;
const BUILD_MS = 1800;
/** Gold the mine digs overnight (8h at level 1). */
const OVERNIGHT = 8 * 120;
const RING_ORDER: LoopPhase[] = ['rig', 'bank', 'raid', 'replay', 'loot', 'upgrade'];

const T = (id: string) => `[data-tut="${id}"]`;
const COL = (col: number) => `[data-testid="tutorial-stage"] [data-col="${col}"]`;
const GRID = '[data-testid="tutorial-stage"] [data-col]';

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
  const [picks, setPicks] = useState<RoutePicks>(EMPTY_PICKS);
  const [sendStage, setSendStage] = useState<RaidStage | null>(null);
  const [raid, setRaid] = useState<RaidResult | null>(null);
  const [ctl, setCtl] = useState<ReplayController | null>(null);
  const [purse, setPurse] = useState<Purse>({ ...START });
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [sealKey, setSealKey] = useState(0);
  const [observer, setObserver] = useState(false);
  const [eyeSeen, setEyeSeen] = useState(false);
  const [alarm, setAlarm] = useState(false);
  const [defense, setDefense] = useState<DefenseReport | null>(null);
  const [shutters, setShutters] = useState(false);
  const [trapLevel, setTrapLevel] = useState(1);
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

  // ---- Raid ---------------------------------------------------------------------
  const onPick = useCallback(
    (col: number, lane: number) => {
      if (step === 'pick' || step === 'launch') {
        sfx.play('uiClick');
        const n = pickLane(picks, col, lane);
        setPicks(n);
        setStep(completeRoute(n) ? 'launch' : 'pick');
      } else if (step === 'rig' || step === 'seal') {
        sfx.play(col === GATE ? 'uiClick' : 'trapClick');
        const n = [...draft];
        n[col] = lane as Lane;
        setDraft(n);
        setStep(completeDraft(n) ? 'seal' : 'rig');
      }
    },
    [step, picks, draft],
  );

  const launch = () => {
    if (!route || step !== 'launch') return;
    shake(undefined, 5);
    go('sending');
    SEND_STAGES.forEach((s, i) => later(() => setSendStage(s), SEND_STEP_MS * i));
    later(() => {
      setRaid(raidNyx(route));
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
    setStep(completeDraft(n) ? 'seal' : 'rig');
  };
  const seal = () => {
    if (!completeDraft(draft) || step !== 'seal') return;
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
    setPurse((p) => ({ ...p, store: Math.max(0, p.store - lost) + OVERNIGHT, vault: p.vault - defense.outcome.vaultLoot, trophies: p.trophies + defense.trophyDelta }));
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
      setTrapLevel(2);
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
      case 'pick': {
        const n = 7 - pickedCount(picks);
        const text =
          pickedCount(picks) === 0
            ? 'Tap a tunnel to sneak in. Traps hide in the fog!'
            : nextPick === GATE
              ? 'Last one: the vault hides behind one back door.'
              : `One lane per fork. ${n} to go.`;
        return { mode: 'do', mood: 'focus', text, target: GRID, hand: nextPick >= 0 ? COL(nextPick) : null, focus: nextPick >= 0 ? COL(nextPick) : null };
      }
      case 'launch':
        return { mode: 'do', mood: 'shout', text: 'Route set. Send the crew!', target: [GRID, T('go')], hand: T('go'), focus: T('go') };
      case 'sending':
        return { mode: 'watch', text: '', quiet: true };
      case 'replay':
        return { mode: 'watch', text: '', quiet: true };
      case 'loot': {
        const o = raid?.outcome;
        const text = !o
          ? ''
          : o.vaulted
            ? `Jackpot! You cracked ${RIVAL.name}'s vault.`
            : gateReached(o)
              ? 'Wrong back door, but the pantry paid out.'
              : o.storeLoot > 0
                ? 'Ouch, the traps got us. Still nicked some gold!'
                : 'Ouch, first fork! Every raid teaches you something.';
        return { mode: 'do', mood: o?.vaulted ? 'shout' : o && gateReached(o) ? 'happy' : 'worried', text, target: T('collect'), focus: T('collect') };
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
                actually walked.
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
          text: `Uh-oh. ${RIVAL.name} woke up, and ${RIVAL.name} is mad. Trap your burrow, quick!`,
          target: '[data-testid="tutorial-stage"]',
          hand: null,
          onNext: advance,
          nextLabel: 'Rig my burrow',
        };
      case 'rig': {
        const forks = placed(draft, true);
        const text =
          forks === 0
            ? 'Tap a lane to hide a trap in fork 1.'
            : nextRig === GATE
              ? 'Now hide your vault behind one back door.'
              : `One trap per fork. ${GATE - forks} to go.`;
        const targets = forks >= 2 && nextRig !== GATE ? [GRID, T('fill')] : [GRID];
        return { mode: 'do', mood: 'focus', text, target: targets, hand: nextRig !== null ? COL(nextRig) : null, focus: nextRig !== null ? COL(nextRig) : null };
      }
      case 'seal':
        return { mode: 'do', mood: 'shout', text: 'Looks nasty. Now seal it so nobody can see inside.', target: [GRID, T('seal')], hand: T('seal'), focus: T('seal') };
      case 'sealing':
        return { mode: 'watch', text: '', quiet: true };
      case 'eye':
        return eyeSeen && observer
          ? {
              mode: 'talk',
              mood: 'happy',
              text: `Just fog. ${RIVAL.name} can't see a thing, and neither can we.`,
              target: [GRID, T('eye')],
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
          : o.storeLoot > 0
            ? `Your traps got ${RIVAL.name}! Shutters are down: you're safe for ${hoursLabel(SHUTTER_MINUTES)}.`
            : `${RIVAL.name} left empty-pawed! Shutters are down for ${hoursLabel(SHUTTER_MINUTES)}.`;
        return { mode: 'do', mood: 'shout', text, target: T('wake'), focus: T('wake') };
      }
      case 'upgrade':
        return { mode: 'do', mood: 'determined', text: 'Your mine dug gold all night. Spend it: meaner traps!', target: T('upgrade-go'), focus: T('upgrade-go') };
      case 'building':
        return { mode: 'watch', text: '', quiet: true };
      case 'done':
        // The finale card speaks for itself; the coach just points.
        return { mode: 'do', mood: 'shout', text: "That's the whole loop. Now go raid for real!", target: T('finish'), focus: T('finish'), quiet: true };
    }
  }, [step, picks, draft, raid, defense, eyeSeen, observer, advance]);

  // ---- render -------------------------------------------------------------------
  const interactive = step === 'pick' || step === 'launch' || step === 'rig' || step === 'seal';
  const replaying = step === 'replay' || step === 'defense';
  const fogCell = step === 'fog' && raid ? { col: 0, lane: ((raid.route[0]! + 2) % 4) as Lane } : null;
  const def = stepDef(step);

  let deck: ReactNode = null;
  if (step === 'pick' || step === 'launch') {
    deck = (
      <div className={styles.deckRow}>
        <span className={styles.meter} aria-live="polite">
          <b>{pickedCount(picks)}</b>/7 picked
        </span>
        <HudButton variant="play" size="lg" icon={<PlayIcon />} disabled={!route} onClick={launch} testId="tut-go" data-tut="go">
          Go!
        </HudButton>
      </div>
    );
  } else if (step === 'sending') {
    deck = <StageStepper stage={sendStage} latency="fast" />;
  } else if (replaying && ctl) {
    deck = <ReplayControls controller={ctl} className={styles.transport} />;
  } else if (step === 'rig' || step === 'seal' || step === 'sealing') {
    const showFill = placed(draft, true) >= 2 && placed(draft, true) < GATE;
    const vaultHidden = draft[GATE] !== null;
    // Fixed-size pieces: the row must not re-centre as the counts change or Fill comes and goes.
    deck = (
      <div className={styles.deckRow}>
        <span className={`${styles.meter} ${styles.rigMeter}`} aria-live="polite">
          <TrapIcon size={20} /> <b>{placed(draft, true)}</b>/6 traps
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
          Fill the rest
        </HudButton>
        <HudButton variant="play" size="lg" icon={<PadlockIcon size={22} />} disabled={step !== 'seal'} onClick={seal} testId="tut-seal" data-tut="seal">
          Seal it
        </HudButton>
      </div>
    );
  } else if (step === 'eye') {
    deck = (
      <div className={styles.deckRow}>
        <HudButton variant={observer ? 'ops' : 'paper'} icon={<EyeIcon />} aria-pressed={observer} onClick={toggleEye} testId="tut-eye" data-tut="eye">
          Raider&apos;s eye {observer ? 'on' : 'off'}
        </HudButton>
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
      <section className={styles.stageWrap} data-shake-root="" aria-label={view === 'route' || view === 'raidReplay' ? `${RIVAL.name}'s burrow` : 'Your burrow'}>
        <span className={styles.stageTag} data-own={view === 'route' || view === 'raidReplay' ? undefined : ''}>
          {view === 'route' || view === 'raidReplay' ? `${RIVAL.name}'s burrow · asleep` : step === 'defense' ? `${RIVAL.name} raids you` : 'Your burrow'}
        </span>
        <TutorialStageLazy
          view={view}
          picks={picks}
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
          <div className={styles.upgrade} data-tut="upgrade" data-building={step === 'building' ? '' : undefined}>
            <span className={styles.upKicker}>Workshop</span>
            <h2 className={styles.upTitle}>
              <TrapIcon size={26} /> {TUTORIAL_UPGRADE.name}
            </h2>
            <p className={styles.upLevels}>
              <span>Lv {trapLevel}</span> → <b>Lv {trapLevel + 1}</b>
            </p>
            <p className={styles.upEffect}>
              Traps hit for <s>{TUTORIAL_UPGRADE.from}</s> <b>{TUTORIAL_UPGRADE.to}</b>
            </p>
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
                <CoinIcon size={18} /> Raided {RIVAL.name} for <b>{goldNum(loot)}</b> gold
              </li>
              <li>
                <PadlockIcon size={18} /> Sealed a burrow nobody can see into
              </li>
              <li>
                <ShuttersIcon size={18} /> Fought off a raid in your sleep
              </li>
              <li>
                <TrapIcon size={18} /> Trap damage Lv {trapLevel}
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
