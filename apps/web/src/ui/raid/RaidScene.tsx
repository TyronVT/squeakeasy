'use client';
// The /raid tunnel scene (SPEC §6): one Pixi Application for the whole raid. Route mode shows
// the sealed `RouteBoard` with the CellGrid for picks; replay mode destroys the board and builds
// the replay stage on the same scene. Mount through `RaidSceneLazy` (Pixi is browser-only).
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactElement } from 'react';
import type { Manifest, RaidResult } from '@/client/GameClient';
import type { IntelDot } from '@/client/GameClient';
import { replayAudio } from '@/audio/music';
import { compileReplay } from '@/replay/compile';
import type { ReplayController } from '@/replay/ReplayController';
import type { ReplayStage } from '@/replay/stage';
import { raiderReplayInput } from '@/replay/inputs';
import type { ReplayInput } from '@/replay/types';
import PixiStageLazy from '@/scene/PixiStageLazy';
import { createReplayStage } from '@/scene/replayStage';
import { RouteBoard, type RoutePicks } from '@/scene/routeBoard';
import { NO_HINTS, type SniffHints } from '@/scene/sniffHints';
import type { TunnelScene } from '@/scene/TunnelScene';
import { CellGrid } from '@/ui/scene/CellGrid';
import styles from './raid.module.css';
import { usePortraitStageHeight } from '@/ui/scene/usePortraitStageHeight';
import { useRescueFocus } from '@/ui/common/useRescueFocus';

export interface RaidReplaySource {
  result: RaidResult;
  targetId: string;
  targetName: string;
  /** The target's public manifest at raid time (shown beside the replay; optional). */
  manifest?: Manifest;
}

export interface RaidSceneProps {
  seed: number;
  /** `route`: pick lanes. `running`: picks frozen while raid() runs. `replay`: play `replay`. */
  mode: 'route' | 'running' | 'replay';
  picks: RoutePicks;
  intel: readonly IntelDot[];
  /** The player's own sniff answers as board hints (scout marks, the vault tag). */
  hints?: SniffHints;
  onPick(col: number, lane: number): void;
  describe(col: number, lane: number): string | null;
  replay: RaidReplaySource | null;
  reducedMotion: boolean;
  /** The compiled replay (null while there is none, or after teardown). */
  onController(ctl: ReplayController | null): void;
  /** Group label for the scene box. */
  label: string;
}

interface Live {
  key: RaidResult;
  ctl: ReplayController;
  stage: ReplayStage;
}

/** The raider's replay input (SPEC §9.2): their route and decrypted outcome, never a layout. */
export function raiderInput(src: RaidReplaySource): ReplayInput {
  return raiderReplayInput(src.result, { id: src.targetId, name: src.targetName, manifest: src.manifest });
}

export default function RaidScene(props: RaidSceneProps): ReactElement {
  const { seed, mode, picks, intel, hints = NO_HINTS, onPick, describe, replay, reducedMotion, onController, label } = props;
  const [scene, setScene] = useState<TunnelScene | null>(null);
  const [board, setBoard] = useState<RouteBoard | null>(null);
  const [layoutGen, setLayoutGen] = useState(0);
  const boardRef = useRef<RouteBoard | null>(null);
  const liveRef = useRef<Live | null>(null);
  const onControllerRef = useRef(onController);
  useEffect(() => {
    onControllerRef.current = onController;
  }, [onController]);

  const isReplay = mode === 'replay' && replay !== null;
  // Portrait route picking: full-size cells, the page scrolls (SPEC §8.2). Replay: a fixed box
  // the follow camera scrolls.
  const stageRef = useRef<HTMLDivElement>(null);
  const portraitH = usePortraitStageHeight(stageRef, mode !== 'replay');
  // The stepper (which held focus) leaves as the replay starts: focus the stage, where Space pauses.
  useRescueFocus(stageRef, isReplay);

  const dropBoard = useCallback(() => {
    const b = boardRef.current;
    boardRef.current = null;
    b?.destroy();
  }, []);

  const dropReplay = useCallback(() => {
    const l = liveRef.current;
    liveRef.current = null;
    if (!l) return;
    l.ctl.destroy();
    l.stage.destroy();
  }, []);

  // PixiStage runs this cleanup right before it destroys the scene: nothing may outlive it.
  const onScene = useCallback(
    (s: TunnelScene) => {
      setScene(s);
      return () => {
        dropReplay();
        dropBoard();
        onControllerRef.current(null);
        setBoard(null);
        setScene((cur) => (cur === s ? null : cur));
      };
    },
    [dropBoard, dropReplay],
  );

  // Route board while picking (and while raid() runs).
  useEffect(() => {
    if (!scene || isReplay) return;
    let b: RouteBoard;
    try {
      b = new RouteBoard(scene);
    } catch (err) {
      console.error('Squeakeasy: route board failed', err);
      return;
    }
    boardRef.current = b;
    setBoard(b);
    return () => {
      if (boardRef.current === b) dropBoard();
      setBoard((cur) => (cur === b ? null : cur));
    };
  }, [scene, isReplay, dropBoard]);

  useEffect(() => {
    board?.setPicks(picks);
  }, [board, picks]);
  useEffect(() => {
    board?.setIntel(intel);
  }, [board, intel]);
  useEffect(() => {
    if (board) board.reducedMotion = reducedMotion;
  }, [board, reducedMotion]);
  useEffect(() => {
    board?.setHints(hints);
  }, [board, hints]);

  // Replays hold absolute coordinates: rebuild after a resize (debounced to the end of a drag).
  useEffect(() => {
    if (!scene || !isReplay) return;
    let timer = 0;
    const off = scene.onLayout(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setLayoutGen((g) => g + 1), 150);
    });
    return () => {
      window.clearTimeout(timer);
      off();
    };
  }, [scene, isReplay]);

  // stage → compile → play. A rebuild (resize, reduced motion) resumes at the same moment.
  useEffect(() => {
    if (!scene || !isReplay || !replay) return;
    const prev = liveRef.current;
    const resume = prev && prev.key === replay.result ? { time: prev.ctl.time, playing: prev.ctl.playing } : null;
    dropReplay();
    let entry: Live;
    try {
      const input = raiderInput(replay);
      const stage = createReplayStage(scene);
      stage.setup(input);
      const ctl = compileReplay(input, stage, { reducedMotion, audio: replayAudio });
      entry = { key: replay.result, ctl, stage };
    } catch (err) {
      console.error('Squeakeasy: replay failed to compile', err);
      onControllerRef.current(null);
      return;
    }
    liveRef.current = entry;
    if (resume && resume.time > 0) {
      // Forward seeks fire events so internal calls (vault loot etc.) render.
      entry.ctl.seek(resume.time);
      if (resume.playing) entry.ctl.play();
    } else {
      entry.ctl.play();
    }
    onControllerRef.current(entry.ctl);
  }, [scene, isReplay, replay, reducedMotion, layoutGen, dropReplay]);

  // Leaving replay mode (or unmounting): kill the replay.
  useEffect(() => {
    if (isReplay) return;
    dropReplay();
  }, [isReplay, dropReplay]);

  const onStageKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!isReplay || e.target !== e.currentTarget) return;
    if (e.key === ' ' || e.code === 'Space') {
      e.preventDefault();
      liveRef.current?.ctl.toggle();
    }
  };

  return (
    <div
      ref={stageRef}
      style={portraitH ? { height: portraitH + 6 } : undefined}
      className={`${styles.stage} ${isReplay ? styles.stageReplay : ''}`}
      tabIndex={isReplay ? 0 : undefined}
      role="group"
      aria-label={isReplay ? `${label}. Press Space to pause or play.` : label}
      onKeyDown={onStageKey}
      data-testid="raid-stage"
      data-mode={mode}
    >
      <PixiStageLazy
        seed={seed}
        className={styles.canvasHost}
        label={isReplay ? "Raid replay: your crew's path through the burrow" : 'The sealed burrow: every lane is hidden'}
        onScene={onScene}
      />
      {!isReplay && (
        <CellGrid
          scene={board ? scene : null}
          label="Pick one lane per fork, then a back door"
          onPick={onPick}
          describe={describe}
          isPressed={(col, lane) => picks[col] === lane}
          disabled={mode !== 'route'}
        />
      )}
    </div>
  );
}
