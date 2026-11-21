// Fog / seal parts for SPEC §9.3 (reveal mask disc, warm trap glow). Owned by the fog work.
// Runtime-pure: only type imports from Pixi.
import type { PartDef } from '../ArtKit';
import type { Pen } from '../pen';
import { C } from '../tokens';
import { softLayerAlphas } from './traps';

export const FOG_PARTS = {
  /** Reveal mask disc: solid white to `core`, soft edge out to `r` (px at scale 1). */
  disc: { r: 64, core: 48 },
  /** Warm glow behind a trap / the vault while sealing. */
  glow: { r: 60 },
} as const;

/** Layer radii and alphas for a soft disc: solid to `core`, linear-ish ramp to 0 at `r`. */
export function softDiscLayers(r: number, core: number, n: number): { r: number; alpha: number }[] {
  const alphas = softLayerAlphas(n);
  return alphas.map((alpha, i) => ({ r: r - ((r - core) * i) / Math.max(1, n - 1), alpha }));
}

/** White soft disc for the inverse reveal mask (red channel = coverage). Origin = centre. */
function drawDisc(pen: Pen): void {
  const { r, core } = FOG_PARTS.disc;
  for (const l of softDiscLayers(r, core, 8)) {
    pen.circle(0, 0, l.r, { fill: { color: 0xffffff, alpha: l.alpha }, outline: 0, rigid: true });
  }
}

/**
 * Warm glow (lantern light, never cipher teal: it is about the traps). Many faint stacked circles
 * so it peaks around 0.55 in the middle and fades to nothing at the rim. Origin = centre.
 */
function drawGlow(pen: Pen): void {
  const { r } = FOG_PARTS.glow;
  // Many thin layers (no visible banding); radii bunch toward the middle: a soft hot core and a
  // long faint falloff.
  const n = 48;
  for (let i = 0; i < n; i++) {
    const rr = r * (1 - Math.sqrt(i / n) * 0.92);
    pen.circle(0, 0, rr, { fill: { color: C.lantern, alpha: 0.017 }, outline: 0, rigid: true });
  }
}

export const fogParts: PartDef[] = [
  { key: 'fog.disc', draw: drawDisc, boil: false, pad: 2 },
  { key: 'fog.glow', draw: drawGlow, boil: false, pad: 2 },
];
