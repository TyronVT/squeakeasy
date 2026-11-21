'use client';
// SPEC §9.3 encryption visuals: drifting glyphs on sealed cells and the reveal-on-step.
// CONTRACT (written first; the fog work fills in the bodies). Keep the exported names/signatures.
//
// Seek-safety (the replay seeks: restart, skip, resize rebuild): everything returned as a
// timeline must use only tweens, zero-length `set`s, and tweens on getter/setter proxies.
// No `call()`, no `onUpdate`/`onComplete` doing work: GSAP suppresses those on seek.
//
// Property ownership, so nothing fights:
// - SealedCell.layout() owns glyph `position` and the fog sprite's `scale` (resize);
// - FogAmbience drifts each glyph container's `pivot` only;
// - revealTimeline animates glyph position/scale/alpha + digit textures, the padlock's scale /
//   alpha, the fog sprite's alpha and mask, and the cell's `visible`;
// - sealInTimeline (the editor's seal) animates the SealedCell's own x/scale/alpha, the padlock
//   and glyph alpha. Callers place cells through a parent holder, never the cell itself.
import type { Container } from 'pixi.js';
import gsap from 'gsap';
import type { ArtKit, PartSprite } from '@/art/ArtKit';
import { FOG_PARTS } from '@/art/parts/fog';
import { HEX_DIGITS } from '@/art/parts/traps';
import type { SealedCell } from '@/art/Trap';
import { rng } from '@/art/rng';

export const FOG = {
  /** Sealed fog alpha. */
  alpha: 0.55,
  glyphAlpha: 0.25,
  /** Glyph drift amplitude (px at scale 1) and loop period range (s). */
  drift: 6,
  driftPeriod: [4, 6] as const,
  /** Padlock pop 1 → 1.3 → 0. */
  padlockPop: 0.15,
  /** Circular wipe from the raider's feet, radius 0 → cell diagonal. */
  wipe: 0.35,
  /** Glyph scramble length and step. */
  scramble: 0.25,
  scrambleStep: 0.04,
  /** Reduced motion: the wipe and scramble become one cross-fade. */
  crossfade: 0.2,
} as const;

/** When (s after the reveal starts) the caller should start fading in the cell's true content. */
export const REVEAL_CONTENT_AT = 0.2;
/** Total reveal length (s). */
export const REVEAL_DURATION = 0.35;

// -----------------------------------------------------------------------------
// Pure helpers (unit-tested)
// -----------------------------------------------------------------------------

/** Integer hash of (seed, a, b), well mixed (murmur3 finaliser). */
export function hash3(seed: number, a: number, b: number): number {
  let h = (seed ^ Math.imul(a + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Number of scramble frames after the original digits (a new digit every 40 ms for 250 ms). */
export const SCRAMBLE_FRAMES = Math.floor(FOG.scramble / FOG.scrambleStep);

/** Scramble frame at `t` s into the scramble: 0 = the cell's own digits, then 1..SCRAMBLE_FRAMES. */
export function scrambleFrame(t: number): number {
  if (!(t > 0)) return 0;
  return Math.min(SCRAMBLE_FRAMES, Math.floor(t / FOG.scrambleStep + 1e-9));
}

/**
 * Hex digit shown by glyph sprite `i` at scramble `frame` (≥ 1). A function of (seed, frame, i)
 * only: it cannot know or hint at what is under the fog (SPEC §9.4).
 */
export function scrambleDigit(seed: number, frame: number, i: number): string {
  return HEX_DIGITS[hash3(seed, frame, i) % HEX_DIGITS.length]!;
}

/** Part keys for every glyph sprite at `frame`; frame 0 gives back `originals`. */
export function scrambleParts(seed: number, originals: readonly string[], frame: number): string[] {
  if (frame <= 0) return originals.slice();
  return originals.map((_, i) => `fog.hex.${scrambleDigit(seed, frame, i)}`);
}

/** Wipe radius at progress `p` (0..1, already eased): 0 → the cell diagonal. */
export function wipeRadius(p: number, w: number, h: number): number {
  return Math.max(0, Math.min(1, p)) * Math.hypot(w, h);
}

/** Scale of the `fog.disc` sprite so its solid core has radius `r`. */
export function discScale(r: number): number {
  return Math.max(0, r) / FOG_PARTS.disc.core;
}

export interface Drift {
  /** Amplitudes (px at scale 1); the combined offset stays within ±FOG.drift. */
  ax: number;
  ay: number;
  /** Full sine loop periods (s), within FOG.driftPeriod. */
  px: number;
  py: number;
  /** Starting phase, 0..1 of a loop. */
  phx: number;
  phy: number;
}

/** Drift of glyph `i` on a cell seeded `seed`: ±6 px, 4–6 s loops, random phase (SPEC §9.3). */
export function driftPlan(seed: number, i: number): Drift {
  const r = rng(hash3(seed, 0xd71f, i));
  const [lo, hi] = FOG.driftPeriod;
  const a = 0.25 + r() * 0.5; // share of the amplitude on x
  const amp = FOG.drift * (0.75 + r() * 0.25);
  return {
    ax: amp * Math.sqrt(a),
    ay: amp * Math.sqrt(1 - a),
    px: lo + r() * (hi - lo),
    py: lo + r() * (hi - lo),
    phx: r(),
    phy: r(),
  };
}

// -----------------------------------------------------------------------------
// Ambient drift
// -----------------------------------------------------------------------------

/**
 * Ambient drift of the glyphs on sealed cells (±6 px, 4–6 s sine loops, random phase per glyph).
 * Runtime tweens, not part of any replay timeline. Off in reduced motion. Pauses while frozen.
 * Drifts each glyph container's `pivot`, which nothing else touches.
 */
export class FogAmbience {
  private readonly cells = new Map<SealedCell, { seed: number; tweens: gsap.core.Tween[] }>();
  private _frozen = false;
  private _reduced = false;

  add(cell: SealedCell, seed: number): void {
    this.remove(cell);
    this.cells.set(cell, { seed, tweens: this._reduced ? [] : this.start(cell, seed) });
  }

  remove(cell: SealedCell): void {
    const rec = this.cells.get(cell);
    if (!rec) return;
    this.cells.delete(cell);
    this.stop(cell, rec.tweens);
  }

  /** Cells currently drifting (or registered while reduced motion holds them still). */
  get size(): number {
    return this.cells.size;
  }

  set frozen(on: boolean) {
    this._frozen = on;
    for (const rec of this.cells.values()) {
      for (const t of rec.tweens) {
        if (on) t.pause();
        else t.resume();
      }
    }
  }

  set reducedMotion(on: boolean) {
    if (on === this._reduced) return;
    this._reduced = on;
    for (const [cell, rec] of this.cells) {
      this.stop(cell, rec.tweens);
      rec.tweens = on ? [] : this.start(cell, rec.seed);
    }
  }

  destroy(): void {
    for (const cell of [...this.cells.keys()]) this.remove(cell);
  }

  private start(cell: SealedCell, seed: number): gsap.core.Tween[] {
    const out: gsap.core.Tween[] = [];
    cell.glyphs.forEach((g, i) => {
      const d = driftPlan(seed, i);
      const loop = (prop: 'x' | 'y', amp: number, period: number, phase: number) => {
        const t = gsap.fromTo(
          g.pivot,
          { [prop]: -amp },
          { [prop]: amp, duration: period / 2, ease: 'sine.inOut', yoyo: true, repeat: -1 },
        );
        t.totalTime(phase * period);
        if (this._frozen) t.pause();
        out.push(t);
      };
      loop('x', d.ax, d.px, d.phx);
      loop('y', d.ay, d.py, d.phy);
    });
    return out;
  }

  private stop(cell: SealedCell, tweens: gsap.core.Tween[]): void {
    for (const t of tweens) t.kill();
    if (cell.destroyed) return;
    for (const g of cell.glyphs) if (!g.destroyed) g.pivot.set(0, 0);
  }
}

// -----------------------------------------------------------------------------
// Reveal
// -----------------------------------------------------------------------------

/** Build-time state for one cell's reveal (mask disc, scramble state…). Opaque to callers. */
export interface RevealRig {
  readonly cell: SealedCell;
}

interface Rig extends RevealRig {
  readonly disc: PartSprite;
  readonly seed: number;
  /** Every glyph digit sprite, flattened in glyph order. */
  readonly digits: PartSprite[];
  /** Their own part keys (the sealed look). */
  readonly originals: string[];
}

const isRig = (r: RevealRig): r is Rig => 'disc' in r && 'digits' in r;

/**
 * Prepare a sealed cell for a reveal: called once at build time (replay `setup()`), for walked
 * cells only. May add children to `cell` (e.g. the mask disc). `holder` is the cell's parent
 * container in the fog layer (origin = cell centre), if a mask must live outside the cell.
 * The disc lives inside the cell (same local space as `RevealOptions.from`); `holder` is unused.
 */
export function prepareReveal(kit: ArtKit, cell: SealedCell, holder: Container, seed: number): RevealRig {
  void holder;
  const disc = kit.sprite('fog.disc');
  disc.label = 'reveal-disc';
  // Never drawn: it only becomes a (sprite) mask during the wipe.
  disc.renderable = false;
  disc.scale.set(0);
  cell.addChild(disc);
  const digits = cell.glyphs.flatMap((g) => g.children as PartSprite[]);
  const rig: Rig = { cell, disc, seed: seed >>> 0, digits, originals: digits.map((d) => d.part) };
  return rig;
}

export interface RevealOptions {
  /** Wipe origin in the cell's local space: the raider's feet (floor point minus cell centre). */
  from: { x: number; y: number };
  reducedMotion: boolean;
}

/**
 * The reveal on step, as a seek-safe timeline of length `REVEAL_DURATION`:
 * padlock pops (scale 1 → 1.3 → 0, 150 ms); circular wipe from `from`, radius 0 → cell diagonal
 * over 350 ms (power2.out); glyphs scramble 250 ms (a new hex digit every 40 ms, deterministic in
 * the rig's seed) then shrink into the centre and fade as the content appears. Ends with the fog
 * hidden. Reduced: padlock fades, fog cross-fades over 200 ms, no scramble.
 * It never shows content: the caller fades the true icon in at `REVEAL_CONTENT_AT`.
 *
 * Note `from` is in the SealedCell's own units: if the cell's holder is scaled by `k`, pass
 * `(floorPoint − cellCentre) / k`.
 */
export function revealTimeline(rig: RevealRig, opts: RevealOptions): gsap.core.Timeline {
  if (!isRig(rig)) throw new Error('fog.revealTimeline: rig was not made by prepareReveal()');
  const { cell, disc, digits, originals, seed } = rig;
  const tl = gsap.timeline();
  tl.to({}, { duration: REVEAL_DURATION }, 0);

  if (opts.reducedMotion) {
    // SPEC §9.6: no wipe, no scramble; padlock fades, fog cross-fades.
    tl.to(cell.padlock, { alpha: 0, duration: FOG.padlockPop, ease: 'none' }, 0);
    tl.to(cell.fog, { alpha: 0, duration: FOG.crossfade, ease: 'none' }, 0);
    tl.to(cell.glyphs, { alpha: 0, duration: FOG.crossfade, ease: 'none' }, 0);
  } else {
    // Padlock pops: 1 → 1.3 → 0.
    tl.to(cell.padlock.scale, { x: 1.3, y: 1.3, duration: 0.06, ease: 'power2.out' }, 0);
    tl.to(cell.padlock.scale, { x: 0, y: 0, duration: FOG.padlockPop - 0.06, ease: 'power2.in' }, 0.06);

    // Circular wipe: an inverse sprite mask on the fog sprite, on only while the wipe runs.
    disc.position.set(opts.from.x, opts.from.y);
    const fog = cell.fog;
    let masked = false;
    let p = 0;
    const wipe = {
      get p(): number {
        return p;
      },
      set p(v: number) {
        p = v;
        if (fog.destroyed || disc.destroyed) return;
        const want = v > 0;
        if (want !== masked) {
          masked = want;
          if (want) fog.setMask({ mask: disc, inverse: true });
          else fog.mask = null;
        }
        disc.scale.set(discScale(wipeRadius(v, cell.cellWidth, cell.cellHeight)));
      },
    };
    tl.fromTo(wipe, { p: 0 }, { p: 1, duration: FOG.wipe, ease: 'power2.out', immediateRender: false }, 0);

    // Scramble: frame 0 is the cell's own digits; then a new digit every 40 ms.
    let s = 0;
    let shown = 0;
    const scramble = {
      get s(): number {
        return s;
      },
      set s(v: number) {
        s = v;
        const frame = scrambleFrame(v * FOG.scramble);
        if (frame === shown && v > 0) return;
        shown = frame;
        const parts = scrambleParts(seed, originals, frame);
        digits.forEach((d, i) => {
          if (!d.destroyed) d.part = parts[i]!;
        });
      },
    };
    tl.fromTo(scramble, { s: 0 }, { s: 1, duration: FOG.scramble, ease: 'none', immediateRender: false }, 0);

    // Glyphs brighten while they scramble, then shrink into the centre and fade as the content
    // fades in (REVEAL_CONTENT_AT). They never take the content's shape.
    tl.to(cell.glyphs, { alpha: 0.6, duration: 0.08, ease: 'power1.out' }, 0);
    const converge = REVEAL_DURATION - REVEAL_CONTENT_AT;
    for (const g of cell.glyphs) {
      tl.to(g.position, { x: 0, y: 0, duration: converge, ease: 'power2.in' }, REVEAL_CONTENT_AT);
      tl.to(g.scale, { x: 0.35, y: 0.35, duration: converge, ease: 'power2.in' }, REVEAL_CONTENT_AT);
    }
    tl.to(cell.glyphs, { alpha: 0, duration: converge, ease: 'power1.in' }, REVEAL_CONTENT_AT);
  }

  tl.set(cell, { visible: false }, REVEAL_DURATION);
  return tl;
}

// -----------------------------------------------------------------------------
// Seal (editor): one cell rolling in under fog
// -----------------------------------------------------------------------------

/** Per-cell seal timing (s from the cell's start). */
export const SEAL_CELL = {
  /** Fog billows in. */
  fog: 0.42,
  /** Padlock clicks on (SPEC: pop in 120 ms). */
  padlockAt: 0.24,
  padlock: 0.12,
  /** Glyphs fade in to their sealed alpha. */
  glyphsAt: 0.3,
  glyphs: 0.3,
  /** Roll-in offset (px at scale 1) and starting scale. */
  roll: 22,
  from: 0.82,
} as const;

/** Length of `sealInTimeline`. */
export const SEAL_CELL_DURATION = Math.max(SEAL_CELL.fog, SEAL_CELL.padlockAt + SEAL_CELL.padlock, SEAL_CELL.glyphsAt + SEAL_CELL.glyphs);

export interface SealInOptions {
  reducedMotion: boolean;
  /** Unit direction the fog rolls toward (landscape: +x, portrait: +y). */
  dir: { x: number; y: number };
}

/**
 * One cell sealing (editor "Encrypt & seal", SPEC §9.3): the fog rolls in and billows to size,
 * the padlock clicks on (back.out, 120 ms), the glyphs fade in. Reduced motion (§9.6): fades
 * only, same timings. Animates the SealedCell's own x/y/scale/alpha: place it through a holder.
 * Ends in the exact sealed look (fog alpha 0.55 inside the cell, glyphs 0.25, padlock 1).
 */
export function sealInTimeline(cell: SealedCell, opts: SealInOptions): gsap.core.Timeline {
  const tl = gsap.timeline();
  const reduced = opts.reducedMotion;
  tl.set(cell, { visible: true, alpha: 0, x: 0, y: 0 }, 0);
  tl.set(cell.scale, { x: 1, y: 1 }, 0);
  tl.set(cell.fog, { alpha: FOG.alpha }, 0);
  tl.set(cell.glyphs, { alpha: 0 }, 0);
  if (reduced) {
    tl.set(cell.padlock, { alpha: 0 }, 0);
    tl.set(cell.padlock.scale, { x: 1, y: 1 }, 0);
    tl.to(cell, { alpha: 1, duration: SEAL_CELL.fog, ease: 'none' }, 0);
    tl.to(cell.padlock, { alpha: 1, duration: SEAL_CELL.padlock, ease: 'none' }, SEAL_CELL.padlockAt);
  } else {
    const { roll, from } = SEAL_CELL;
    tl.set(cell, { x: -opts.dir.x * roll, y: -opts.dir.y * roll }, 0);
    tl.set(cell.scale, { x: from, y: from }, 0);
    tl.set(cell.padlock, { alpha: 1 }, 0);
    tl.set(cell.padlock.scale, { x: 0, y: 0 }, 0);
    tl.to(cell, { alpha: 1, duration: SEAL_CELL.fog * 0.6, ease: 'power1.out' }, 0);
    tl.to(cell, { x: 0, y: 0, duration: SEAL_CELL.fog, ease: 'power3.out' }, 0);
    tl.to(cell.scale, { x: 1, y: 1, duration: SEAL_CELL.fog, ease: 'back.out(1.6)' }, 0);
    tl.to(cell.padlock.scale, { x: 1, y: 1, duration: SEAL_CELL.padlock, ease: 'back.out(3)' }, SEAL_CELL.padlockAt);
  }
  tl.to(cell.glyphs, { alpha: FOG.glyphAlpha, duration: SEAL_CELL.glyphs, ease: 'power1.out' }, SEAL_CELL.glyphsAt);
  return tl;
}

/** The finished sealed look, instantly (observer view, skipping a seal). */
export function setSealed(cell: SealedCell): void {
  gsap.killTweensOf([cell, cell.scale, cell.padlock, cell.padlock.scale, ...cell.glyphs]);
  cell.visible = true;
  cell.alpha = 1;
  cell.position.set(0, 0);
  cell.scale.set(1);
  cell.fog.alpha = FOG.alpha;
  cell.padlock.alpha = 1;
  cell.padlock.scale.set(1);
  cell.padlock.rotation = 0;
  for (const g of cell.glyphs) g.alpha = FOG.glyphAlpha;
}
