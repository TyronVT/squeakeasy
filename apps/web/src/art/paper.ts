'use client';
import { Texture, TilingSprite } from 'pixi.js';
import { rng } from './rng';
import { C } from './tokens';

// Paper grain (SPEC §7.5): one tiled value-noise texture made at load, multiplied over the soil.

export const PAPER_SIZE = 256;
/** Grain strength over the soil (SPEC: 6–8%). */
export const PAPER_ALPHA = 0.07;

/** Lattice periods (px) and weights of the noise octaves; every period divides PAPER_SIZE so it tiles. */
const OCTAVES: [number, number][] = [
  [64, 0.18],
  [32, 0.22],
  [16, 0.25],
  [4, 0.2],
];
/** Weight of per-pixel speckle on top of the octaves. */
const SPECKLE = 0.15;

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Seamlessly tiling value noise in 0..1, row-major size x size. Pure: the same seed always produces the same grain. */
export function paperNoise(seed: number, size = PAPER_SIZE): Float32Array {
  const rand = rng(seed);
  const out = new Float32Array(size * size);
  for (const [period, weight] of OCTAVES) {
    const n = Math.max(1, Math.round(size / period));
    const lattice = Float32Array.from({ length: n * n }, () => rand());
    const at = (i: number, j: number) => lattice[(j % n) * n + (i % n)]!;
    for (let y = 0; y < size; y++) {
      const gy = (y / size) * n;
      const j = Math.floor(gy);
      const ty = smooth(gy - j);
      for (let x = 0; x < size; x++) {
        const gx = (x / size) * n;
        const i = Math.floor(gx);
        const tx = smooth(gx - i);
        const top = at(i, j) + (at(i + 1, j) - at(i, j)) * tx;
        const bot = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * tx;
        out[y * size + x]! += (top + (bot - top) * ty) * weight;
      }
    }
  }
  let min = Infinity;
  let max = -Infinity;
  for (let k = 0; k < out.length; k++) {
    const v = out[k]! + rand() * SPECKLE;
    out[k] = v;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const span = max - min || 1;
  for (let k = 0; k < out.length; k++) out[k] = (out[k]! - min) / span;
  return out;
}

const rgb = (c: number): [number, number, number] => [(c >> 16) & 255, (c >> 8) & 255, c & 255];

/**
 * Bake the grain to a 256² canvas texture: dark = `outline` ink, light = `uiPaper`.
 * The caller owns it (destroy(true) when done). Browser only.
 */
export function createPaperTexture(seed: number): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = PAPER_SIZE;
  canvas.height = PAPER_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('paper: 2D canvas unavailable');
  const img = ctx.createImageData(PAPER_SIZE, PAPER_SIZE);
  const noise = paperNoise(seed);
  const ink = rgb(C.outline);
  const paper = rgb(C.uiPaper);
  for (let k = 0; k < noise.length; k++) {
    const v = noise[k]!;
    const o = k * 4;
    img.data[o] = ink[0] + (paper[0] - ink[0]) * v;
    img.data[o + 1] = ink[1] + (paper[1] - ink[1]) * v;
    img.data[o + 2] = ink[2] + (paper[2] - ink[2]) * v;
    img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  // skipCache: this texture is owned by its scene, not the global asset cache.
  return Texture.from({ resource: canvas, addressMode: 'repeat', scaleMode: 'linear' }, true);
}

/** A TilingSprite of the grain, multiplied at PAPER_ALPHA. Size it with width/height. */
export function createPaperGrain(texture: Texture, alpha = PAPER_ALPHA): TilingSprite {
  const grain = new TilingSprite({ texture, width: PAPER_SIZE, height: PAPER_SIZE, label: 'paperGrain' });
  grain.blendMode = 'multiply';
  grain.alpha = alpha;
  return grain;
}
