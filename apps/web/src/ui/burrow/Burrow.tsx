'use client';
// /burrow, "My burrow" (SPEC §6): rig a layout slot on the tunnel scene, seal it (§9.3), bank
// gold, and watch the last defense report as a defender-perspective replay (§9.2). One Pixi
// Application: the scene hosts either the EditBoard or the replay stage, never both.
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactElement } from 'react';
import { COLUMNS, LANES, RERIG_FEE, packColumns, type Lane, type Layout } from '@squeakeasy/rules';
import { manifestOf } from '@squeakeasy/rules/v2';
import { durationLabel, type DefenseReport } from '@/client';
import { fakeHandle, shortHandle } from '@/client/handles';
import { lanesOf, layoutFromLanes, sameLayout } from '@/client/layouts';
import { trapTypeFor, type TrapType } from '@/art/Trap';
import { replayAudio, resultTrack, useMusic } from '@/audio/music';
import { sfx } from '@/audio/sfx';
import { compileReplay } from '@/replay/compile';
import type { ReplayController } from '@/replay/ReplayController';
import type { ReplayStage } from '@/replay/stage';
import { defenderReplayInput } from '@/replay/inputs';
import type { ReplayInput } from '@/replay/types';
import { EditBoard } from '@/scene/editBoard';
import { GATE_COL } from '@/scene/layout';
import { createReplayStage } from '@/scene/replayStage';
import type { TunnelScene } from '@/scene/TunnelScene';
import { selectReducedMotion, useGame, useGameReady } from '@/store/useGame';
import { InfoIcon, PadlockIcon } from '@/ui/icons';
import { HudButton, HudPanel, HudTile, IconButton, InfoTip, LoadingMice, shake } from '@/ui/kit';
import { ReplayControls } from '@/ui/replay/ReplayControls';
import { ReplayLog } from '@/ui/replay/ReplayLog';
import { CellGrid } from '@/ui/scene/CellGrid';
import { PackedBitsPanel, type ChipState } from '@/ui/seal/PackedBitsPanel';
import { BankPanel } from './BankPanel';
import { ReportCard } from './ReportCard';
import { ResultSplash } from './ResultSplash';
import StageLazy from './StageLazy';
import { SlotTabs } from './SlotTabs';
import styles from './burrow.module.css';
import { usePortraitStageHeight } from '@/ui/scene/usePortraitStageHeight';
import { focusLost, useRescueFocus } from '@/ui/common/useRescueFocus';
import { useClientCap } from '@/ui/chain/useClientCap';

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
/** The wide HUD layout (fixed stage + right rail); below it, phones/tablets get the ops bottom sheet. Keep in sync with burrow.module.css. */
const WIDE_MQ = '(min-width: 1100px) and (min-aspect-ratio: 1/1)';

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
  return defenderReplayInput(r, { id: OWNER, name: 'you' });
}

/**
 * P4 foundation: this editor still places one trap lane per fork (v1 `Layout` = 7 lanes), and seals
 * it as one spike per fork with its manifest. The piece palette replaces this in the /burrow piece.
 */
function sealable(lanes: readonly Lane[]) {
  const layout = layoutFromLanes(lanes);
  return { layout, manifest: manifestOf(layout) };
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
  // The mock and the local chain can stage a raid on you; Sepolia can't (real rivals only).
  const canSimulate = useClientCap('simulateIncomingRaid');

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
  /** Phones: the ops bottom sheet (seal, bank, report, defence test) is pulled up. */
  const [sheetOpen, setSheetOpen] = useState(false);
  /** The "How to rig" briefing popover. */
  const [briefOpen, setBriefOpen] = useState(false);
  /** Bumped per landed seal: replays the "sealed" bloom + stamp (keyed). 0 = none showing. */
  const [sealFx, setSealFx] = useState(0);

  const stageRef = useRef<HTMLDivElement>(null);
  const reportRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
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
  const dirty = !!current && !!draft && (!saved || !sameLayout(layoutFromLanes(draft), current.layout));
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
    const firstSlot = state.deck[first];
    setDraft(firstSlot ? lanesOf(firstSlot.layout) : []);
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
      const ctl = compileReplay(input, stage, { reducedMotion: reducedRef.current, audio: replayAudio });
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
    setDraft(lanesOf(current.layout));
    setChip({ phase: 'none' });
  };

  const pickSlot = (i: number) => {
    const s = deck[i];
    if (!s || locked || i === slot) return;
    sfx.play('uiClick');
    setSlot(i);
    setDraft(lanesOf(s.layout));
    setChip({ phase: 'none' });
  };

  const encrypt = () => {
    if (!board || !draft || slot === null || !dirty || locked || busy || !state) return;
    if (fee && state.store < RERIG_FEE) {
      say(`Need ${RERIG_FEE} gold in your pantry`, 'bad');
      return;
    }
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
      const rig = sealable(lanes);
      void sealTx(target, rig.layout, rig.manifest).then((r) => {
        if (gen !== sealGen.current) return;
        if (!r.ok) setChip({ phase: 'none' });
        else celebrateSeal();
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
        // Phones: pull the ops sheet up so the handle chip lands in view.
        if (!window.matchMedia(WIDE_MQ).matches) setSheetOpen(true);
      },
    });
    void tl.then(commit);
  };

  /** A landed seal: a cipher bloom + "Sealed" stamp over the board and a jolt (SPEC §9.3 finale). */
  const celebrateSeal = () => {
    setSealFx((n) => n + 1);
    shake(undefined, 7);
  };

  const watch = () => {
    if (!report || status !== 'idle') return;
    setReplayReport(report);
    setReplayDone(false);
    setView('replay');
    setSheetOpen(false);
    setBriefOpen(false);
    // The cinematic replay is a fixed screen: start it from the top of the page (phones scroll).
    window.scrollTo({ top: 0 });
  };

  const backToEditor = () => {
    setView('edit');
    setReplayDone(false);
    // "Back to the editor" leaves with the replay: return focus to the report's "Watch the replay".
    requestAnimationFrame(() => {
      if (focusLost()) reportRef.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus();
    });
  };

  const simulate = async () => {
    const r = await simulateIncomingRaid();
    if (r) {
      // The report slams in: a jolt, and phones pull the ops sheet up to show it.
      shake(undefined, 10);
      if (!window.matchMedia(WIDE_MQ).matches) setSheetOpen(true);
      requestAnimationFrame(() => reportRef.current?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' }));
    }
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
  // The defense replay chases; at the end, the defender won if the vault held.
  useMusic(!replaying || !replayReport ? null : replayDone ? resultTrack(!replayReport.outcome.vaulted) : 'chase');
  // Focus follows the action when the button that started it disables itself: "Watch the replay" →
  // the replay stage (Space pauses there); "Encrypt & seal" → the packed-bits panel.
  useRescueFocus(stageRef, replaying);
  useRescueFocus(packedRef, status !== 'idle');
  // The seal stamp clears itself after its moment (reduced motion shows it still, then removes it).
  useEffect(() => {
    if (!sealFx) return;
    const t = window.setTimeout(() => setSealFx(0), 1700);
    return () => window.clearTimeout(t);
  }, [sealFx]);
  // Escape folds the ops sheet (phones) and the briefing back down.
  useEffect(() => {
    if (!sheetOpen && !briefOpen) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setSheetOpen(false);
      setBriefOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheetOpen, briefOpen]);

  const heading = observer ? 'What rivals see' : sealedLook ? 'Burrow sealed' : 'Your layout';
  const emptyText =
    status === 'sealing' ? 'sealing…' : observer && !saved ? 'nothing sealed yet' : saved ? 'changes not sealed' : 'not sealed yet';

  const brief =
    'Six forks and the back door, four lanes each. Tap a cell to place that fork’s trap, or hide the vault behind one back door. Raiders meet your layouts in rotation, so what they learn goes stale.';
  const replayLine = `${replayReport?.attacker ?? 'A rival'} raided you. Your traps are drawn as you rigged them; follow their crew lane by lane.`;

  const stageLabel = replaying
    ? 'Defense replay: the raiders’ path through your burrow'
    : observer
      ? 'Your burrow, observer view: every cell sealed'
      : sealedLook
        ? 'Your burrow, sealed'
        : 'Your burrow layout';

  const sealLoading = status === 'sealing' ? 'Sealing…' : status === 'committing' ? 'Sending…' : false;
  const sealSub =
    fee && dirty ? `Re-rig · ${RERIG_FEE} gold` : sealedLook ? 'Traps hidden' : observer ? 'Observer view' : 'Hide your traps';

  return (
    <div
      className={styles.screen}
      data-view={view}
      data-status={status}
      data-sheet={sheetOpen ? 'open' : 'closed'}
      data-observer={observer ? 'true' : undefined}
    >
      {/* ---- squad bar: layout slots ---- */}
      <div className={styles.squad} inert={replaying}>
        {state && slot !== null ? (
          <SlotTabs deck={deck} selected={slot} nextSlot={state.nextSlot} onSelect={pickSlot} disabled={locked} />
        ) : null}
      </div>

      {/* ---- tools: randomize / discard / briefing ---- */}
      <div className={styles.tools} inert={replaying}>
        <HudButton variant="ink" size="md" icon={<DiceIcon />} sound={false} onClick={randomize} disabled={!draft || locked}>
          Randomize
        </HudButton>
        {saved && dirty ? (
          <HudButton variant="paper" size="md" icon={<UndoIcon />} sound="back" onClick={discard} disabled={locked}>
            Discard changes
          </HudButton>
        ) : null}
        <div className={styles.briefWrap}>
          <IconButton
            label="How to rig"
            icon={<InfoIcon />}
            variant="ink"
            size="md"
            tipSide="top"
            aria-expanded={briefOpen}
            aria-controls="burrow-brief"
            onClick={() => setBriefOpen((o) => !o)}
          />
          <p id="burrow-brief" className={styles.brief} hidden={!briefOpen}>
            {brief}
          </p>
        </div>
        <p className={styles.note} data-testid="rerig-note">
          {shuttersDown && state
            ? `Shutters down for ${durationLabel(state.shieldUntil - state.now)}: re-rigging is free and nobody can raid you.`
            : `Re-rigging a sealed layout costs ${RERIG_FEE} gold. It is free while your shutters are down after a raid.`}
        </p>
      </div>

      {/* ---- the stage: the whole screen ---- */}
      <section className={styles.stageWrap} aria-label={replaying ? 'Defense replay' : 'Rig your burrow'}>
        <div className={styles.letterTop} aria-hidden={!replaying}>
          {replaying ? (
            <div className={styles.letterCaption}>
              <span className={styles.recDot} aria-hidden />
              <span className={styles.letterKicker}>Defense replay</span>
              <p className={styles.letterLine}>{replayLine}</p>
            </div>
          ) : null}
        </div>
        <div
          className={styles.stage}
          ref={stageRef}
          style={portraitH ? { height: portraitH } : undefined}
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
          <StageLazy seed={5} className={styles.canvasHost} label={stageLabel} onScene={onScene} />
          {!scene ? (
            <div className={styles.stageLoading}>
              <LoadingMice label="Digging out your burrow" size={150} live />
            </div>
          ) : null}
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
          {status === 'sealing' ? <span className={styles.sealScan} aria-hidden /> : null}
          {sealFx ? (
            <span key={sealFx} className={styles.sealFx} aria-hidden>
              <span className={styles.sealBloom} />
              <span className={styles.sealStamp}>
                <span className={styles.sealInk}>
                  <PadlockIcon size={34} /> Sealed
                </span>
              </span>
            </span>
          ) : null}
          {!replaying && observer ? (
            <p className={styles.sealNote}>
              <PadlockIcon size={18} /> Observer view: this is all a rival can see of your burrow.
              <InfoTip label="What the chain stores">
                The chain stores only the encrypted handle {storedHandle ? <code>{storedHandle}</code> : '(nothing yet)'}. Only your
                wallet can decrypt it.
              </InfoTip>
            </p>
          ) : null}
          {replaying ? <span className={styles.cut} aria-hidden /> : null}
          {replaying && live && replayDone ? <ResultSplash plan={live.ctl.plan} /> : null}
        </div>
        <div className={styles.letterBottom}>
          {replaying ? (
            <div className={styles.transport}>
              {live ? (
                <>
                  <ReplayLog controller={live.ctl} maxLines={2} className={styles.subs} />
                  <ReplayControls controller={live.ctl} className={styles.replayControls} />
                </>
              ) : (
                <p className={styles.loadingLine}>Loading the replay…</p>
              )}
              <HudButton variant="paper" size="md" sound="back" onClick={backToEditor} className={styles.backBtn}>
                Back to the editor
              </HudButton>
            </div>
          ) : null}
        </div>
      </section>


      {/* ---- the big seal button (bottom right; phones: a fixed dock) ---- */}
      <div className={styles.dock} inert={replaying}>
        <div className={styles.sealSlot} data-ready={dirty && !locked && !busy && !!board ? 'true' : undefined}>
          <HudTile
            variant="play"
            size="md"
            label="Seal burrow"
            sub={sealSub}
            icon={<PadlockIcon size={40} />}
            art={<PadlockIcon size={180} />}
            onClick={encrypt}
            disabled={!board || !dirty || locked || busy}
            loading={sealLoading}
            testId="encrypt-seal"
            className={styles.sealTile}
          />
        </div>
      </div>

      {/* ---- ops rail (desktop) / bottom sheet (phones) ---- */}
      {sheetOpen ? <div className={styles.scrim} aria-hidden onClick={() => setSheetOpen(false)} /> : null}
      <div
        className={styles.rail}
        ref={sheetRef}
        inert={replaying}
        onFocus={() => {
          // Keyboard users tabbing into the folded sheet: pull it up so focus stays visible.
          if (!sheetOpen && !window.matchMedia(WIDE_MQ).matches) setSheetOpen(true);
        }}
      >
        <button
          type="button"
          className={styles.handle}
          aria-expanded={sheetOpen}
          aria-controls="burrow-ops"
          onClick={() => setSheetOpen((o) => !o)}
        >
          <span className={styles.grip} aria-hidden />
          <span className={styles.handleText}>
            Burrow ops <small>seal · bank · defence{report ? ' · report' : ''}</small>
          </span>
          <svg className={styles.chev} width={22} height={22} viewBox="0 0 20 20" aria-hidden focusable={false}>
            <path d="M5 12.5 10 7.5l5 5" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <div className={styles.railScroll} id="burrow-ops">
          {draft && packed !== null ? (
            <PackedBitsPanel
              ref={packedRef}
              packed={packed}
              handle={chipHandle}
              heading={heading}
              description="Seal a layout and rivals can't see where your traps are. Your layouts take turns defending."
              info={
                <>
                  Your seven lane picks pack into one 16-bit number, 2 bits per fork, and are encrypted on your device as a{' '}
                  <code>euint16</code>. Every value is a valid layout, so the contract needs no validation. The seal is the
                  encrypted handle the chain stores.
                </>
              }
              observer={observer}
              chip={observer && !saved ? { phase: 'none' } : shownChip}
              onChipLanded={() => setChip((c) => (c.phase === 'flying' ? { phase: 'landed' } : c))}
              emptyText={emptyText}
              note={sealedLook ? 'Only you can read this.' : null}
              observerNote={
                saved
                  ? 'Rivals see only the seal, never your traps.'
                  : 'This slot is empty, so a random layout defends it.'
              }
              reducedMotion={reducedMotion}
              className={styles.packed}
            />
          ) : null}

          <div ref={reportRef} className={styles.reportSlot}>
            {report ? (
              <ReportCard
                key={report.at}
                report={report}
                observer={observer}
                watching={replaying && replayReport === report}
                disabled={status !== 'idle'}
                onWatch={watch}
              />
            ) : null}
          </div>

          {state ? <BankPanel state={state} observer={observer} busy={busy} enter={2} /> : null}

          {canSimulate ? (
            <HudPanel title="Test your defence" kicker="Drill" tone="glass" accent="ops" enter={3} className={styles.drill}>
              <p className={styles.fine}>Rivals raid while you are away. Sleep 8 hours from the top bar, or trigger a raid now.</p>
              <HudButton
                variant="ops"
                size="md"
                block
                icon={<SirenIcon />}
                onClick={() => void simulate()}
                disabled={!state || shuttersDown || busy || replaying}
              >
                {shuttersDown ? 'Shuttered' : 'Simulate an incoming raid'}
              </HudButton>
            </HudPanel>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** Two dice (Randomize): procedural, ink outline, currentColor pips. */
function DiceIcon(): ReactElement {
  return (
    <svg width={22} height={22} viewBox="0 0 24 24" aria-hidden focusable={false}>
      <rect
        x="2.5"
        y="7.5"
        width="12"
        height="12"
        rx="3"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        transform="rotate(-12 8.5 13.5)"
      />
      <rect
        x="10"
        y="3"
        width="11"
        height="11"
        rx="2.6"
        fill="currentColor"
        opacity="0.25"
        stroke="currentColor"
        strokeWidth="2.2"
        transform="rotate(10 15.5 8.5)"
      />
      <circle cx="6.4" cy="11.6" r="1.3" fill="currentColor" />
      <circle cx="10.4" cy="15.4" r="1.3" fill="currentColor" />
      <circle cx="15.5" cy="8.5" r="1.3" fill="currentColor" />
    </svg>
  );
}

/** Curved back arrow (Discard changes). */
function UndoIcon(): ReactElement {
  return (
    <svg width={20} height={20} viewBox="0 0 20 20" aria-hidden focusable={false}>
      <path d="M7.5 4.5 3.5 8.5l4 4" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 8.5h7.5a5 5 0 0 1 0 10H8" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

/** A beacon (Simulate an incoming raid): a lamp with two pulses. */
function SirenIcon(): ReactElement {
  return (
    <svg width={20} height={20} viewBox="0 0 20 20" aria-hidden focusable={false}>
      <path d="M5.5 15.5v-5a4.5 4.5 0 0 1 9 0v5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M3.5 16.5h13" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M2 6.5 3.5 7.5M18 6.5l-1.5 1M10 1.8V3.6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}
