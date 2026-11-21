'use client';
// /burrow, "My burrow" (SPEC §6): rig a layout slot on the tunnel scene, seal it (§9.3), bank
// gold, and watch the last defense report as a defender-perspective replay (§9.2). One Pixi
// Application: the scene hosts either the EditBoard or the replay stage, never both.
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactElement } from 'react';
import { COLUMNS, LANES, RERIG_FEE, packColumns, type Lane, type Layout } from '@squeakeasy/rules';
import { durationLabel, type DefenseReport } from '@/client';
import { fakeHandle, shortHandle } from '@/client/handles';
import { trapTypeFor, type TrapType } from '@/art/Trap';
import { sfx } from '@/audio/sfx';
import { compileReplay } from '@/replay/compile';
import type { ReplayController } from '@/replay/ReplayController';
import type { ReplayStage } from '@/replay/stage';
import type { ReplayInput } from '@/replay/types';
import { EditBoard } from '@/scene/editBoard';
import { GATE_COL } from '@/scene/layout';
import PixiStageLazy from '@/scene/PixiStageLazy';
import { createReplayStage } from '@/scene/replayStage';
import type { TunnelScene } from '@/scene/TunnelScene';
import { selectReducedMotion, useGame, useGameReady } from '@/store/useGame';
import { PadlockIcon } from '@/ui/icons';
import { ReplayControls } from '@/ui/replay/ReplayControls';
import { ReplayLog } from '@/ui/replay/ReplayLog';
import { ResultCard } from '@/ui/replay/ResultCard';
import { CellGrid } from '@/ui/scene/CellGrid';
import { PackedBitsPanel, type ChipState } from '@/ui/seal/PackedBitsPanel';
import { BankPanel } from './BankPanel';
import { ReportCard } from './ReportCard';
import { SlotTabs } from './SlotTabs';
import styles from './burrow.module.css';
import { usePortraitStageHeight } from '@/ui/scene/usePortraitStageHeight';
import { focusLost, useRescueFocus } from '@/ui/common/useRescueFocus';

declare global {
  interface Window {
    /** Dev/e2e hook for /burrow. */
    __squeakeasyBurrow?: {
      ready: boolean;
      view: 'edit' | 'replay';
      slot: number;
      draft: Layout | null;
      packed: number | null;
      dirty: boolean;
      /** The board shows the sealed look and no seal is running. */
      sealed: boolean;
      sealing: boolean;
      chipLanded: boolean;
      observer: boolean;
      controller: ReplayController | null;
      replayDone: boolean;
      setObserver(on: boolean): void;
    };
  }
}

/** The owner's id for cosmetic trap art; the same in the editor and the defender replay. */
const OWNER = 'you';
const TRAP_TYPES: TrapType[] = Array.from({ length: COLUMNS - 1 }, (_, j) => trapTypeFor(OWNER, j));
const OBSERVER_TOAST = 'Observer view: the layout is sealed. Turn it off to edit.';

type View = 'edit' | 'replay';
/** idle → sealing (animation) → committing (the `rig` tx) → idle. */
type SealStatus = 'idle' | 'sealing' | 'committing';

interface Live {
  report: DefenseReport;
  ctl: ReplayController;
  stage: ReplayStage;
}

const sameLanes = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((v, i) => v === b[i]);

function randomLayout(not: Layout): Layout {
  for (;;) {
    const l = Array.from({ length: COLUMNS }, () => Math.floor(Math.random() * LANES) as Lane);
    if (!sameLanes(l, not)) return l;
  }
}

function replayInput(r: DefenseReport): ReplayInput {
  return {
    perspective: 'defender',
    layout: r.layout,
    route: r.route,
    outcome: r.outcome,
    attackerName: r.attacker,
    defenderName: 'you',
    trapTypes: TRAP_TYPES,
  };
}

function cellFromEvent(target: EventTarget | null): { col: number; lane: number } | null {
  const el = target instanceof Element ? target.closest<HTMLElement>('[data-col][data-lane]') : null;
  if (!el) return null;
  return { col: Number(el.dataset.col), lane: Number(el.dataset.lane) };
}

export default function Burrow(): ReactElement {
  const ready = useGameReady();
  const state = useGame((s) => s.state);
  const observer = useGame((s) => s.observer);
  const busy = useGame((s) => s.busy);
  const reducedMotion = useGame(selectReducedMotion);
  const say = useGame((s) => s.say);
  const sealTx = useGame((s) => s.seal);
  const setPhase = useGame((s) => s.setPhase);
  const simulateIncomingRaid = useGame((s) => s.simulateIncomingRaid);

  const [slot, setSlot] = useState<number | null>(null);
  const [draft, setDraft] = useState<Layout | null>(null);
  const [status, setStatus] = useState<SealStatus>('idle');
  const [chip, setChip] = useState<ChipState>({ phase: 'none' });
  const [view, setView] = useState<View>('edit');
  const [scene, setScene] = useState<TunnelScene | null>(null);
  const [board, setBoard] = useState<EditBoard | null>(null);
  const [live, setLive] = useState<Live | null>(null);
  const [replayReport, setReplayReport] = useState<DefenseReport | null>(null);
  const [replayDone, setReplayDone] = useState(false);
  /** Bumped when the scene re-lays out: replay tweens hold absolute coordinates. */
  const [layoutGen, setLayoutGen] = useState(0);

  const stageRef = useRef<HTMLDivElement>(null);
  const reportRef = useRef<HTMLDivElement>(null);
  const packedRef = useRef<HTMLElement>(null);
  /** Tears down whatever owns the scene right now (board or replay). Idempotent. */
  const ownerTeardown = useRef<(() => void) | null>(null);
  /** Bumped per seal (and on teardown), so a stale seal's callbacks are ignored. */
  const sealGen = useRef(0);
  /** Commits the running seal once its animation ends (or is cut short). */
  const finishSeal = useRef<(() => void) | null>(null);
  /** Last layout drawn on the board. */
  const drawnKey = useRef('');
  const reducedRef = useRef(reducedMotion);
  useEffect(() => {
    reducedRef.current = reducedMotion;
  }, [reducedMotion]);

  // ---- derived -------------------------------------------------------------
  const deck = state?.deck ?? [];
  const current = slot !== null ? deck[slot] : undefined;
  const saved = current?.saved ?? false;
  const dirty = !!current && !!draft && (!saved || !sameLanes(draft, current.lanes));
  const sealedLook = !!current && saved && !dirty;
  const shuttersDown = !!state && state.now < state.shieldUntil;
  const fee = saved && !shuttersDown;
  const packed = useMemo(() => (draft ? packColumns(draft) : null), [draft]);
  const draftHandle = packed !== null && slot !== null ? shortHandle(fakeHandle(packed, `layout${slot}`)) : '';
  const storedHandle = slot !== null && saved ? (state?.handles.layouts[slot] ?? '') : '';
  const report = state?.report ?? null;

  // ---- load: first slot + draft, phase, sounds -------------------------------
  useEffect(() => {
    sfx.init();
  }, []);

  useEffect(() => {
    if (!state || slot !== null) return;
    const first = Math.min(state.nextSlot, state.deck.length - 1);
    setSlot(first);
    setDraft([...(state.deck[first]?.lanes ?? [])]);
    if (state.phase !== 'rig' && state.phase !== 'bank') void setPhase('rig');
  }, [state, slot, setPhase]);

  // The page shows the report: it is seen (clears the HUD notice).
  useEffect(() => {
    if (ready && state?.report && state.reportUnseen) void useGame.getState().markReportSeen();
  }, [ready, state?.report, state?.reportUnseen]);

  // ---- the one scene ---------------------------------------------------------
  const onScene = useCallback((s: TunnelScene) => {
    setScene(s);
    return () => {
      // PixiStage destroys the scene right after this: release it synchronously first.
      ownerTeardown.current?.();
      ownerTeardown.current = null;
      setScene((cur) => (cur === s ? null : cur));
    };
  }, []);

  // Editor: an EditBoard owns the scene.
  useEffect(() => {
    if (!scene || view !== 'edit') return;
    scene.cameraFit = true;
    const b = new EditBoard(scene);
    b.reducedMotion = reducedRef.current;
    drawnKey.current = '';
    let gone = false;
    const kill = () => {
      if (gone) return;
      gone = true;
      sealGen.current++;
      finishSeal.current = null;
      b.destroy();
    };
    ownerTeardown.current = kill;
    setBoard(b);
    return () => {
      kill();
      if (ownerTeardown.current === kill) ownerTeardown.current = null;
      setBoard((cur) => (cur === b ? null : cur));
      setStatus('idle');
      setChip((c) => (c.phase === 'flying' ? { phase: 'none' } : c));
    };
  }, [scene, view]);

  // Draw the draft; sealed look when it matches the sealed slot.
  useEffect(() => {
    if (!board || !draft || status !== 'idle') return;
    const key = draft.join('');
    if (key !== drawnKey.current) {
      board.setLayout(draft, TRAP_TYPES);
      drawnKey.current = key;
    }
    if (sealedLook && !board.sealed) board.showSealed();
    else if (!sealedLook && board.sealed) board.unseal();
  }, [board, draft, sealedLook, status]);

  useEffect(() => {
    if (board) board.reducedMotion = reducedMotion;
  }, [board, reducedMotion]);

  useEffect(() => {
    if (!board) return;
    board.observer = observer;
    // Turning the observer view on mid-seal cuts the seal to its end: commit it now.
    if (!board.sealing) finishSeal.current?.();
  }, [board, observer]);

  // Replay: rebuild after a resize (debounced to the end of a drag).
  useEffect(() => {
    if (!scene || view !== 'replay') return;
    let timer = 0;
    const off = scene.onLayout(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setLayoutGen((g) => g + 1), 150);
    });
    return () => {
      window.clearTimeout(timer);
      off();
    };
  }, [scene, view]);

  // Replay: the defender-perspective replay owns the scene. A rebuild resumes where it was.
  const liveRef = useRef<Live | null>(null);
  useEffect(() => {
    if (!scene || view !== 'replay' || !replayReport) return;
    const prev = liveRef.current;
    const resume = prev && prev.report === replayReport ? { time: prev.ctl.time, playing: prev.ctl.playing, done: prev.ctl.done } : null;
    let entry: Live;
    try {
      const input = replayInput(replayReport);
      const stage = createReplayStage(scene);
      stage.setup(input);
      const ctl = compileReplay(input, stage, { reducedMotion: reducedRef.current, audio: (name, cue) => sfx.play(name, cue) });
      entry = { report: replayReport, ctl, stage };
    } catch (err) {
      console.error('Squeakeasy: replay failed to compile', err);
      say('The replay could not be built', 'bad');
      setView('edit');
      return;
    }
    let gone = false;
    const kill = () => {
      if (gone) return;
      gone = true;
      entry.ctl.destroy();
      entry.stage.destroy();
    };
    ownerTeardown.current = kill;
    liveRef.current = entry;
    const { ctl } = entry;
    const offComplete = ctl.on('complete', () => setReplayDone(true));
    const offChange = ctl.on('change', () => setReplayDone(ctl.done));
    setLive(entry);
    if (resume && resume.time > 0) {
      ctl.seek(resume.time);
      if (resume.playing) ctl.play();
      setReplayDone(resume.done);
    } else {
      setReplayDone(false);
      ctl.play();
    }
    return () => {
      offComplete();
      offChange();
      kill();
      if (ownerTeardown.current === kill) ownerTeardown.current = null;
      setLive((cur) => (cur === entry ? null : cur));
    };
  }, [scene, view, replayReport, layoutGen, say]);

  useEffect(() => {
    if (view === 'edit') liveRef.current = null;
  }, [view]);

  // ---- actions ---------------------------------------------------------------
  const locked = status !== 'idle' || view !== 'edit';

  const edit = (next: Layout, sound: 'trapClick' | 'uiClick') => {
    sfx.play(sound);
    setDraft(next);
    setChip({ phase: 'none' });
    void setPhase('rig');
  };

  const onPick = (col: number, lane: number) => {
    if (!draft || locked) return;
    if (observer) {
      say(OBSERVER_TOAST);
      return;
    }
    if (draft[col] === lane) {
      // Tapping the placed trap of an edited layout is a no-op; give it a tick anyway.
      sfx.play('uiClick');
      return;
    }
    const next = [...draft];
    next[col] = lane as Lane;
    edit(next, col === GATE_COL ? 'uiClick' : 'trapClick');
  };

  const randomize = () => {
    if (!draft || locked) return;
    if (observer) {
      say(OBSERVER_TOAST);
      return;
    }
    edit(randomLayout(draft), 'uiClick');
  };

  const discard = () => {
    if (!current || locked) return;
    sfx.play('uiClick');
    setDraft([...current.lanes]);
    setChip({ phase: 'none' });
  };

  const pickSlot = (i: number) => {
    const s = deck[i];
    if (!s || locked || i === slot) return;
    sfx.play('uiClick');
    setSlot(i);
    setDraft([...s.lanes]);
    setChip({ phase: 'none' });
  };

  const encrypt = () => {
    if (!board || !draft || slot === null || !dirty || locked || busy || !state) return;
    if (fee && state.store < RERIG_FEE) {
      say(`Need ${RERIG_FEE} gold in your pantry`, 'bad');
      return;
    }
    sfx.play('uiClick');
    const gen = ++sealGen.current;
    const lanes = [...draft];
    const target = slot;
    setStatus('sealing');
    setChip({ phase: 'none' });

    let committed = false;
    const commit = () => {
      if (committed || gen !== sealGen.current) return;
      committed = true;
      finishSeal.current = null;
      setStatus('committing');
      void sealTx(target, lanes).then((r) => {
        if (gen !== sealGen.current) return;
        if (!r.ok) setChip({ phase: 'none' });
        setStatus('idle');
      });
    };
    finishSeal.current = commit;
    const tl = board.seal({
      reducedMotion,
      onChip: (from) => {
        if (gen !== sealGen.current) return;
        const r = stageRef.current?.querySelector('canvas')?.getBoundingClientRect();
        setChip({ phase: 'flying', from: { x: (r?.left ?? 0) + from.x, y: (r?.top ?? 0) + from.y } });
      },
    });
    void tl.then(commit);
  };

  const watch = () => {
    if (!report || status !== 'idle') return;
    sfx.play('uiClick');
    setReplayReport(report);
    setReplayDone(false);
    setView('replay');
    stageRef.current?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
  };

  const backToEditor = () => {
    sfx.play('uiClick');
    setView('edit');
    setReplayDone(false);
    // "Back to the editor" leaves with the replay: return focus to the report's "Watch the replay".
    requestAnimationFrame(() => {
      if (focusLost()) reportRef.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus();
    });
  };

  const simulate = async () => {
    sfx.play('uiClick');
    const r = await simulateIncomingRaid();
    if (r) reportRef.current?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'nearest' });
    // The button now reads "Shuttered" (disabled): take focus to the new report.
    requestAnimationFrame(() => {
      if (focusLost()) reportRef.current?.querySelector<HTMLElement>('[data-testid="report-card"]')?.focus({ preventScroll: true });
    });
  };

  const onStageKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (view !== 'replay' || e.target !== e.currentTarget) return;
    if (e.key === ' ' || e.code === 'Space') {
      e.preventDefault();
      live?.ctl.toggle();
    }
  };

  // Hover / focus preview on the board (desktop pointers and keyboard focus).
  const onPointerOver = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    board?.setHover(cellFromEvent(e.target));
  };
  const onPointerLeave = () => board?.setHover(null);

  // ---- chip shown in the panel -------------------------------------------------
  const shownChip: ChipState = chip.phase !== 'none' ? chip : sealedLook && status === 'idle' ? { phase: 'landed' } : { phase: 'none' };
  const chipHandle = observer ? storedHandle || draftHandle : draftHandle;
  const boardSealed = !!board && status === 'idle' && sealedLook;

  // ---- dev hook ------------------------------------------------------------------
  useEffect(() => {
    window.__squeakeasyBurrow = {
      ready: ready && board !== null && draft !== null,
      view,
      slot: slot ?? -1,
      draft,
      packed,
      dirty,
      sealed: boardSealed,
      sealing: status !== 'idle',
      chipLanded: shownChip.phase === 'landed',
      observer,
      controller: live?.ctl ?? null,
      replayDone,
      setObserver: (on) => useGame.getState().setObserver(on),
    };
  });
  useEffect(
    () => () => {
      delete window.__squeakeasyBurrow;
    },
    [],
  );

  // ---- render --------------------------------------------------------------------
  const replaying = view === 'replay';
  // Portrait editor: the stage is as tall as the whole burrow at full size (SPEC §8.2 "dig down").
  const portraitH = usePortraitStageHeight(stageRef, !replaying);
  // Focus follows the action when the button that started it disables itself: "Watch the replay" →
  // the replay stage (Space pauses there); "Encrypt & seal" → the packed-bits panel.
  useRescueFocus(stageRef, replaying);
  useRescueFocus(packedRef, status !== 'idle');
  // Phones: the report card sits below the tall editor; bring the replay box into view.
  useEffect(() => {
    if (!replaying || !window.matchMedia('(max-width: 759px)').matches) return;
    const raf = requestAnimationFrame(() => stageRef.current?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' }));
    return () => cancelAnimationFrame(raf);
  }, [replaying, reducedMotion]);
  const heading = observer ? 'What the chain sees' : sealedLook ? 'Sealed as euint16' : 'Your layout, packed';
  const emptyText =
    status === 'sealing' ? 'sealing…' : observer && !saved ? 'nothing on chain yet' : saved ? 'changes not sealed' : 'not sealed yet';

  const lede = replaying
    ? `${replayReport?.attacker ?? 'A rival'} raided you. Your traps are drawn as you rigged them; follow their crew lane by lane.`
    : observer
      ? 'Observer view: this is all the chain shows. Every cell is sealed, and only the handle is stored. Turn it off to edit.'
      : 'Six forks and the back door, four lanes each. Tap a cell to place that fork’s trap, or hide the vault behind one back door. Raiders meet your layouts in rotation, so what they learn goes stale.';

  const stageLabel = replaying
    ? 'Defense replay: the raiders’ path through your burrow'
    : observer
      ? 'Your burrow, observer view: every cell sealed'
      : sealedLook
        ? 'Your burrow, sealed'
        : 'Your burrow layout';

  return (
    <div className={styles.page}>
      <div className={styles.head}>
        <h1 className={styles.title}>My burrow</h1>
        <p className={styles.lede}>{lede}</p>
      </div>

      <div className={styles.cols}>
        <section className={styles.main} aria-label={replaying ? 'Defense replay' : 'Rig your burrow'}>
          {!replaying && state && slot !== null ? (
            <SlotTabs deck={deck} selected={slot} nextSlot={state.nextSlot} onSelect={pickSlot} disabled={locked} />
          ) : null}

          <div
            className={styles.stage}
            ref={stageRef}
            style={portraitH ? { height: portraitH + 6 } : undefined}
            data-testid="burrow-stage"
            data-view={view}
            tabIndex={replaying ? 0 : undefined}
            role={replaying ? 'group' : undefined}
            aria-roledescription={replaying ? 'replay' : undefined}
            aria-label={replaying ? 'Defense replay. Press Space to pause or play.' : undefined}
            onKeyDown={onStageKey}
            onPointerOver={onPointerOver}
            onPointerLeave={onPointerLeave}
            onFocus={(e) => board?.setHover(cellFromEvent(e.target))}
            onBlur={() => board?.setHover(null)}
          >
            <PixiStageLazy seed={5} className={styles.canvasHost} label={stageLabel} onScene={onScene} />
            {!replaying && board && draft ? (
              <CellGrid
                scene={scene}
                label="Burrow layout editor"
                onPick={onPick}
                describe={(col, lane) => {
                  if (observer) return 'sealed';
                  if (draft[col] !== lane) return null;
                  return col === GATE_COL ? 'vault here' : 'trap here';
                }}
                isPressed={(col, lane) => !observer && draft[col] === lane}
                disabled={locked}
              />
            ) : null}
            {!replaying && observer ? (
              <p className={styles.sealNote}>
                <PadlockIcon size={18} /> The chain sees only {storedHandle || 'nothing yet'}. Nobody can read it, not even us.
              </p>
            ) : null}
          </div>

          {replaying ? (
            <div className={styles.replayBar}>
              {live ? <ReplayControls controller={live.ctl} className={styles.replayControls} /> : <p className={styles.muted}>Loading the replay…</p>}
              <button type="button" className={styles.button} onClick={backToEditor}>
                Back to the editor
              </button>
            </div>
          ) : (
            <>
              <div className={styles.row}>
                <button type="button" className={styles.button} onClick={randomize} disabled={!draft || locked}>
                  Randomize
                </button>
                {saved && dirty ? (
                  <button type="button" className={styles.button} onClick={discard} disabled={locked}>
                    Discard changes
                  </button>
                ) : null}
                <button
                  type="button"
                  className={styles.primary}
                  onClick={encrypt}
                  disabled={!board || !dirty || locked || busy}
                  data-testid="encrypt-seal"
                >
                  <PadlockIcon size={20} />
                  {status === 'sealing' ? 'Sealing…' : status === 'committing' ? 'Sending…' : 'Encrypt & seal'}
                  {fee && dirty ? <span className={styles.fee}> · {RERIG_FEE} gold</span> : null}
                </button>
              </div>
              <p className={styles.muted} data-testid="rerig-note">
                {shuttersDown && state
                  ? `Shutters down for ${durationLabel(state.shieldUntil - state.now)}: re-rigging is free and nobody can raid you.`
                  : `Re-rigging a sealed layout costs ${RERIG_FEE} gold. It is free while your shutters are down after a raid.`}
              </p>
            </>
          )}

          {replaying && live ? (
            <div className={styles.replayBelow}>
              <ReplayLog controller={live.ctl} />
              {replayDone ? <ResultCard plan={live.ctl.plan} /> : null}
            </div>
          ) : null}

          <div ref={reportRef}>
            {report ? (
              <ReportCard report={report} observer={observer} watching={replaying && replayReport === report} disabled={status !== 'idle'} onWatch={watch} />
            ) : null}
          </div>
        </section>

        <aside className={styles.side}>
          {draft && packed !== null ? (
            <PackedBitsPanel
              ref={packedRef}
              packed={packed}
              handle={chipHandle}
              heading={heading}
              description={
                <>
                  Seven 2-bit lane choices pack into one <code>euint16</code>. Every value is a valid layout, so the contract needs no
                  validation.
                </>
              }
              observer={observer}
              chip={observer && !saved ? { phase: 'none' } : shownChip}
              onChipLanded={() => setChip((c) => (c.phase === 'flying' ? { phase: 'landed' } : c))}
              emptyText={emptyText}
              note={sealedLook ? 'Only you can read this; the chain stores the handle.' : null}
              observerNote={saved ? 'The packed value is encrypted. Observers see only the handle.' : 'This slot is empty on chain: it auto-fills when it defends.'}
              reducedMotion={reducedMotion}
            />
          ) : null}

          {state ? <BankPanel state={state} observer={observer} busy={busy} /> : null}

          <section className={styles.card} aria-labelledby="test-heading">
            <h2 id="test-heading" className={styles.cardTitle}>
              Test your defence
            </h2>
            <p className={styles.muted}>Rivals raid while you are away. Sleep 8 hours from the top bar, or trigger a raid now.</p>
            <button
              type="button"
              className={styles.button}
              onClick={() => void simulate()}
              disabled={!state || shuttersDown || busy || replaying}
            >
              {shuttersDown ? 'Shuttered' : 'Simulate an incoming raid'}
            </button>
          </section>
        </aside>
      </div>
    </div>
  );
}
