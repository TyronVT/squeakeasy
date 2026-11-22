'use client';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { Application } from 'pixi.js';
import { selectBoil, selectLowPower, selectReducedMotion, useGame } from '@/store/useGame';
import { currentTheme, useResolvedTheme } from '@/ui/kit';
import { stageResolution, watchFrames } from '../lowPower';
import { SplashScene, type SplashSettings } from './SplashScene';
import styles from './SplashStage.module.css';
import type { SplashStageProps } from './SplashStageLazy';

export const SPLASH_LABEL = 'Mice in miner gear swinging pickaxes at a gold seam in a lantern-lit tunnel';

/**
 * Animated home splash (UI revision). Fills its positioned parent; mount through
 * `SplashStageLazy`. Reduced motion shows one composed still; low power drops parallax,
 * particles and resolution (SPEC §9.6, §11). Follows the painted theme live (night lanterns in
 * dark, the daylight burrow in light).
 */
export default function SplashStage({ className, label = SPLASH_LABEL }: SplashStageProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<SplashScene | null>(null);
  const theme = useResolvedTheme();

  // Layout effect: it runs in the same microtask flush as the <html data-theme> flip, so the scene
  // repaints before a theme view-transition captures its "new" snapshot.
  useLayoutEffect(() => {
    sceneRef.current?.setTheme(theme);
  }, [theme]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    let scene: SplashScene | null = null;
    let observer: ResizeObserver | null = null;
    let raf = 0;
    const detach: (() => void)[] = [];
    const app = new Application();
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const fine = window.matchMedia('(pointer: fine)').matches;

    const settings = (): SplashSettings => {
      const g = useGame.getState();
      return { reducedMotion: selectReducedMotion(g), lowPower: selectLowPower(g), finePointer: fine && !coarse };
    };

    const onVisibility = () => scene?.setVisible(!document.hidden);
    const onPointer = (e: PointerEvent) => {
      if (!scene || e.pointerType !== 'mouse') return;
      const r = host.getBoundingClientRect();
      scene.setPointer(e.clientX - r.left, e.clientY - r.top);
    };

    const ready = app
      .init({
        antialias: true,
        backgroundAlpha: 0,
        width: Math.max(1, host.clientWidth),
        height: Math.max(1, host.clientHeight),
        resolution: stageResolution(window.devicePixelRatio, coarse, selectLowPower(useGame.getState())),
        autoDensity: true,
      })
      .then(() => {
        if (disposed) return;
        app.canvas.setAttribute('aria-hidden', 'true');
        app.canvas.style.touchAction = 'manipulation';
        host.appendChild(app.canvas);

        // Read the painted theme now (the hook value may still be the hydration default).
        const s = new SplashScene(app, settings(), currentTheme());
        scene = s;
        sceneRef.current = s;

        // Follow the host box; one re-layout per frame at most while a window is dragged.
        const fit = () => {
          raf = 0;
          const w = Math.max(1, host.clientWidth);
          const h = Math.max(1, host.clientHeight);
          if (w === app.screen.width && h === app.screen.height) return;
          app.renderer.resize(w, h);
          s.resize(w, h);
        };
        observer = new ResizeObserver(() => {
          if (!raf) raf = requestAnimationFrame(fit);
        });
        observer.observe(host);
        document.addEventListener('visibilitychange', onVisibility);
        window.addEventListener('pointermove', onPointer, { passive: true });

        let last = settings();
        const apply = () => {
          const g = useGame.getState();
          const next = settings();
          s.kit.boil.enabled = selectBoil(g);
          const res = stageResolution(window.devicePixelRatio, coarse, next.lowPower);
          if (app.renderer.resolution !== res) {
            app.renderer.resize(app.screen.width, app.screen.height, res);
            if (next.reducedMotion) app.render();
          }
          if (next.reducedMotion !== last.reducedMotion || next.lowPower !== last.lowPower) s.applySettings(next);
          last = next;
        };
        apply();
        detach.push(useGame.subscribe(apply));
        detach.push(watchFrames(app.ticker, () => useGame.getState().reportLowPower()));
        if (document.hidden) s.setVisible(false);
        host.dataset.ready = 'true';
      })
      .catch((err: unknown) => {
        console.error('Squeakeasy: splash failed to start', err);
      });

    return () => {
      disposed = true;
      // init is async; tear down once it has settled (Strict Mode mounts twice).
      void ready.finally(() => {
        if (raf) cancelAnimationFrame(raf);
        observer?.disconnect();
        for (const d of detach) d();
        document.removeEventListener('visibilitychange', onVisibility);
        window.removeEventListener('pointermove', onPointer);
        if (sceneRef.current === scene) sceneRef.current = null;
        scene?.destroy();
        scene = null;
        if (app.renderer) app.destroy({ removeView: true }, { children: true });
      });
    };
  }, []);

  return (
    <div ref={hostRef} className={className ? `${styles.host} ${className}` : styles.host} data-testid="splash-stage">
      <span className="sr-only">{label}</span>
    </div>
  );
}
