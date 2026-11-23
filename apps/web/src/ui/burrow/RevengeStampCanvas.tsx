'use client';
// Pack D's revenge stamp (art/v2/fx/RevengeStamp) on a tiny Pixi canvas of its own, for the defense
// report's revenge slip. Bakes only the stamp's three parts. Mount through `RevengeStampLazy`
// (Pixi is browser-only and stays out of first-load bundles, SPEC §11).
import { useEffect, useRef, type ReactElement } from 'react';
import { Application } from 'pixi.js';
import { ArtKit } from '@/art/ArtKit';
import { packDParts } from '@/art/v2/fx/parts';
import { RevengeStamp, STAMP_CONTACT_AT } from '@/art/v2/fx/RevengeStamp';
import { sfx } from '@/audio/sfx';

export interface RevengeStampCanvasProps {
  /** Thump it down now (a fresh grudge); false = already stamped, shown still. */
  animate: boolean;
  reducedMotion: boolean;
  /** CSS px. */
  width?: number;
  height?: number;
}

/** Where the impression sits (its pin point) and how big, in canvas px. The tool drops from above. */
const PIN = { x: 0.5, y: 0.66 };
const SCALE = 0.95;

export default function RevengeStampCanvas({ animate, reducedMotion, width = 140, height = 110 }: RevengeStampCanvasProps): ReactElement {
  const hostRef = useRef<HTMLDivElement>(null);
  // Read once at mount: a later prop change should not replay the thump.
  const first = useRef({ animate, reducedMotion });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    let kit: ArtKit | null = null;
    let stamp: RevengeStamp | null = null;
    const app = new Application();
    const resolution = Math.min(window.devicePixelRatio || 1, 2);
    const ready = app
      .init({ width, height, backgroundAlpha: 0, antialias: true, resolution, autoDensity: true })
      .then(() => {
        if (disposed) return;
        app.canvas.setAttribute('aria-hidden', 'true');
        host.appendChild(app.canvas);
        kit = ArtKit.bake(
          app.renderer,
          packDParts.filter((p) => p.key.startsWith('fx2.stamp.')),
          { resolution, boilVariants: false },
        );
        stamp = new RevengeStamp(kit);
        stamp.position.set(width * PIN.x, height * PIN.y);
        stamp.scale.set(SCALE);
        app.stage.addChild(stamp);
        const { animate: go, reducedMotion: reduced } = first.current;
        if (!go) {
          stamp.show();
          app.render();
          app.ticker.stop();
          return;
        }
        const tl = stamp.play({ reducedMotion: reduced });
        tl.call(() => sfx.play('revengeSting'), [], reduced ? 0 : STAMP_CONTACT_AT);
        // Done thumping: render the last frame and let the ticker rest.
        tl.eventCallback('onComplete', () => {
          if (disposed) return;
          app.render();
          app.ticker.stop();
        });
      })
      .catch((err: unknown) => {
        console.error('Squeakeasy: the revenge stamp failed to start', err);
      });
    return () => {
      disposed = true;
      void ready.finally(() => {
        stamp?.destroy();
        kit?.destroy();
        if (app.renderer) app.destroy({ removeView: true }, { children: true });
      });
    };
  }, [width, height]);

  return <div ref={hostRef} style={{ width, height }} data-testid="revenge-stamp-canvas" />;
}
