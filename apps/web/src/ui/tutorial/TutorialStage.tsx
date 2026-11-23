'use client';
// The tutorial's one Pixi scene. Like /raid and /burrow it hosts one owner at a time, but here the
// owner changes as the lesson moves on: the rival's sealed board (route picks), the raider replay,
// your own burrow (EditBoard: rig, seal, raider's eye), then the defense replay. One Application
// for the whole tutorial, so the art kit bakes once. Mount through `TutorialStageLazy`.
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactElement } from 'react';
import { GATE, type Lane, type Layout } from '@squeakeasy/rules';
import type { DefenseReport, RaidResult } from '@/client/GameClient';
import { trapTypeFor, type TrapType } from '@/art/Trap';
import { sfx } from '@/audio/sfx';
import { compileReplay } from '@/replay/compile';
import type { ReplayController } from '@/replay/ReplayController';
import type { ReplayStage } from '@/replay/stage';
import type { ReplayInput } from '@/replay/types';
import { EditBoard } from '@/scene/editBoard';
import { cellRect } from '@/scene/layout';
import PixiStage from '@/scene/PixiStage';
import { createReplayStage } from '@/scene/replayStage';
import { RouteBoard, type RoutePicks } from '@/scene/routeBoard';
import type { TunnelScene } from '@/scene/TunnelScene';
import { RIVAL } from '@/tutorial/sandbox';
import type { StageView } from '@/tutorial/script';
import { CellGrid } from '@/ui/scene/CellGrid';
import { usePortraitStageHeight } from '@/ui/scene/usePortraitStageHeight';
import styles from './tutorial.module.css';

const OWNER = 'you';
const OWN_TRAPS: TrapType[] = Array.from({ length: GATE }, (_, j) => trapTypeFor(OWNER, j));
const NYX_TRAPS: TrapType[] = Array.from({ length: GATE }, (_, j) => trapTypeFor(RIVAL.id, j));

export interface TutorialStageProps {
  view: StageView;
  picks: RoutePicks;
  raid: RaidResult | null;
  draft: readonly (Lane | null)[];
  defense: DefenseReport | null;
  /** Bump to play the seal on your burrow; `onSealed` fires when it lands. */
  sealKey: number;
  onSealed(): void;
  /** Raider's eye (chain observer view) on your burrow. */
  observer: boolean;
  /** Cells take taps (route picks or rigging). */
  interactive: boolean;
  onPick(col: number, lane: number): void;
  reducedMotion: boolean;
  onController(ctl: ReplayController | null): void;
  /** Mark one cell with a DOM box (`data-tut="fog-cell"`) the coach can spotlight. */
  markCell?: { col: number; lane: number } | null;
}

type Owner =
  | { kind: 'route'; board: RouteBoard }
  | { kind: 'edit'; board: EditBoard }
  | { kind: 'replay'; ctl: ReplayController; stage: ReplayStage };

function raiderInput(r: RaidResult): ReplayInput {
  return {
    perspective: 'raider',
    route: r.route,
    outcome: r.outcome,
    attackerName: 'you',
    defenderName: RIVAL.name,
    trapTypes: NYX_TRAPS,
  };
}

function defenderInput(r: DefenseReport): ReplayInput {
  return {
    perspective: 'defender',
    layout: r.layout as Layout,
    route: r.route,
    outcome: r.outcome,
    attackerName: r.attacker,
    defenderName: 'you',
    trapTypes: OWN_TRAPS,
  };
}

export default function TutorialStage(props: TutorialStageProps): ReactElement {
  const { view, picks, raid, draft, defense, sealKey, observer, interactive, onPick, reducedMotion, markCell = null } = props;
  const [scene, setScene] = useState<TunnelScene | null>(null);
  const [owner, setOwner] = useState<Owner | null>(null);
  const [layoutGen, setLayoutGen] = useState(0);
  const ownerRef = useRef<Owner | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const reducedRef = useRef(reducedMotion);
  const cbs = useRef({ onSealed: props.onSealed, onController: props.onController });
  useEffect(() => {
    reducedRef.current = reducedMotion;
    cbs.current = { onSealed: props.onSealed, onController: props.onController };
  });

  const replaying = view === 'raidReplay' || view === 'defenseReplay';
  const portraitH = usePortraitStageHeight(stageRef, !replaying);

  const drop = useCallback(() => {
    const o = ownerRef.current;
    ownerRef.current = null;
    if (!o) return;
    if (o.kind === 'replay') {
      o.ctl.destroy();
      o.stage.destroy();
      cbs.current.onController(null);
    } else {
      o.board.destroy();
    }
  }, []);

  const onScene = useCallback(
    (s: TunnelScene) => {
      setScene(s);
      return () => {
        drop();
        setOwner(null);
        setScene((cur) => (cur === s ? null : cur));
      };
    },
    [drop],
  );

  // Replays hold absolute coordinates: rebuild after a resize (debounced).
  useEffect(() => {
    if (!scene || !replaying) return;
    let timer = 0;
    const off = scene.onLayout(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setLayoutGen((g) => g + 1), 150);
    });
    return () => {
      window.clearTimeout(timer);
      off();
    };
  }, [scene, replaying]);

  // The owner of the scene follows the view.
  const replaySource = view === 'raidReplay' ? raid : view === 'defenseReplay' ? defense : null;
  useEffect(() => {
    if (!scene) return;
    let next: Owner | null = null;
    try {
      if (view === 'route') {
        next = { kind: 'route', board: new RouteBoard(scene) };
      } else if (view === 'edit') {
        scene.cameraFit = true;
        const board = new EditBoard(scene);
        board.reducedMotion = reducedRef.current;
        next = { kind: 'edit', board };
      } else if (replaySource) {
        const input = view === 'raidReplay' ? raiderInput(replaySource as RaidResult) : defenderInput(replaySource as DefenseReport);
        const stage = createReplayStage(scene);
        stage.setup(input);
        const ctl = compileReplay(input, stage, { reducedMotion: reducedRef.current, audio: (name, cue) => sfx.play(name, cue) });
        next = { kind: 'replay', ctl, stage };
      }
    } catch (err) {
      console.error('Squeakeasy: tutorial stage failed', err);
    }
    ownerRef.current = next;
    setOwner(next);
    if (next?.kind === 'replay') {
      next.ctl.play();
      cbs.current.onController(next.ctl);
    }
    return () => {
      if (ownerRef.current === next) drop();
      setOwner((cur) => (cur === next ? null : cur));
    };
    // layoutGen: rebuild replays after a resize (they restart; the tutorial's replays are short).
  }, [scene, view, replaySource, layoutGen, drop]);

  // ---- route board ----------------------------------------------------------------
  const routeBoard = owner?.kind === 'route' ? owner.board : null;
  useEffect(() => {
    routeBoard?.setPicks(picks);
  }, [routeBoard, picks]);

  // ---- edit board -----------------------------------------------------------------
  const editBoard = owner?.kind === 'edit' ? owner.board : null;
  const sealedFor = useRef(0);
  useEffect(() => {
    if (!editBoard || editBoard.sealing) return;
    editBoard.setLayout(draft, OWN_TRAPS);
    // A re-mounted board (resize to/from portrait) keeps the sealed look once sealed.
    if (sealedFor.current > 0 && !editBoard.sealed) editBoard.showSealed();
  }, [editBoard, draft]);

  useEffect(() => {
    if (!editBoard || sealKey === 0 || sealedFor.current === sealKey) return;
    sealedFor.current = sealKey;
    const tl = editBoard.seal({ reducedMotion: reducedRef.current });
    let live = true;
    void tl.then(() => {
      if (live) cbs.current.onSealed();
    });
    return () => {
      live = false;
    };
  }, [editBoard, sealKey]);

  useEffect(() => {
    if (editBoard) editBoard.observer = observer;
  }, [editBoard, observer]);

  useEffect(() => {
    if (editBoard) editBoard.reducedMotion = reducedMotion;
    if (routeBoard) routeBoard.reducedMotion = reducedMotion;
  }, [editBoard, routeBoard, reducedMotion]);

  const describe = useCallback(
    (col: number, lane: number) => {
      if (view === 'route') return picks[col] === lane ? 'your pick' : null;
      if (draft[col] !== lane) return null;
      return col === GATE ? 'your vault' : 'your trap';
    },
    [view, picks, draft],
  );

  const onStageKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (owner?.kind !== 'replay' || e.target !== e.currentTarget) return;
    if (e.key === ' ' || e.code === 'Space') {
      e.preventDefault();
      owner.ctl.toggle();
    }
  };

  // The marked cell's box, in stage px, following the camera (the replay outro moves it).
  const [mark, setMark] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const markCol = markCell?.col ?? -1;
  const markLane = markCell?.lane ?? -1;
  useEffect(() => {
    if (!scene || markCol < 0) {
      setMark(null);
      return;
    }
    let raf = 0;
    let last = '';
    const tick = () => {
      const l = scene.layout;
      if (l) {
        const r = cellRect(l, markCol, markLane);
        const k = scene.cameraRig.scale.x;
        const box = { x: scene.cameraRig.x + r.x * k, y: scene.cameraRig.y + r.y * k, w: r.w * k, h: r.h * k };
        const key = `${Math.round(box.x)}:${Math.round(box.y)}:${Math.round(box.w)}`;
        if (key !== last) {
          last = key;
          setMark(box);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [scene, markCol, markLane]);

  const board = view === 'route' || view === 'edit';
  const gridLabel = view === 'route' ? `Pick one lane per fork in ${RIVAL.name}'s burrow, then a back door` : 'Your burrow: one trap per fork, the vault behind one back door';

  return (
    <div
      ref={stageRef}
      className={`${styles.stage} ${replaying ? styles.stageReplay : ''}`}
      style={portraitH ? { height: portraitH + 6 } : undefined}
      tabIndex={replaying ? 0 : undefined}
      role="group"
      aria-label={replaying ? 'Raid replay. Press Space to pause or play.' : gridLabel}
      onKeyDown={onStageKey}
      data-testid="tutorial-stage"
      data-view={view}
    >
      {/* One seed for the whole tutorial: a new seed rebuilds the Application and re-bakes the art kit. */}
      <PixiStage seed={4242} className={styles.canvasHost} label={gridLabel} onScene={onScene} />
      {mark && <span className={styles.mark} style={{ left: mark.x, top: mark.y, width: mark.w, height: mark.h }} data-tut="fog-cell" aria-hidden />}
      {board && (
        <CellGrid
          scene={owner ? scene : null}
          label={gridLabel}
          onPick={onPick}
          describe={describe}
          isPressed={(col, lane) => (view === 'route' ? picks[col] === lane : draft[col] === lane)}
          disabled={!interactive}
        />
      )}
    </div>
  );
}
