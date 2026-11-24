'use client';
// /burrow, "My burrow" (SPEC §6, PIVOT §2.2–2.3): rig a layout slot with pieces from the rig kit on
// the tunnel scene, preview its public manifest, seal it (§9.3), bank gold, and watch the last
// defense report as a defender-perspective replay (§9.2). One Pixi Application: the scene hosts
// either the EditBoard or the replay stage, never both. Counts and budgets come from the rules.
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactElement } from 'react';
import { RERIG_FEE, type Lane } from '@squeakeasy/rules';
import { budgetOf, manifestOf, packLayout, type Layout, type Manifest } from '@squeakeasy/rules/v2';
import { durationLabel, type DefenseReport } from '@/client';
import { fakeHandle, shortHandle } from '@/client/handles';
import { cloneLayout, lanesOf, sameLayout } from '@/client/layouts';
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
import { ManifestPreview } from './editor/ManifestPreview';
import { RigKit } from './editor/RigKit';
import {
  cellNote,
  cellPressed,
  defaultTool,
  editSound,
  pendingCost,
  placeAt,
  randomDraft,
  sealProblem,
  validTool,
  wrapNotes,
  type EditorTool,
} from './editor/logic';
import { useWide, WIDE_MQ } from './editor/useWide';
import { BankPanel } from './BankPanel';
import { ReportCard } from './ReportCard';
import { SniffedNote } from './SniffedNote';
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
      /**
       * The draft's 7 lanes (rules v2 `lanesOf`: each fork's lane, 0 for a bare fork, then the vault),
       * kept in the v1 shape so lane-only specs still read it. The full draft is `layout`.
       */
      draft: Lane[] | null;
      /** The v2 draft: a piece (or nothing) per fork and the vault lane. */
      layout: Layout | null;
      /** `manifestOf(layout)`. */
      manifest: Manifest | null;
      /** Rig points the draft spends (`budgetOf`) and the budget (`PlayerState.rigBudget`). */
      budget: { used: number; total: number };
      /** The palette's pick. */
      tool: EditorTool;
      /** `manifestProblem(...)` for the draft: why it cannot be sealed, or null. */
      problem: string | null;
      /** The draft packed as the contract's euint32 (rules v2 `packLayout`). */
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

/** The owner's id for the defender replay. */
const OWNER = 'you';
const OBSERVER_TOAST = 'Observer view: the layout is sealed. Turn it off to edit.';

type View = 'edit' | 'replay';
/** idle → sealing (animation) → committing (the `rig` tx) → idle. */
type SealStatus = 'idle' | 'sealing' | 'committing';

interface Live {
  report: DefenseReport;
  ctl: ReplayController;
  stage: ReplayStage;
}

/** What the board last drew, as text (a redraw only when the draft really changed). */
const drawKey = (l: Layout) => `${l.forks.map((f) => `${f.kind}${f.lane}`).join(',')}|${l.vault}`;

function replayInput(r: DefenseReport): ReplayInput {
  return defenderReplayInput(r, { id: OWNER, name: 'you' });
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
  /** The rig kit's pick: a piece, or the empty tag. Falls back to a valid one if it gets locked. */
  const [pick, setPick] = useState<EditorTool>('spike');
  /** The fork column under the pointer / keyboard focus (budget preview), or null. */
  const [hoverCol, setHoverCol] = useState<number | null>(null);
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
  const dirty = !!current && !!draft && (!saved || !sameLayout(draft, current.layout));
  const sealedLook = !!current && saved && !dirty;
  const shuttersDown = !!state && state.now < state.shieldUntil;
  const fee = saved && !shuttersDown;
  const packed = useMemo(() => (draft ? packLayout(draft) : null), [draft]);
  // Rig kit: what may be placed, what the draft spends and what the pick would add (rules helpers).
  const unlocked = useMemo(() => state?.unlockedKinds ?? [], [state?.unlockedKinds]);
  const tool = state ? validTool(pick, unlocked) : pick;
  const kindsLevel = state?.levels.kinds ?? 0;
  const budgetLevel = state?.levels.budget ?? 0;
  const levels = useMemo(() => ({ kinds: kindsLevel, budget: budgetLevel }), [kindsLevel, budgetLevel]);
  const rigBudget = state?.rigBudget ?? 0;
  const manifest = useMemo(() => (draft ? manifestOf(draft) : null), [draft]);
  const used = manifest ? budgetOf(manifest) : 0;
  const pending = draft ? pendingCost(draft, tool, hoverCol) : 0;
  const problem = draft ? sealProblem(draft, levels) : null;
  const wraps = useMemo(() => (draft ? wrapNotes(draft) : []), [draft]);
  const wide = useWide();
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
    if (firstSlot) setDraft(cloneLayout(firstSlot.layout));
    setPick(defaultTool(state.unlockedKinds));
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
    const key = drawKey(draft);
    if (key !== drawnKey.current) {
      board.setPieces(draft);
      drawnKey.current = key;
    }
    if (sealedLook && !board.sealed) board.showSealed();
    else if (!sealedLook && board.sealed) board.unseal();
  }, [board, draft, sealedLook, status]);

  useEffect(() => {
    if (board) board.reducedMotion = reducedMotion;
  }, [board, reducedMotion]);

  // The hover ghost previews the rig kit's pick.
  useEffect(() => {
    board?.setTool(tool);
  }, [board, tool]);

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

  const edit = (next: Layout, sound: ReturnType<typeof editSound>) => {
    sfx.play(sound);
    setDraft(next);
    setChip({ phase: 'none' });
    void setPhase('rig');
  };

  /**
   * A tap (or Enter) on a cell: the picked piece takes that fork on that lane, the empty tag clears
   * it, the back door moves the vault. A locked piece or an over-budget edit is refused with a toast.
   */
  const onPick = (col: number, lane: number) => {
    if (!draft || locked || !state) return;
    if (observer) {
      say(OBSERVER_TOAST);
      return;
    }
    const r = placeAt(draft, col, lane, tool, { unlocked, budget: rigBudget });
    if (!r.ok) {
      sfx.play('lockRattle');
      say(r.message, 'bad');
      return;
    }
    if (!r.changed) {
      // Tapping what is already there is a no-op; give it a tick anyway.
      sfx.play('uiClick');
      return;
    }
    edit(r.layout, editSound(col, tool));
  };

  const choose = (t: EditorTool) => {
    sfx.play('uiClick');
    setPick(t);
  };

  const randomize = () => {
    if (!draft || locked) return;
    if (observer) {
      say(OBSERVER_TOAST);
      return;
    }
    edit(randomDraft(Math.random, levels, draft).layout, 'uiClick');
  };

  const discard = () => {
    if (!current || locked) return;
    setDraft(cloneLayout(current.layout));
    setChip({ phase: 'none' });
  };

  const pickSlot = (i: number) => {
    const s = deck[i];
    if (!s || locked || i === slot) return;
    sfx.play('uiClick');
    setSlot(i);
    setDraft(cloneLayout(s.layout));
    setChip({ phase: 'none' });
  };

  const encrypt = () => {
    if (!board || !draft || slot === null || !dirty || locked || busy || !state) return;
    if (problem) {
      say(problem, 'bad');
      return;
    }
    if (fee && state.store < RERIG_FEE) {
      say(`Need ${RERIG_FEE} gold in your pantry`, 'bad');
      return;
    }
    const gen = ++sealGen.current;
    const layout = cloneLayout(draft);
    const target = slot;
    setStatus('sealing');
    setChip({ phase: 'none' });

    let committed = false;
    const commit = () => {
      if (committed || gen !== sealGen.current) return;
      committed = true;
      finishSeal.current = null;
      setStatus('committing');
      void sealTx(target, layout, manifestOf(layout)).then((r) => {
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

  // Hover / focus preview on the board (desktop pointers and keyboard focus), and the budget preview.
  const hover = (cell: { col: number; lane: number } | null) => {
    board?.setHover(cell);
    setHoverCol(cell && cell.col < GATE_COL ? cell.col : null);
  };
  const onPointerOver = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    hover(cellFromEvent(e.target));
  };
  const onPointerLeave = () => hover(null);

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
      draft: draft ? lanesOf(draft) : null,
      layout: draft,
      manifest,
      budget: { used, total: rigBudget },
      tool,
      problem,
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
    'Six forks and the back door, four lanes each. Pick a piece from the rig kit, then tap a lane: one piece per fork, within your rig budget. Guards patrol their lane and the next. Hide the vault behind one back door. Rivals read your manifest, never where things are, and your layouts take turns defending.';
  const replayLine = `${replayReport?.attacker ?? 'A rival'} raided you. Your pieces are drawn as you rigged them; follow their crew lane by lane.`;

  const stageLabel = replaying
    ? 'Defense replay: the raiders’ path through your burrow'
    : observer
      ? 'Your burrow, observer view: every cell sealed'
      : sealedLook
        ? 'Your burrow, sealed'
        : 'Your burrow layout';

  const sealLoading = status === 'sealing' ? 'Sealing…' : status === 'committing' ? 'Sending…' : false;
  const sealSub =
    dirty && problem
      ? problem
      : fee && dirty
        ? `Re-rig · ${RERIG_FEE} gold`
        : sealedLook
          ? 'Pieces hidden'
          : observer
            ? 'Observer view'
            : 'Hide your pieces';
  const canSeal = !!board && dirty && !locked && !busy && !problem;

  const rigKit =
    state && draft ? (
      <RigKit
        tool={tool}
        unlocked={unlocked}
        onSelect={choose}
        used={used}
        total={rigBudget}
        pending={observer ? 0 : pending}
        wrapNotes={wraps}
        variant={wide ? 'rail' : 'strip'}
        className={wide ? styles.kitRail : undefined}
      />
    ) : null;
  const manifestPreview = manifest ? (
    <ManifestPreview manifest={manifest} used={used} total={rigBudget} problem={problem} observer={observer} className={styles.manifestSlip} />
  ) : null;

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

      {/* ---- the rig kit (phones and tablets: in the flow above the stage) ---- */}
      {!wide ? (
        <div className={styles.kitSlot} inert={replaying}>
          {rigKit}
        </div>
      ) : null}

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
          onFocus={(e) => hover(cellFromEvent(e.target))}
          onBlur={() => hover(null)}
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
              describe={(col, lane) => (observer ? 'sealed' : cellNote(draft, col, lane))}
              isPressed={(col, lane) => !observer && cellPressed(draft, col, lane)}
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
        <div className={styles.sealSlot} data-ready={canSeal ? 'true' : undefined}>
          <HudTile
            variant="play"
            size="md"
            label="Seal burrow"
            sub={sealSub}
            icon={<PadlockIcon size={40} />}
            art={<PadlockIcon size={180} />}
            onClick={encrypt}
            disabled={!canSeal}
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
            Burrow ops <small>manifest · seal · bank{report ? ' · report' : ''}</small>
          </span>
          <svg className={styles.chev} width={22} height={22} viewBox="0 0 20 20" aria-hidden focusable={false}>
            <path d="M5 12.5 10 7.5l5 5" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <div className={styles.railScroll} id="burrow-ops">
          {wide ? rigKit : null}
          {manifestPreview}
          {draft && packed !== null ? (
            <PackedBitsPanel
              ref={packedRef}
              packed={packed}
              handle={chipHandle}
              heading={heading}
              description="Seal a layout and rivals see its manifest, never where your pieces are."
              info={
                <>
                  Each fork packs into 5 bits (3 for the piece, 2 for its lane) and the back door into 2: one 32-bit number,
                  encrypted on your device as an <code>euint32</code>. The contract checks it against your public manifest
                  under encryption. The seal is the encrypted handle the chain stores.
                </>
              }
              observer={observer}
              chip={observer && !saved ? { phase: 'none' } : shownChip}
              onChipLanded={() => setChip((c) => (c.phase === 'flying' ? { phase: 'landed' } : c))}
              emptyText={emptyText}
              note={sealedLook ? 'Only you can read this.' : null}
              observerNote={
                saved
                  ? 'Rivals see only the seal and the manifest, never your pieces.'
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

          {state ? <SniffedNote sniffs={state.sniffsOnYou} /> : null}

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
