'use client';
import { useEffect, useRef } from 'react';
import { Application } from 'pixi.js';
import { selectBoil, selectLowPower, useGame } from '@/store/useGame';
import { stageResolution, watchFrames } from './lowPower';
import { setParticleBudget } from './particles';
import { TunnelScene } from './TunnelScene';

export interface PixiStageProps {
  /** Seeds decoration placement so a burrow always looks the same. */
  seed: number;
  className?: string;
  label?: string;
  /**
   * Called once the scene is ready. May return a cleanup, which runs on unmount (or when
   * the scene is rebuilt) just before the scene is destroyed, so callers can kill timelines
   * that still reference it.
   */
  onScene?: (scene: TunnelScene) => void | (() => void);
}

/**
 * Client-only Pixi host (SPEC §8.4). Mount through `PixiStageLazy`, never directly from a server file.
 */
export default function PixiStage({ seed, className, label = 'Burrow cross-section', onScene }: PixiStageProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  // Latest callback without re-running the mount effect (which would rebuild the app).
  const onSceneRef = useRef(onScene);
  useEffect(() => {
    onSceneRef.current = onScene;
  }, [onScene]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let disposed = false;
    let scene: TunnelScene | null = null;
    let releaseScene: (() => void) | null = null;
    let observer: ResizeObserver | null = null;
    const detach: (() => void)[] = [];
    const app = new Application();
    const coarse = window.matchMedia('(pointer: coarse)').matches;

    const onVisibility = () => {
      if (document.hidden) app.ticker.stop();
      else app.ticker.start();
    };

    const ready = app
      .init({
        resizeTo: host,
        antialias: true,
        backgroundAlpha: 0,
        resolution: stageResolution(window.devicePixelRatio, coarse, selectLowPower(useGame.getState())),
        autoDensity: true,
      })
      .then(() => {
        if (disposed) return;
        app.canvas.setAttribute('aria-hidden', 'true');
        // Pixi sets touch-action: none for its own pointer events; we take input through the DOM
        // CellGrid, so let a finger on the burrow scroll the page (SPEC §8.3, M6 touch).
        app.canvas.style.touchAction = 'manipulation';
        host.appendChild(app.canvas);

        const s = new TunnelScene(app, seed);
        scene = s;
        s.resize(app.screen.width, app.screen.height);
        app.renderer.on('resize', (w: number, h: number) => s.resize(w, h));

        // Pixi's resizeTo only listens to window resizes; also follow the host element.
        observer = new ResizeObserver(() => app.queueResize());
        observer.observe(host);
        document.addEventListener('visibilitychange', onVisibility);

        // Graphics settings (SPEC §7.5 boil, §11 lowPower): applied now and whenever they change.
        if (s.kit) detach.push(s.kit.boil.attach(app.ticker));
        const apply = () => {
          const g = useGame.getState();
          const low = selectLowPower(g);
          setParticleBudget(low ? 0.5 : 1);
          s.paperGrain = !low;
          if (s.kit) s.kit.boil.enabled = selectBoil(g);
          const res = stageResolution(window.devicePixelRatio, coarse, low);
          if (app.renderer.resolution !== res) app.renderer.resize(app.screen.width, app.screen.height, res);
        };
        apply();
        detach.push(useGame.subscribe(apply));
        // Auto low power: slow frames (avg > 22 ms over 2 s) switch it on for the session.
        detach.push(watchFrames(app.ticker, () => useGame.getState().reportLowPower()));

        const release = onSceneRef.current?.(s);
        if (typeof release === 'function') releaseScene = release;
      })
      .catch((err: unknown) => {
        console.error('Squeakeasy: Pixi failed to start', err);
      });

    return () => {
      disposed = true;
      // init is async; tear down only once it has settled (Strict Mode mounts twice).
      void ready.finally(() => {
        try {
          releaseScene?.();
        } catch (err) {
          console.error('Squeakeasy: onScene cleanup failed', err);
        }
        observer?.disconnect();
        for (const d of detach) d();
        document.removeEventListener('visibilitychange', onVisibility);
        scene?.destroy();
        if (app.renderer) app.destroy({ removeView: true }, { children: true });
      });
    };
  }, [seed]);

  return <div ref={hostRef} className={className} role="img" aria-label={label} data-testid="pixi-stage" />;
}
