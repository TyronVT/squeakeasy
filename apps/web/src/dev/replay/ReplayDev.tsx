'use client';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactElement } from 'react';
import PixiStageLazy from '@/scene/PixiStageLazy';
import { createReplayStage, TunnelReplayStage } from '@/scene/replayStage';
import type { TunnelScene } from '@/scene/TunnelScene';
import { compileReplay } from '@/replay/compile';
import type { ReplayController } from '@/replay/ReplayController';
import type { ReplayStage } from '@/replay/stage';
import { SCENARIOS, scenarioById } from '@/replay/scenarios';
import { sfx } from '@/audio/sfx';
import { SoundControls } from '@/ui/audio/SoundControls';
import { ReplayControls } from '@/ui/replay/ReplayControls';
import { ReplayLog } from '@/ui/replay/ReplayLog';
import { ResultCard } from '@/ui/replay/ResultCard';
import styles from './ReplayDev.module.css';

declare global {
  interface Window {
    __squeakeasyReplay?: {
      /** A controller is compiled for `scenario` and has been told to play. */
      ready: boolean;
      scenario: string;
      controller: ReplayController | null;
      error: string | null;
      /** How many times the replay was rebuilt (scenario, reduced motion or resize). */
      builds: number;
      /** What the stage built for this scenario (P4 replay v2 checks). */
      built: () => { traps: number; hazards: number; guards: number; bursts: number; gears: number } | null;
      /** Camera pose and world size (M6 follow camera checks). */
      camera: () => { x: number; y: number; scale: number; worldHeight: number; viewportHeight: number; following: boolean } | null;
    };
  }
}

interface Live {
  scenario: string;
  ctl: ReplayController;
  stage: ReplayStage;
}

const FIRST = SCENARIOS[0]!.id;

/** /dev/replay: every mock raid through the real replay engine, with the DOM controls. */
export default function ReplayDev(): ReactElement {
  const [scenarioId, setScenarioId] = useState(FIRST);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [scene, setScene] = useState<TunnelScene | null>(null);
  /** Bumped when the scene re-lays out: squad and camera tweens hold absolute coordinates. */
  const [layoutGen, setLayoutGen] = useState(0);
  const builds = useRef(0);
  const [live, setLive] = useState<Live | null>(null);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const liveRef = useRef<Live | null>(null);

  const scenario = scenarioById(scenarioId) ?? SCENARIOS[0]!;

  useEffect(() => {
    setReducedMotion(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }, []);

  // Rebuild the replay after a resize (debounced to the end of a drag).
  useEffect(() => {
    if (!scene) return;
    let timer = 0;
    const off = scene.onLayout(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setLayoutGen((g) => g + 1), 150);
    });
    return () => {
      window.clearTimeout(timer);
      off();
    };
  }, [scene]);

  /** Kill the timeline (and the stage, if it can be torn down) synchronously. Idempotent. */
  const teardown = useCallback(() => {
    const l = liveRef.current;
    liveRef.current = null;
    if (!l) return;
    l.ctl.destroy();
    l.stage.destroy();
  }, []);

  // PixiStage runs the returned cleanup right before it destroys the scene, so no timeline
  // ever ticks against destroyed display objects.
  const onScene = useCallback(
    (s: TunnelScene) => {
      setScene(s);
      return () => {
        teardown();
        setScene((cur) => (cur === s ? null : cur));
      };
    },
    [teardown],
  );

  // stage → compile → play, rebuilt on scenario / reduced-motion / layout change.
  // A layout rebuild resumes at the same moment and play state.
  useEffect(() => {
    if (!scene) return;
    const prev = liveRef.current;
    const resume = prev && prev.scenario === scenarioId ? { time: prev.ctl.time, playing: prev.ctl.playing, done: prev.ctl.done } : null;
    teardown();
    setLive(null);
    setDone(false);
    setError(null);

    let entry: Live;
    try {
      const stage = createReplayStage(scene);
      stage.setup(scenario.input);
      const ctl = compileReplay(scenario.input, stage, { reducedMotion, audio: (name, cue) => sfx.play(name, cue) });
      entry = { scenario: scenario.id, ctl, stage };
    } catch (err) {
      console.error('Squeakeasy: replay failed to compile', err);
      setError(err instanceof Error ? err.message : String(err));
      return;
    }
    builds.current++;

    liveRef.current = entry;
    const { ctl } = entry;
    const offComplete = ctl.on('complete', () => setDone(true));
    const offChange = ctl.on('change', () => setDone(ctl.done));
    setLive(entry);
    if (resume && resume.time > 0) {
      // Forward seeks must fire events so internal calls (vault loot etc.) render.
      ctl.seek(resume.time);
      if (resume.playing) ctl.play();
      setDone(resume.done);
    } else {
      ctl.play();
    }
    return () => {
      offComplete();
      offChange();
    };
  }, [scene, scenario, scenarioId, reducedMotion, layoutGen, teardown]);

  // Dev hook for e2e tests.
  useEffect(() => {
    window.__squeakeasyReplay = {
      ready: live !== null && live.scenario === scenarioId,
      scenario: scenarioId,
      controller: live?.ctl ?? null,
      error,
      builds: builds.current,
      built: () => (live?.stage instanceof TunnelReplayStage ? live.stage.counts() : null),
      camera: () => {
        const l = scene?.layout;
        if (!scene || !l) return null;
        const rig = scene.cameraRig;
        return { x: rig.x, y: rig.y, scale: rig.scale.x, worldHeight: l.world.height, viewportHeight: l.viewport.height, following: scene.following };
      },
    };
  }, [live, scenarioId, error, scene]);
  useEffect(
    () => () => {
      delete window.__squeakeasyReplay;
    },
    [],
  );

  const onStageKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === ' ' || e.code === 'Space') {
      e.preventDefault(); // no page scroll
      liveRef.current?.ctl.toggle();
    }
  };

  const controller = live?.ctl ?? null;
  const notice = error !== null ? `Replay failed: ${error}` : null;

  return (
    <div className={styles.app}>
      <div className={styles.toolbar}>
        <h1 className={styles.title}>Replay</h1>
        <div className={styles.scenarios} role="group" aria-label="Scenario">
          {SCENARIOS.map((s) => (
            <button
              key={s.id}
              type="button"
              className={styles.chip}
              aria-pressed={s.id === scenarioId}
              data-scenario={s.id}
              onClick={() => setScenarioId(s.id)}
            >
              {s.label}
            </button>
          ))}
        </div>
        <label className={styles.toggle}>
          <input type="checkbox" checked={reducedMotion} onChange={(e) => setReducedMotion(e.target.checked)} /> Reduced motion
        </label>
        <SoundControls />
      </div>

      <div
        className={styles.stage}
        tabIndex={0}
        role="group"
        aria-roledescription="replay"
        aria-label={`${scenario.label}. Press Space to pause or play.`}
        onKeyDown={onStageKey}
        data-testid="replay-stage"
      >
        <PixiStageLazy seed={7} className={styles.canvasHost} label="Raid replay: the crew's path through the burrow" onScene={onScene} />
        {notice && (
          <p className={styles.notice} role="status">
            {notice}
          </p>
        )}
      </div>

      {controller ? (
        <ReplayControls controller={controller} />
      ) : (
        <p className={styles.waiting}>{!scene ? 'Digging…' : 'Waiting for the replay…'}</p>
      )}

      <div className={styles.below}>
        {controller && <ReplayLog controller={controller} />}
        {controller && done && <ResultCard plan={controller.plan} />}
      </div>
    </div>
  );
}
