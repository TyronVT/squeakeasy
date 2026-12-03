'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Application, Container, type ColorMatrixFilter } from 'pixi.js';
import gsap from 'gsap';
import { ArtKit } from '@/art/ArtKit';
import { allParts } from '@/art/parts';
import { UNIT } from '@/art/tokens';
import { ICONS } from '@/ui/icons';
import { domGalleryEntries, galleryEntries, sections, silhouetteUnits } from './registry';
import { CHECK_PX, MIN_DIFF, checkSilhouettes, silhouetteFilter, type SilhouetteResult } from './silhouette';
import type { GalleryAction, GalleryItem, GallerySettings } from './types';

const DEFAULT_W = 160;
const DEFAULT_H = 140;
const GROUND = 12;
const SPEEDS = [0.1, 0.25, 0.5, 1, 2] as const;

interface Runtime {
  app: Application;
  kit: ArtKit;
  root: Container;
  items: Map<string, { item: GalleryItem | null; error?: string }>;
  silhouette: ColorMatrixFilter;
  update(): void;
}

declare global {
  interface Window {
    __squeakeasyGallery?: {
      ready: boolean;
      errors: string[];
      silhouette: SilhouetteResult | null;
      parts: number;
      /** Mean FPS of the Pixi ticker, sampled over the last ~2 s. */
      fps(): number;
    };
  }
}

export default function GalleryApp() {
  const hostRef = useRef<HTMLDivElement>(null);
  const slots = useRef(new Map<string, HTMLDivElement>());
  const runtime = useRef<Runtime | null>(null);
  const settingsRef = useRef<GallerySettings>({ reducedMotion: false });

  const [ready, setReady] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [actions, setActions] = useState<Record<string, GalleryAction[]>>({});
  const [boil, setBoil] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [silhouette, setSilhouette] = useState(false);
  const [check, setCheck] = useState<SilhouetteResult | null>(null);
  const [partCount, setPartCount] = useState(0);
  const [speed, setSpeed] = useState<number>(1);
  const [fps, setFps] = useState(0);

  const grouped = useMemo(() => sections(galleryEntries), []);
  const domGrouped = useMemo(() => sections(domGalleryEntries), []);
  const silIds = useMemo(() => silhouetteUnits.map((u) => `sil-${u.id}`), []);

  const slotRef = useCallback(
    (id: string) => (el: HTMLDivElement | null) => {
      if (el) slots.current.set(id, el);
      else slots.current.delete(id);
    },
    [],
  );

  useEffect(() => {
    setReducedMotion(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    let rt: Runtime | null = null;
    let detachBoil: (() => void) | null = null;
    let raf = 0;
    const app = new Application();

    const ready = app
      .init({
        resizeTo: host,
        antialias: true,
        backgroundAlpha: 0,
        resolution: Math.min(window.devicePixelRatio || 1, 2),
        autoDensity: true,
      })
      .then(() => {
        if (disposed) return;
        host.appendChild(app.canvas);
        const kit = ArtKit.bake(app.renderer, allParts, {
          // Entries are shown enlarged (up to ~2.5x): bake sharper than the screen needs.
          resolution: Math.max(2, Math.min(window.devicePixelRatio || 1, 3)),
          boilVariants: true,
        });
        detachBoil = kit.boil.attach(app.ticker);
        const root = new Container({ label: 'gallery' });
        app.stage.addChild(root);
        const filter = silhouetteFilter();
        const items: Runtime['items'] = new Map();
        const errs: Record<string, string> = {};
        const acts: Record<string, GalleryAction[]> = {};
        const ctx = { kit, ticker: app.ticker, settings: settingsRef.current };

        for (const e of galleryEntries) {
          try {
            const item = e.create(ctx);
            root.addChild(item.view);
            items.set(e.id, { item });
            acts[e.id] = item.actions ?? [];
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            console.error(`Gallery entry "${e.id}" failed:`, err);
            errs[e.id] = msg;
            items.set(e.id, { item: null, error: msg });
          }
        }

        // 32 px silhouette row: always filtered.
        const silRoot = new Container({ label: 'silhouettes' });
        silRoot.filters = [silhouetteFilter()];
        root.addChild(silRoot);
        for (const u of silhouetteUnits) {
          try {
            const view = u.create(kit);
            view.scale.set((CHECK_PX / UNIT) * view.scale.x, (CHECK_PX / UNIT) * view.scale.y);
            const wrap = new Container();
            wrap.addChild(view);
            silRoot.addChild(wrap);
            items.set(`sil-${u.id}`, { item: { view: wrap } });
          } catch (err) {
            console.error(`Silhouette unit "${u.id}" failed:`, err);
            errs[`sil-${u.id}`] = String(err);
          }
        }

        const update = () => {
          raf = 0;
          const vh = window.innerHeight;
          for (const [id, rec] of items) {
            const el = slots.current.get(id);
            const view = rec.item?.view;
            if (!el || !view) continue;
            const r = el.getBoundingClientRect();
            view.visible = r.bottom > 0 && r.top < vh;
            view.position.set(r.left + r.width / 2, r.bottom - GROUND);
          }
        };
        const schedule = () => {
          if (!raf) raf = requestAnimationFrame(update);
        };
        window.addEventListener('scroll', schedule, { passive: true });
        window.addEventListener('resize', schedule);
        const ro = new ResizeObserver(schedule);
        ro.observe(document.body);

        rt = { app, kit, root, items, silhouette: filter, update: schedule };
        runtime.current = rt;
        update();

        let sil: SilhouetteResult | null = null;
        try {
          sil = checkSilhouettes(app.renderer, kit, silhouetteUnits);
        } catch (err) {
          console.error('Silhouette check failed:', err);
        }
        setCheck(sil);
        setPartCount(kit.keys().length);
        setErrors(errs);
        setActions(acts);
        setReady(true);
        // Rolling FPS from real frame deltas (the ticker's own FPS is smoothed).
        const deltas: number[] = [];
        const sampleFps = () => {
          deltas.push(app.ticker.deltaMS);
          if (deltas.length > 120) deltas.shift();
        };
        app.ticker.add(sampleFps);
        const meanFps = () => (deltas.length ? 1000 / (deltas.reduce((a, b) => a + b, 0) / deltas.length) : 0);
        const fpsTimer = window.setInterval(() => setFps(Math.round(meanFps())), 500);

        window.__squeakeasyGallery = {
          ready: true,
          errors: Object.keys(errs),
          silhouette: sil,
          parts: kit.keys().length,
          fps: meanFps,
        };

        return () => {
          window.clearInterval(fpsTimer);
          app.ticker.remove(sampleFps);
          window.removeEventListener('scroll', schedule);
          window.removeEventListener('resize', schedule);
          ro.disconnect();
        };
      })
      .catch((err: unknown) => {
        console.error('Gallery: Pixi failed to start', err);
        return undefined;
      });

    return () => {
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      void ready.then((unlisten) => {
        unlisten?.();
        detachBoil?.();
        if (rt) {
          for (const rec of rt.items.values()) {
            if (rec.item) gsap.killTweensOf(rec.item.view);
            rec.item?.destroy?.();
          }
          rt.kit.destroy();
          if (runtime.current === rt) {
            runtime.current = null;
            window.__squeakeasyGallery = undefined;
          }
        }
        if (app.renderer) app.destroy({ removeView: true }, { children: true });
      });
    };
  }, []);

  // Live settings.
  useEffect(() => {
    settingsRef.current.reducedMotion = reducedMotion;
    const rt = runtime.current;
    if (rt) rt.kit.boil.enabled = boil && !reducedMotion;
  }, [boil, reducedMotion, ready]);

  useEffect(() => {
    const rt = runtime.current;
    if (rt) rt.root.filters = silhouette ? [rt.silhouette] : [];
  }, [silhouette, ready]);

  // Dev review: slow every GSAP animation down (or speed it up) globally.
  useEffect(() => {
    gsap.globalTimeline.timeScale(speed);
    return () => {
      gsap.globalTimeline.timeScale(1);
    };
  }, [speed]);

  // Re-measure after React lays out cards.
  useEffect(() => {
    runtime.current?.update();
  }, [ready, actions, errors]);

  return (
    <div className="gallery">
      <div className="gallery-toolbar" role="group" aria-label="Gallery settings">
        <strong>Art gallery</strong>
        <span className="gallery-status" data-testid="gallery-status">
          {ready ? `${partCount} parts baked · ${fps} fps` : 'Baking…'}
        </span>
        <label>
          Speed{' '}
          <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} aria-label="Animation speed">
            {SPEEDS.map((s) => (
              <option key={s} value={s}>
                {s}x
              </option>
            ))}
          </select>
        </label>
        <label>
          <input type="checkbox" checked={boil} onChange={(e) => setBoil(e.target.checked)} /> Boil
        </label>
        <label>
          <input type="checkbox" checked={reducedMotion} onChange={(e) => setReducedMotion(e.target.checked)} />{' '}
          Reduced motion
        </label>
        <label>
          <input type="checkbox" checked={silhouette} onChange={(e) => setSilhouette(e.target.checked)} /> Silhouette
        </label>
      </div>

      <section className="gallery-section" data-section="silhouette-check">
        <h2>Silhouette check · {CHECK_PX} px</h2>
        <p className="gallery-note">
          Every unit tinted <code>outline</code> at {CHECK_PX} px, feet aligned. Pass = every pair differs in at least{' '}
          {Math.round(MIN_DIFF * 100)}% of pixels.{' '}
          {check?.min && (
            <strong data-testid="silhouette-result" className={check.pass ? 'ok' : 'bad'}>
              {check.pass ? 'PASS' : 'FAIL'} · closest pair {check.min.a} / {check.min.b}:{' '}
              {(check.min.diff * 100).toFixed(1)}%
            </strong>
          )}
        </p>
        <div className="gallery-grid">
          {silhouetteUnits.map((u, i) => (
            <figure key={u.id} className="gallery-card small">
              <div ref={slotRef(silIds[i]!)} className="gallery-slot" style={{ width: 72, height: 64 }} />
              <figcaption>{u.label}</figcaption>
            </figure>
          ))}
        </div>
      </section>

      {grouped.map((s) => (
        <section key={s.name} className="gallery-section" data-section={s.name}>
          <h2>{s.name}</h2>
          <div className="gallery-grid">
            {s.entries.map((e) => (
              <figure key={e.id} className="gallery-card" data-entry={e.id}>
                <div
                  ref={slotRef(e.id)}
                  className="gallery-slot"
                  style={{ width: e.width ?? DEFAULT_W, height: e.height ?? DEFAULT_H }}
                >
                  {errors[e.id] && <span className="gallery-error">{errors[e.id]}</span>}
                </div>
                <figcaption>{e.label}</figcaption>
                {(actions[e.id]?.length ?? 0) > 0 && (
                  <div className="gallery-actions">
                    {actions[e.id]!.map((a) => (
                      <button key={a.label} type="button" onClick={() => a.run()}>
                        ▶ {a.label}
                      </button>
                    ))}
                  </div>
                )}
              </figure>
            ))}
          </div>
        </section>
      ))}

      {domGrouped.map((s) => (
        <section key={s.name} className="gallery-section" data-section={s.name}>
          <h2>{s.name}</h2>
          <div className="gallery-grid">
            {s.entries.map((e) => (
              <figure key={e.id} className="gallery-card" data-entry={e.id}>
                {/* minHeight: a DOM demo that outgrows its slot would spill over its own action buttons. */}
                <div className="gallery-slot dom" style={{ width: e.width ?? DEFAULT_W, minHeight: e.height ?? DEFAULT_H }}>
                  {e.render()}
                </div>
                <figcaption>{e.label}</figcaption>
                {(e.actions?.length ?? 0) > 0 && (
                  <div className="gallery-actions">
                    {e.actions!.map((a) => (
                      <button key={a.label} type="button" onClick={() => a.run()}>
                        ▶ {a.label}
                      </button>
                    ))}
                  </div>
                )}
              </figure>
            ))}
          </div>
        </section>
      ))}

      <section className="gallery-section" data-section="ui-icons">
        <h2>UI icons (DOM)</h2>
        <div className="gallery-grid">
          {Object.entries(ICONS).map(([name, Icon]) => (
            <figure key={name} className="gallery-card small">
              <div className="gallery-slot dom" style={{ width: 72, height: 64 }}>
                <Icon size={40} title={name} />
              </div>
              <figcaption>{name}</figcaption>
            </figure>
          ))}
        </div>
      </section>

      <div ref={hostRef} className="gallery-canvas" aria-hidden="true" />
    </div>
  );
}
