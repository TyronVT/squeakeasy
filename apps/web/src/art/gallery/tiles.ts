'use client';
import { Container, Graphics, type Texture } from 'pixi.js';
import type { GalleryCtx, GalleryEntry, GalleryItem, SilhouetteUnit } from '@/dev/gallery/types';
import { createPaperGrain, createPaperTexture, PAPER_ALPHA } from '@/art/paper';
import { LANTERN_GLOW_Y } from '@/art/parts/tiles';
import { drawSoilForLayout, drawTunnels, placeDecor, tunnelGeometry, type ColumnRange } from '@/art/tiles';
import { C } from '@/art/tokens';
import { GATE_COL, cellRect, computeLayout, type Rect, type SceneLayout } from '@/scene/layout';

const SECTION = 'Tiles';
const SEED = 7;

/** Reference layout for the cell / junction / arch samples: a 1280 x 800 landscape screen. */
const REF = () => computeLayout(1280, 800);

interface RegionOpts {
  layout: SceneLayout;
  /** World rect to show. */
  region: Rect;
  scale: number;
  seed: number;
  decor?: boolean;
  grain?: boolean;
  range?: ColumnRange;
}

/**
 * A cropped, scaled window onto a real scene drawing (soil + tunnels [+ decor, grain]),
 * with its bottom-centre at the container origin. `redraw(seed)` re-runs the seeded pieces.
 */
function sceneRegion(ctx: GalleryCtx, o: RegionOpts): { view: Container; redraw(seed: number): void; destroy(): void } {
  const view = new Container({ label: 'tile-region' });
  const inner = new Container();
  const soil = new Graphics();
  const soilDecor = new Container();
  const tunnels = new Graphics();
  const decals = new Container();
  const props = new Container();
  let grainTex: Texture | null = null;
  inner.addChild(soil, soilDecor);
  if (o.grain) {
    grainTex = createPaperTexture(o.seed);
    const grain = createPaperGrain(grainTex);
    grain.position.set(0, o.layout.surface.grassBottom);
    grain.width = o.layout.world.width;
    grain.height = o.layout.strata[2] + 6 - o.layout.surface.grassBottom;
    inner.addChild(grain);
  }
  inner.addChild(tunnels, decals, props);

  const redraw = (seed: number) => {
    drawSoilForLayout(soil, o.layout, seed);
    drawTunnels(tunnels, tunnelGeometry(o.layout, o.range), seed);
    if (o.decor) placeDecor(ctx.kit, o.layout, seed, { bg: soilDecor, decals, props }, o.range);
  };
  redraw(o.seed);

  const { region: r, scale } = o;
  const mask = new Graphics().rect(r.x, r.y, r.w, r.h).fill(0xffffff);
  inner.addChild(mask);
  inner.mask = mask;
  inner.scale.set(scale);
  inner.position.set(-(r.x + r.w / 2) * scale, -(r.y + r.h) * scale);
  view.addChild(inner);

  const frame = new Graphics()
    .roundRect(-(r.w * scale) / 2, -r.h * scale, r.w * scale, r.h * scale, 6)
    .stroke({ width: 2, color: C.outline, alpha: 0.5 });
  view.addChild(frame);

  return { view, redraw, destroy: () => grainTex?.destroy(true) };
}

const grow = (r: Rect, d: number): Rect => ({ x: r.x - d, y: r.y - d, w: r.w + 2 * d, h: r.h + 2 * d });

function regionEntry(
  id: string,
  label: string,
  size: [number, number],
  make: (l: SceneLayout) => Omit<RegionOpts, 'layout' | 'seed'>,
): GalleryEntry {
  return {
    id,
    section: SECTION,
    label,
    width: size[0],
    height: size[1],
    create(ctx): GalleryItem {
      const layout = REF();
      const reg = sceneRegion(ctx, { layout, seed: SEED, ...make(layout) });
      return { view: reg.view, destroy: reg.destroy };
    },
  };
}

/** A soil swatch with parts on it; origin bottom-centre. */
function swatch(w: number, h: number): Graphics {
  return new Graphics()
    .roundRect(-w / 2, -h, w, h, 8)
    .fill(C.soil1)
    .roundRect(-w / 2, -h * 0.42, w, h * 0.42, 8)
    .fill(C.soil2)
    .roundRect(-w / 2, -h, w, h, 8)
    .stroke({ width: 2, color: C.outline, alpha: 0.5 });
}

function partsEntry(
  id: string,
  label: string,
  size: [number, number],
  place: (ctx: GalleryCtx, view: Container) => void,
): GalleryEntry {
  return {
    id,
    section: SECTION,
    label,
    width: size[0],
    height: size[1],
    create(ctx): GalleryItem {
      const view = new Container({ label: id });
      view.addChild(swatch(size[0] - 16, size[1] - 20));
      place(ctx, view);
      return { view };
    },
  };
}

const sprite = (ctx: GalleryCtx, view: Container, key: string, x: number, y: number, scale = 1.6) => {
  const s = ctx.kit.sprite(key);
  s.position.set(x, y);
  s.scale.set(scale);
  view.addChild(s);
  return s;
};

export const tilesEntries: GalleryEntry[] = [
  regionEntry('tile-lane-cell', 'Lane cell (fork)', [210, 160], (l) => ({
    region: grow(cellRect(l, 2, 1), 6),
    scale: 1,
  })),
  regionEntry('tile-junction', 'Junction (cols 2 → 3)', [220, 200], (l) => {
    const a = cellRect(l, 2, 1);
    const b = cellRect(l, 3, 2);
    return {
      region: { x: a.x + a.w * 0.45, y: a.y - 4, w: b.x + b.w * 0.55 - (a.x + a.w * 0.45), h: b.y + b.h - a.y + 8 },
      scale: 0.72,
    };
  }),
  regionEntry('tile-gate-arch', 'Gate arch (vault column)', [230, 170], (l) => ({
    region: grow(cellRect(l, GATE_COL, 1), 8),
    scale: 1,
  })),
  partsEntry('tile-root', 'Roots · tile.root.a / .b', [170, 150], (ctx, v) => {
    sprite(ctx, v, 'tile.root.a', -28, -124);
    sprite(ctx, v, 'tile.root.b', 30, -124);
  }),
  partsEntry('tile-pebble', 'Pebbles · tile.pebble.a / .b / .c', [200, 120], (ctx, v) => {
    sprite(ctx, v, 'tile.pebble.a', -56, -28, 2);
    sprite(ctx, v, 'tile.pebble.b', 0, -28, 2);
    sprite(ctx, v, 'tile.pebble.c', 56, -28, 2);
  }),
  partsEntry('tile-lantern', 'Lantern + glow', [170, 160], (ctx, v) => {
    const top = -132;
    sprite(ctx, v, 'tile.lantern.glow', 0, top + LANTERN_GLOW_Y * 2, 1.6).alpha = 0.75;
    sprite(ctx, v, 'tile.lantern', 0, top, 2);
  }),
  partsEntry('decal-footprint', 'Footprint decal (trail)', [170, 120], (ctx, v) => {
    for (let i = 0; i < 5; i++) {
      const s = sprite(ctx, v, 'decal.footprint', -56 + i * 28, -50 + (i % 2 === 0 ? -6 : 6), 2.2);
      s.rotation = Math.PI / 2;
    }
  }),
  {
    id: 'tile-paper-grain',
    section: SECTION,
    label: `Paper grain · left ${Math.round(PAPER_ALPHA * 100)}%, right ×5`,
    width: 220,
    height: 150,
    create(): GalleryItem {
      const view = new Container({ label: 'tile-paper-grain' });
      const w = 200;
      const h = 126;
      view.addChild(swatch(w, h));
      const tex = createPaperTexture(SEED);
      const real = createPaperGrain(tex);
      real.position.set(-w / 2, -h);
      real.width = w / 2;
      real.height = h;
      const loud = createPaperGrain(tex, Math.min(1, PAPER_ALPHA * 5));
      loud.position.set(0, -h);
      loud.width = w / 2;
      loud.height = h;
      view.addChild(real, loud, new Graphics().moveTo(0, -h).lineTo(0, 0).stroke({ width: 1, color: C.outline, alpha: 0.4 }));
      return { view, destroy: () => tex.destroy(true) };
    },
  },
  {
    id: 'tile-strip',
    section: SECTION,
    label: 'Mini tunnel strip (cols 4–6, seeded decor)',
    width: 300,
    height: 300,
    create(ctx): GalleryItem {
      const layout = computeLayout(1000, 560);
      const from = 4;
      const x0 = layout.colStart[from]! - 6;
      const region = { x: x0, y: 0, w: layout.world.width - x0, h: layout.world.height };
      let seed = SEED;
      const reg = sceneRegion(ctx, {
        layout,
        region,
        scale: Math.min(280 / region.w, 276 / region.h),
        seed,
        decor: true,
        grain: true,
        range: { from, to: GATE_COL },
      });
      return {
        view: reg.view,
        actions: [{ label: 'Reseed', run: () => reg.redraw((seed = (seed * 48271 + 11) % 2147483647)) }],
        destroy: reg.destroy,
      };
    },
  },
];

export const tilesSilhouetteUnits: SilhouetteUnit[] = [];
