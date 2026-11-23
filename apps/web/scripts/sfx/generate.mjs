#!/usr/bin/env node
// Squeakeasy SFX generator (SPEC §10).
//
// Synthesises every sound named in src/audio/names.ts with a small, deterministic sfxr-style synth
// (band-limited oscillators, ADSR, pitch glides / vibrato, biquad filters, soft clipping). No samples
// are used, so the output is original work, dedicated CC0 (see public/sfx/CREDITS.md).
//
// Usage:  pnpm --filter @squeakeasy/web sfx
// Env:    FFMPEG       ffmpeg binary (default: "ffmpeg" on PATH)
//         SFX_WAV_DIR  where intermediate WAVs go (default: <os tmp>/squeakeasy-sfx-wav)
//
// Output: public/sfx/<name>.ogg (Vorbis, ffmpeg's native encoder, dual-mono) and <name>.mp3 (LAME VBR).

import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB = resolve(HERE, '../..');
const NAMES_TS = join(WEB, 'src/audio/names.ts');
const OUT_DIR = join(WEB, 'public/sfx');
const WAV_DIR = process.env.SFX_WAV_DIR ?? join(tmpdir(), 'squeakeasy-sfx-wav');
const FFMPEG = process.env.FFMPEG ?? 'ffmpeg';

const SR = 44100;
const TAU = Math.PI * 2;

// ---------------------------------------------------------------------------------------------
// Deterministic randomness: one PRNG per sound, seeded from the sound's name, so editing one
// recipe never changes another sound.

function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------------------------
// Small helpers for pitch.

/** MIDI note number to Hz. */
const midi = (n) => 440 * 2 ** ((n - 69) / 12);

/** Piecewise exponential glide through [time, hz] points; returns f(t). */
function glide(points) {
  return (t) => {
    if (t <= points[0][0]) return points[0][1];
    for (let i = 1; i < points.length; i++) {
      const [t1, f1] = points[i];
      if (t <= t1) {
        const [t0, f0] = points[i - 1];
        const x = (t - t0) / (t1 - t0);
        return f0 * (f1 / f0) ** x;
      }
    }
    return points[points.length - 1][1];
  };
}

const asFn = (v) => (typeof v === 'function' ? v : () => v);

// ---------------------------------------------------------------------------------------------
// Oscillators (polyBLEP band-limited saw / square to keep the top end soft).

function polyBlep(t, dt) {
  if (t < dt) {
    const x = t / dt;
    return x + x - x * x - 1;
  }
  if (t > 1 - dt) {
    const x = (t - 1) / dt;
    return x * x + x + x + 1;
  }
  return 0;
}

function oscSample(wave, phase, dt, duty) {
  switch (wave) {
    case 'sine':
      return Math.sin(TAU * phase);
    case 'triangle':
      return phase < 0.5 ? 4 * phase - 1 : 3 - 4 * phase;
    case 'saw':
      return 2 * phase - 1 - polyBlep(phase, dt);
    case 'square': {
      let v = phase < duty ? 1 : -1;
      v += polyBlep(phase, dt);
      v -= polyBlep((phase - duty + 1) % 1, dt);
      return v;
    }
    default:
      throw new Error(`unknown wave ${wave}`);
  }
}

// ---------------------------------------------------------------------------------------------
// RBJ biquad low/high-pass with optionally time-varying cutoff.

function biquad(type) {
  let b0 = 1;
  let b1 = 0;
  let b2 = 0;
  let a1 = 0;
  let a2 = 0;
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  return {
    set(fc, q) {
      const f = Math.min(Math.max(fc, 10), SR * 0.45);
      const w = (TAU * f) / SR;
      const cos = Math.cos(w);
      const alpha = Math.sin(w) / (2 * q);
      const a0 = 1 + alpha;
      if (type === 'lp') {
        b0 = (1 - cos) / 2 / a0;
        b1 = (1 - cos) / a0;
        b2 = b0;
      } else {
        b0 = (1 + cos) / 2 / a0;
        b1 = -(1 + cos) / a0;
        b2 = b0;
      }
      a1 = (-2 * cos) / a0;
      a2 = (1 - alpha) / a0;
    },
    run(x) {
      const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1;
      x1 = x;
      y2 = y1;
      y1 = y;
      return y;
    },
  };
}

// ---------------------------------------------------------------------------------------------
// One synth voice.
//
// opts:
//   wave   'sine' | 'triangle' | 'saw' | 'square' | 'noise'
//   dur    seconds
//   freq   Hz or f(t) (ignored for noise)
//   duty   square duty (number or f(t)), default 0.5
//   vib    { depth: semitones, rate: Hz, delay: s }
//   env    { a, d, s, r } attack / decay / sustain level / release (seconds; decay is curved)
//   lp,hp  cutoff Hz or f(t);  lpQ, hpQ resonance (default 0.707)
//   gain   linear gain

function envelope({ a = 0.005, d = 0.05, s = 1, r = 0.02 }, dur) {
  return (t) => {
    let v;
    if (t < a) v = t / a;
    else if (t < a + d) {
      const x = 1 - (t - a) / d;
      v = s + (1 - s) * x * x;
    } else v = s;
    const relStart = dur - r;
    if (r > 0 && t > relStart) v *= Math.max(0, (dur - t) / r) ** 1.5;
    return v;
  };
}

function voice(opts, rng) {
  const { wave, dur, vib, gain = 1, lpQ = 0.707, hpQ = 0.707 } = opts;
  const n = Math.round(dur * SR);
  const out = new Float32Array(n);
  const freq = asFn(opts.freq ?? 440);
  const duty = asFn(opts.duty ?? 0.5);
  const env = typeof opts.env === 'function' ? opts.env : envelope(opts.env ?? {}, dur);
  const lpF = opts.lp === undefined ? null : asFn(opts.lp);
  const hpF = opts.hp === undefined ? null : asFn(opts.hp);
  const lp = lpF && biquad('lp');
  const lp2 = lpF && biquad('lp'); // cascaded: 24 dB/oct keeps noise gentle
  const hp = hpF && biquad('hp');
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    if ((i & 31) === 0) {
      if (lp) {
        lp.set(lpF(t), lpQ);
        lp2.set(lpF(t), 0.707);
      }
      if (hp) hp.set(hpF(t), hpQ);
    }
    let x;
    if (wave === 'noise') {
      x = rng() * 2 - 1;
    } else {
      let f = freq(t);
      if (vib && t >= (vib.delay ?? 0)) {
        const ramp = Math.min(1, (t - (vib.delay ?? 0)) / 0.08);
        f *= 2 ** ((vib.depth * ramp * Math.sin(TAU * vib.rate * t)) / 12);
      }
      const dt = f / SR;
      x = oscSample(wave, phase, dt, duty(t));
      phase += dt;
      if (phase >= 1) phase -= Math.floor(phase);
    }
    if (hp) x = hp.run(x);
    if (lp) x = lp2.run(lp.run(x));
    out[i] = x * env(t) * gain;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Buffer utilities.

const buffer = (seconds) => new Float32Array(Math.round(seconds * SR));

function mix(dst, src, atSeconds = 0, gain = 1) {
  const off = Math.round(atSeconds * SR);
  for (let i = 0; i < src.length && off + i < dst.length; i++) dst[off + i] += src[i] * gain;
  return dst;
}

const peakOf = (buf) => buf.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

function normalise(buf, targetDb) {
  const p = peakOf(buf);
  if (p === 0) throw new Error('silent buffer');
  const k = 10 ** (targetDb / 20) / p;
  for (let i = 0; i < buf.length; i++) buf[i] *= k;
}

function softClip(buf, drive) {
  const norm = Math.tanh(drive);
  for (let i = 0; i < buf.length; i++) buf[i] = Math.tanh(buf[i] * drive) / norm;
}

function fades(buf, seconds = 0.005) {
  const n = Math.min(Math.round(seconds * SR), Math.floor(buf.length / 2));
  for (let i = 0; i < n; i++) {
    const g = i / n;
    buf[i] *= g;
    buf[buf.length - 1 - i] *= g;
  }
}

function wav(buf) {
  const data = Buffer.alloc(buf.length * 2);
  for (let i = 0; i < buf.length; i++) {
    const s = Math.max(-1, Math.min(1, buf[i]));
    data.writeInt16LE(Math.round(s * 32767), i * 2);
  }
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write('WAVE', 8);
  h.write('fmt ', 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); // PCM
  h.writeUInt16LE(1, 22); // mono
  h.writeUInt32LE(SR, 24);
  h.writeUInt32LE(SR * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

// ---------------------------------------------------------------------------------------------
// Recipes. Each returns a mono Float32Array; `peakDb` is the final normalised peak (quiet,
// frequent sounds sit lower so nothing is harsh in a cosy game), `drive` the soft-clip amount.

const RECIPES = {
  // One soft hop landing on packed soil: a low sine thump with a whisper of dull grit.
  step: {
    peakDb: -9,
    render(rng) {
      const out = buffer(0.08);
      mix(out, voice({ wave: 'sine', dur: 0.075, freq: glide([[0, 150], [0.06, 55]]), env: { a: 0.003, d: 0.055, s: 0, r: 0.015 } }, rng));
      mix(out, voice({ wave: 'noise', dur: 0.04, env: { a: 0.002, d: 0.03, s: 0, r: 0.008 }, lp: 650, hp: 90 }, rng), 0, 0.4);
      return out;
    },
  },

  // A tiny hummed "hmm?": nasal low-passed square, dips then rises at the end.
  hmm: {
    peakDb: -7,
    render(rng) {
      const dur = 0.35;
      const out = buffer(dur);
      const freq = glide([[0, 430], [0.16, 400], [0.33, 600]]);
      const vib = { depth: 0.25, rate: 6, delay: 0.08 };
      const env = { a: 0.035, d: 0.1, s: 0.8, r: 0.09 };
      mix(out, voice({ wave: 'square', duty: 0.38, dur, freq, vib, env, lp: 1300, lpQ: 1.4 }, rng), 0, 0.6);
      mix(out, voice({ wave: 'sine', dur, freq, vib, env }, rng), 0, 0.7);
      return out;
    },
  },

  // Trap mechanism catches: a dry two-part metal "ka-chik".
  trapClick: {
    peakDb: -5,
    render(rng) {
      const out = buffer(0.12);
      mix(out, voice({ wave: 'noise', dur: 0.016, env: { a: 0.0005, d: 0.012, s: 0, r: 0.002 }, hp: 1500, lp: 6000 }, rng), 0, 0.8);
      mix(out, voice({ wave: 'square', dur: 0.05, freq: 2300, env: { a: 0.001, d: 0.04, s: 0, r: 0.008 }, lp: 4500 }, rng), 0, 0.2);
      mix(out, voice({ wave: 'sine', dur: 0.045, freq: 3420, env: { a: 0.001, d: 0.035, s: 0, r: 0.008 } }, rng), 0, 0.15);
      mix(out, voice({ wave: 'noise', dur: 0.022, env: { a: 0.0005, d: 0.018, s: 0, r: 0.003 }, hp: 900, lp: 4500 }, rng), 0.038, 0.5);
      mix(out, voice({ wave: 'sine', dur: 0.04, freq: glide([[0, 650], [0.03, 300]]), env: { a: 0.001, d: 0.03, s: 0, r: 0.008 } }, rng), 0.038, 0.45);
      return out;
    },
  },

  // Trap fires: a quick crack, a falling rope twang and a low thud.
  snap: {
    peakDb: -3,
    render(rng) {
      const out = buffer(0.25);
      mix(out, voice({ wave: 'noise', dur: 0.06, env: { a: 0.0005, d: 0.05, s: 0, r: 0.008 }, lp: glide([[0, 6500], [0.05, 1100]]), hp: 300 }, rng), 0, 0.9);
      mix(out, voice({ wave: 'saw', dur: 0.18, freq: glide([[0, 330], [0.15, 105]]), env: { a: 0.001, d: 0.13, s: 0, r: 0.04 }, lp: 1700 }, rng), 0.004, 0.35);
      mix(out, voice({ wave: 'sine', dur: 0.21, freq: glide([[0, 165], [0.16, 52]]), env: { a: 0.002, d: 0.16, s: 0, r: 0.04 } }, rng), 0.01, 0.85);
      return out;
    },
  },

  // Soft dust puff: noise through a closing low-pass, with a gentle low "whump".
  poof: {
    peakDb: -4,
    render(rng) {
      const out = buffer(0.3);
      mix(out, voice({ wave: 'noise', dur: 0.3, env: { a: 0.018, d: 0.24, s: 0, r: 0.05 }, lp: glide([[0, 2600], [0.3, 320]]), hp: 110 }, rng));
      mix(out, voice({ wave: 'sine', dur: 0.18, freq: glide([[0, 115], [0.16, 62]]), env: { a: 0.01, d: 0.15, s: 0, r: 0.03 } }, rng), 0, 0.55);
      return out;
    },
  },

  // Cute pained squeak: fast rise and fall with a fluttery vibrato.
  eep: {
    peakDb: -6,
    render(rng) {
      const dur = 0.18;
      const out = buffer(dur);
      const freq = glide([[0, 1450], [0.055, 2250], [0.17, 1650]]);
      const vib = { depth: 0.5, rate: 26, delay: 0.03 };
      const env = { a: 0.008, d: 0.05, s: 0.7, r: 0.07 };
      mix(out, voice({ wave: 'sine', dur, freq, vib, env }, rng), 0, 0.75);
      mix(out, voice({ wave: 'square', dur, freq, vib, env, lp: 3400 }, rng), 0, 0.22);
      return out;
    },
  },

  // Hollow cartoon bonk: a quick pitch drop on a sine/triangle body plus an inharmonic overtone.
  bonk: {
    peakDb: -3,
    render(rng) {
      const out = buffer(0.22);
      const body = glide([[0, 540], [0.025, 330], [0.21, 295]]);
      const env = { a: 0.001, d: 0.2, s: 0, r: 0.02 };
      mix(out, voice({ wave: 'sine', dur: 0.22, freq: body, env }, rng), 0, 0.75);
      mix(out, voice({ wave: 'triangle', dur: 0.22, freq: body, env, lp: 2200 }, rng), 0, 0.4);
      mix(out, voice({ wave: 'sine', dur: 0.08, freq: (t) => body(t) * 2.43, env: { a: 0.001, d: 0.06, s: 0, r: 0.015 } }, rng), 0, 0.3);
      mix(out, voice({ wave: 'noise', dur: 0.014, env: { a: 0.0005, d: 0.01, s: 0, r: 0.003 }, lp: 2400 }, rng), 0, 0.35);
      return out;
    },
  },

  // Bright coin "ti-ting": B5 then a ringing E6.
  coin: {
    peakDb: -4,
    render(rng) {
      const out = buffer(0.25);
      const note = (f, at, dur, env) => {
        mix(out, voice({ wave: 'sine', dur, freq: f, env }, rng), at, 0.6);
        mix(out, voice({ wave: 'square', duty: 0.25, dur, freq: f, env, lp: 5500 }, rng), at, 0.22);
        mix(out, voice({ wave: 'sine', dur, freq: f * 2, env: { ...env, d: env.d * 0.5 } }, rng), at, 0.1);
      };
      note(987.77, 0, 0.07, { a: 0.001, d: 0.05, s: 0.3, r: 0.015 });
      note(1318.51, 0.06, 0.19, { a: 0.001, d: 0.17, s: 0, r: 0.02 });
      return out;
    },
  },

  // Small padlock springs open: tiny click, an upward "pop" and a springy ping.
  padlockPop: {
    peakDb: -4,
    render(rng) {
      const out = buffer(0.15);
      mix(out, voice({ wave: 'noise', dur: 0.01, env: { a: 0.0005, d: 0.008, s: 0, r: 0.0015 }, hp: 2000, lp: 6000 }, rng), 0, 0.55);
      mix(out, voice({ wave: 'sine', dur: 0.08, freq: glide([[0, 340], [0.05, 1100]]), env: { a: 0.002, d: 0.07, s: 0, r: 0.01 } }, rng), 0.005, 0.9);
      mix(out, voice({ wave: 'triangle', dur: 0.12, freq: 1900, vib: { depth: 1, rate: 38 }, env: { a: 0.002, d: 0.1, s: 0, r: 0.02 }, lp: 4000 }, rng), 0.025, 0.3);
      return out;
    },
  },

  // Soft airy whoosh: band-limited noise swelling in and out with a moving filter.
  fogWhoosh: {
    peakDb: -6,
    drive: 1,
    render(rng) {
      const dur = 0.5;
      const out = buffer(dur);
      const env = (t) => {
        const x = t / dur;
        return x < 0.42 ? Math.sin((x / 0.42) * (Math.PI / 2)) ** 2 : Math.cos(((x - 0.42) / 0.58) * (Math.PI / 2)) ** 2;
      };
      mix(out, voice({ wave: 'noise', dur, env, lp: glide([[0, 450], [0.22, 1700], [0.5, 550]]), lpQ: 0.9, hp: 150 }, rng));
      mix(out, voice({ wave: 'noise', dur, env, lp: 3200, hp: 1400 }, rng), 0, 0.1);
      return out;
    },
  },

  // Heavy vault lock rattles once: a handful of irregular low metal clanks.
  lockRattle: {
    peakDb: -3,
    render(rng) {
      const out = buffer(0.3);
      const hits = [
        [0, 1],
        [0.045, 0.65],
        [0.088, 0.85],
        [0.148, 0.55],
        [0.2, 0.38],
      ];
      for (const [at, g] of hits) {
        const j = 1 + (rng() - 0.5) * 0.12;
        const when = at + (rng() - 0.5) * 0.006;
        mix(out, voice({ wave: 'noise', dur: 0.035, env: { a: 0.0005, d: 0.03, s: 0, r: 0.004 }, hp: 900, lp: 4200, lpQ: 2 }, rng), when, 0.45 * g);
        mix(out, voice({ wave: 'square', duty: 0.35, dur: 0.05, freq: 140 * j, env: { a: 0.001, d: 0.045, s: 0, r: 0.005 }, lp: 850 }, rng), when, 0.55 * g);
        mix(out, voice({ wave: 'sine', dur: 0.06, freq: 1150 * j, env: { a: 0.001, d: 0.055, s: 0, r: 0.005 } }, rng), when, 0.1 * g);
      }
      return out;
    },
  },

  // Snare roll: hits accelerate from ~9/s to ~35/s while growing louder; no closing accent.
  drumRoll: {
    peakDb: -3,
    render(rng) {
      const dur = 1.2;
      const out = buffer(dur);
      let t = 0;
      let k = 0;
      while (t < dur - 0.03) {
        const p = t / dur;
        const g = (0.22 + 0.78 * p ** 1.4) * (k % 2 ? 0.9 : 1) * (0.94 + rng() * 0.06);
        const when = t + (rng() - 0.5) * 0.004;
        mix(out, voice({ wave: 'noise', dur: 0.09, env: { a: 0.0005, d: 0.07, s: 0, r: 0.02 }, hp: 350, lp: 4800 }, rng), when, 0.8 * g);
        mix(out, voice({ wave: 'triangle', dur: 0.04, freq: glide([[0, 215], [0.035, 170]]), env: { a: 0.0005, d: 0.035, s: 0, r: 0.005 }, lp: 1500 }, rng), when, 0.45 * g);
        const interval = Math.max(0.028, 0.11 * Math.exp(-2.4 * p));
        t += interval;
        k++;
      }
      return out;
    },
  },

  // Happy vault fanfare: rising G4-C5-E5-G5 pickup into a held, vibrato C6 over an E/G chord.
  fanfare: {
    peakDb: -3,
    render(rng) {
      const dur = 1.4;
      const out = buffer(dur);
      const brass = (n, at, len, env, vib, g) => {
        const f = midi(n);
        const bloom = (t) => 1200 + 2200 * Math.min(1, t / 0.04) * (0.55 + 0.45 * Math.exp(-t / 0.25));
        mix(out, voice({ wave: 'saw', dur: len, freq: f, vib, env, lp: bloom }, rng), at, 0.45 * g);
        mix(out, voice({ wave: 'square', duty: 0.3, dur: len, freq: f, vib, env, lp: bloom }, rng), at, 0.25 * g);
        mix(out, voice({ wave: 'sine', dur: len, freq: f, vib, env }, rng), at, 0.35 * g);
      };
      const short = { a: 0.006, d: 0.05, s: 0.6, r: 0.03 };
      [67, 72, 76, 79].forEach((n, i) => brass(n, i * 0.125, 0.12, short, undefined, 0.85));
      const held = { a: 0.012, d: 0.15, s: 0.72, r: 0.4 };
      const hold = dur - 0.52;
      brass(84, 0.52, hold, held, { depth: 0.22, rate: 5.5, delay: 0.18 }, 1);
      mix(out, voice({ wave: 'triangle', dur: hold, freq: midi(76), env: held, lp: 2500 }, rng), 0.52, 0.28);
      mix(out, voice({ wave: 'triangle', dur: hold, freq: midi(79), env: held, lp: 2500 }, rng), 0.52, 0.24);
      mix(out, voice({ wave: 'sine', dur: hold, freq: midi(60), env: held }, rng), 0.52, 0.22);
      return out;
    },
  },

  // Sad trombone-ish "wah wah waaah": G4, F#4, F4 with a wah filter; the last note droops and wobbles.
  sadSting: {
    peakDb: -3,
    render(rng) {
      const dur = 1.1;
      const out = buffer(dur);
      const horn = (freq, at, len, env, vib, wah) => {
        mix(out, voice({ wave: 'saw', dur: len, freq, vib, env, lp: wah, lpQ: 2.2 }, rng), at, 0.55);
        mix(out, voice({ wave: 'triangle', dur: len, freq, vib, env }, rng), at, 0.4);
      };
      const wahShort = (len) => (t) => 380 + 1300 * Math.min(1, t / 0.07) * Math.max(0, 1 - Math.max(0, t - 0.07) / (len * 0.9));
      const shortEnv = { a: 0.03, d: 0.05, s: 0.85, r: 0.06 };
      horn(midi(67), 0, 0.27, shortEnv, undefined, wahShort(0.27));
      horn(midi(66), 0.28, 0.27, shortEnv, undefined, wahShort(0.27));
      const lastLen = dur - 0.56;
      const droop = glide([[0, midi(65)], [0.3, midi(65)], [lastLen, midi(63.6)]]);
      const wahLong = (t) => 420 + 1100 * Math.min(1, t / 0.08) * (0.55 + 0.45 * Math.sin(TAU * 3 * t)) * Math.max(0.15, 1 - t / lastLen);
      horn(droop, 0.56, lastLen, { a: 0.03, d: 0.08, s: 0.85, r: 0.3 }, { depth: 0.45, rate: 5.5, delay: 0.1 }, wahLong);
      return out;
    },
  },

  // Soft UI tick: a tiny, short sine blip.
  uiClick: {
    peakDb: -10,
    render(rng) {
      const out = buffer(0.05);
      mix(out, voice({ wave: 'sine', dur: 0.032, freq: glide([[0, 1500], [0.03, 1100]]), env: { a: 0.0008, d: 0.025, s: 0, r: 0.006 } }, rng));
      mix(out, voice({ wave: 'noise', dur: 0.006, env: { a: 0.0005, d: 0.004, s: 0, r: 0.001 }, hp: 1500, lp: 4000 }, rng), 0, 0.15);
      return out;
    },
  },

  // ---- P3 pack F (Crews & Kinds): element counters, guards, sniff, scout, revenge. ----

  // Ember melts frost: a bright hiss that swells and dies away, a scatter of tiny crackles (denser
  // early) and a soft steamy undertone.
  sizzle: {
    peakDb: -3,
    drive: 1.1,
    render(rng) {
      const dur = 0.45;
      const out = buffer(dur);
      mix(out, voice({ wave: 'noise', dur, env: { a: 0.02, d: 0.12, s: 0.55, r: 0.22 }, hp: glide([[0, 2200], [dur, 3600]]), lp: 6500 }, rng), 0, 0.7);
      mix(out, voice({ wave: 'noise', dur: 0.3, env: { a: 0.03, d: 0.1, s: 0.4, r: 0.15 }, lp: 1200, hp: 300 }, rng), 0, 0.2);
      let t = 0.01;
      while (t < dur - 0.06) {
        const g = (0.35 + rng() * 0.65) * (1 - t / dur);
        const f = 1800 + rng() * 2600;
        mix(out, voice({ wave: 'noise', dur: 0.006, env: { a: 0.0003, d: 0.004, s: 0, r: 0.001 }, hp: f * 0.6, lp: f * 1.6, lpQ: 1.5 }, rng), t, 1.5 * g);
        t += 0.012 + rng() * 0.045 * (0.5 + t / dur);
      }
      return out;
    },
  },

  // Frost locks iron: tiny ice ticks that speed up as the frost spreads, a quick upward glint, then
  // a glassy A6 ping with an inharmonic partial that rings out.
  freeze: {
    peakDb: -5,
    render(rng) {
      const dur = 0.5;
      const out = buffer(dur);
      let t = 0.004;
      while (t < 0.2) {
        const g = (0.4 + 0.6 * (t / 0.2)) * (0.7 + rng() * 0.3);
        const f = 3000 + rng() * 3500;
        mix(out, voice({ wave: 'noise', dur: 0.005, env: { a: 0.0003, d: 0.0035, s: 0, r: 0.001 }, hp: f * 0.7, lp: f * 1.5 }, rng), t, 0.8 * g);
        t += Math.max(0.007, 0.03 * Math.exp(-6 * t)) * (0.7 + rng() * 0.6);
      }
      mix(out, voice({ wave: 'noise', dur: 0.24, env: { a: 0.04, d: 0.1, s: 0.5, r: 0.08 }, hp: 5000, lp: 11000 }, rng), 0, 0.12);
      mix(out, voice({ wave: 'sine', dur: 0.05, freq: glide([[0, 1600], [0.045, 2600]]), env: { a: 0.002, d: 0.04, s: 0, r: 0.008 } }, rng), 0.165, 0.25);
      const ping = 0.2;
      const len = dur - ping;
      const f0 = midi(93);
      const vib = { depth: 0.06, rate: 7, delay: 0.05 };
      mix(out, voice({ wave: 'sine', dur: len, freq: f0, vib, env: { a: 0.001, d: len * 0.9, s: 0, r: 0.05 } }, rng), ping, 0.6);
      mix(out, voice({ wave: 'triangle', dur: len * 0.6, freq: f0, env: { a: 0.001, d: len * 0.5, s: 0, r: 0.03 }, lp: 6000 }, rng), ping, 0.15);
      mix(out, voice({ wave: 'sine', dur: 0.16, freq: f0 * 2.76, env: { a: 0.001, d: 0.14, s: 0, r: 0.02 } }, rng), ping, 0.2);
      return out;
    },
  },

  // Iron shrugs off a blow: a bright strike over free-bar partials (1, 2.76, 5.4, 8.93) that ring out
  // with a slight beat from a detuned twin, and a short dull body knock.
  clang: {
    peakDb: -3,
    render(rng) {
      const out = buffer(0.35);
      mix(out, voice({ wave: 'noise', dur: 0.02, env: { a: 0.0003, d: 0.016, s: 0, r: 0.003 }, hp: 2500, lp: 9000 }, rng), 0, 0.4);
      const f0 = 523;
      const partials = [
        [1, 0.55, 0.34],
        [2.76, 0.35, 0.24],
        [5.4, 0.2, 0.12],
        [8.93, 0.1, 0.06],
      ];
      for (const [ratio, g, len] of partials) {
        const env = { a: 0.0008, d: len - 0.02, s: 0, r: 0.02 };
        mix(out, voice({ wave: 'sine', dur: len, freq: f0 * ratio, env }, rng), 0, g);
        mix(out, voice({ wave: 'sine', dur: len, freq: f0 * ratio * 1.004, env }, rng), 0, g * 0.5);
      }
      mix(out, voice({ wave: 'square', duty: 0.3, dur: 0.06, freq: glide([[0, 300], [0.05, 240]]), env: { a: 0.0005, d: 0.05, s: 0, r: 0.008 }, lp: 1800 }, rng), 0, 0.3);
      return out;
    },
  },

  // Guard's alert: a lower, gruffer cousin of eep. Same rise-and-fall shape an octave-ish down, a
  // sub-octave saw for grit, a slower rough flutter and a breathy rasp.
  guardSqueak: {
    peakDb: -7,
    render(rng) {
      const dur = 0.25;
      const out = buffer(dur);
      const freq = glide([[0, 640], [0.06, 980], [0.24, 760]]);
      const vib = { depth: 0.8, rate: 17, delay: 0.02 };
      const env = { a: 0.01, d: 0.06, s: 0.75, r: 0.09 };
      mix(out, voice({ wave: 'square', duty: 0.3, dur, freq, vib, env, lp: 2400, lpQ: 1.6 }, rng), 0, 0.45);
      mix(out, voice({ wave: 'saw', dur, freq: (t) => freq(t) * 0.5, vib, env, lp: 1400 }, rng), 0, 0.25);
      mix(out, voice({ wave: 'sine', dur, freq, vib, env }, rng), 0, 0.5);
      mix(out, voice({ wave: 'noise', dur: 0.12, env: { a: 0.01, d: 0.08, s: 0, r: 0.02 }, hp: 600, lp: 2200 }, rng), 0, 0.12);
      return out;
    },
  },

  // Two quick nose sniffs: breathy noise that swells and cuts off, the filter opening as air rushes
  // in; the second sniff a touch higher and stronger.
  sniff: {
    peakDb: -6,
    drive: 1,
    render(rng) {
      const out = buffer(0.3);
      const inhale = (at, len, lift, g) => {
        const env = (t) => {
          const x = t / len;
          return x < 0.7 ? (x / 0.7) ** 1.6 : Math.max(0, 1 - (x - 0.7) / 0.3) ** 2;
        };
        mix(out, voice({ wave: 'noise', dur: len, env, hp: 1400 * lift, lp: glide([[0, 2600 * lift], [len, 5200 * lift]]), lpQ: 1.2 }, rng), at, g);
        mix(out, voice({ wave: 'noise', dur: len, env, hp: 400, lp: 1100 }, rng), at, 0.25 * g);
      };
      inhale(0.01, 0.09, 1, 0.85);
      inhale(0.15, 0.12, 1.12, 1);
      return out;
    },
  },

  // Scout dashes ahead: a quick patter of tiny paw ticks (alternating feet, slightly uneven) that
  // comes in, peaks and trails off.
  scoutPatter: {
    peakDb: -6,
    render(rng) {
      const dur = 0.6;
      const out = buffer(dur);
      let t = 0.006;
      let k = 0;
      while (t < dur - 0.04) {
        const p = t / dur;
        const g = (0.4 + 0.6 * Math.sin(Math.PI * p)) * (k % 2 ? 0.8 : 1) * (0.9 + rng() * 0.1);
        const when = t + (rng() - 0.5) * 0.006;
        const j = 1 + (rng() - 0.5) * 0.15;
        mix(out, voice({ wave: 'sine', dur: 0.022, freq: glide([[0, 1100 * j], [0.018, 480 * j]]), env: { a: 0.0008, d: 0.016, s: 0, r: 0.005 } }, rng), when, 0.6 * g);
        mix(out, voice({ wave: 'noise', dur: 0.01, env: { a: 0.0004, d: 0.007, s: 0, r: 0.002 }, hp: 1500, lp: 5000 }, rng), when, 0.4 * g);
        t += 0.036 + rng() * 0.01;
        k++;
      }
      return out;
    },
  },

  // Revenge stamp: a cheeky "da-da-DAAH!" in brass. Staccato G4 and B-flat4 pickups scoop up into a
  // punchy held C5 with a wink of vibrato, an E5 under it and a low C thump.
  revengeSting: {
    peakDb: -3,
    render(rng) {
      const dur = 0.9;
      const out = buffer(dur);
      const brass = (freq, at, len, env, vib, g) => {
        const bloom = (t) => 1100 + 2400 * Math.min(1, t / 0.035) * (0.5 + 0.5 * Math.exp(-t / 0.2));
        mix(out, voice({ wave: 'saw', dur: len, freq, vib, env, lp: bloom }, rng), at, 0.45 * g);
        mix(out, voice({ wave: 'square', duty: 0.3, dur: len, freq, vib, env, lp: bloom }, rng), at, 0.25 * g);
        mix(out, voice({ wave: 'sine', dur: len, freq, vib, env }, rng), at, 0.35 * g);
      };
      const stab = { a: 0.005, d: 0.04, s: 0.55, r: 0.025 };
      brass(midi(67), 0, 0.09, stab, undefined, 0.8);
      brass(midi(70), 0.12, 0.09, stab, undefined, 0.85);
      const at = 0.27;
      const len = dur - at;
      const held = { a: 0.01, d: 0.12, s: 0.7, r: 0.3 };
      const scoop = glide([[0, midi(70.8)], [0.06, midi(72)]]);
      brass(scoop, at, len, held, { depth: 0.3, rate: 6, delay: 0.2 }, 1);
      mix(out, voice({ wave: 'triangle', dur: len, freq: midi(76), env: held, lp: 2500 }, rng), at + 0.01, 0.22);
      mix(out, voice({ wave: 'sine', dur: 0.25, freq: glide([[0, midi(48) * 1.5], [0.04, midi(48)]]), env: { a: 0.002, d: 0.22, s: 0, r: 0.03 } }, rng), at, 0.5);
      return out;
    },
  },
};

// ---------------------------------------------------------------------------------------------
// Read the contract (names + brief) from src/audio/names.ts without importing TypeScript.

function readContract() {
  const src = readFileSync(NAMES_TS, 'utf8');
  const list = src.match(/SFX_NAMES\s*=\s*\[([\s\S]*?)\]\s*as const/);
  if (!list) throw new Error(`could not find SFX_NAMES in ${NAMES_TS}`);
  const names = [...list[1].matchAll(/'([A-Za-z0-9]+)'/g)].map((m) => m[1]);
  const brief = {};
  for (const m of src.matchAll(/^\s*([A-Za-z0-9]+):\s*\{\s*use:\s*'[^']*',\s*seconds:\s*([0-9.]+)\s*\}/gm)) {
    brief[m[1]] = Number(m[2]);
  }
  return { names, brief };
}

function ffmpeg(args) {
  execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: ['ignore', 'inherit', 'inherit'] });
}

function main() {
  const { names, brief } = readContract();
  const missing = names.filter((n) => !RECIPES[n]);
  const extra = Object.keys(RECIPES).filter((n) => !names.includes(n));
  if (missing.length || extra.length) {
    throw new Error(`recipes out of sync with names.ts. missing: [${missing}] extra: [${extra}]`);
  }
  mkdirSync(WAV_DIR, { recursive: true });
  mkdirSync(OUT_DIR, { recursive: true });

  const rows = [];
  let total = 0;
  for (const name of names) {
    const recipe = RECIPES[name];
    const rng = mulberry32(fnv1a(name));
    const buf = recipe.render(rng);
    normalise(buf, 0);
    softClip(buf, recipe.drive ?? 1.3);
    fades(buf);
    normalise(buf, recipe.peakDb ?? -3);

    const wavPath = join(WAV_DIR, `${name}.wav`);
    writeFileSync(wavPath, wav(buf));
    const ogg = join(OUT_DIR, `${name}.ogg`);
    const mp3 = join(OUT_DIR, `${name}.mp3`);
    const common = ['-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact'];
    // ffmpeg's native Vorbis encoder only accepts stereo, so upmix to identical channels at full level.
    ffmpeg(['-i', wavPath, '-af', 'pan=stereo|c0=c0|c1=c0', '-c:a', 'vorbis', '-strict', '-2', '-q:a', '5', ...common, ogg]);
    ffmpeg(['-i', wavPath, '-c:a', 'libmp3lame', '-q:a', '4', ...common, mp3]);

    const oggSize = statSync(ogg).size;
    const mp3Size = statSync(mp3).size;
    total += oggSize + mp3Size;
    rows.push({
      name,
      brief: brief[name] ?? NaN,
      seconds: buf.length / SR,
      peakDb: 20 * Math.log10(peakOf(buf)),
      oggKB: oggSize / 1024,
      mp3KB: mp3Size / 1024,
    });
  }

  const pad = (s, w) => String(s).padEnd(w);
  const num = (v, d, w) => v.toFixed(d).padStart(w);
  console.log(`${pad('name', 12)} ${'brief s'.padStart(8)} ${'len s'.padStart(7)} ${'peak dB'.padStart(8)} ${'ogg KB'.padStart(7)} ${'mp3 KB'.padStart(7)}`);
  for (const r of rows) {
    console.log(`${pad(r.name, 12)} ${num(r.brief, 2, 8)} ${num(r.seconds, 3, 7)} ${num(r.peakDb, 1, 8)} ${num(r.oggKB, 1, 7)} ${num(r.mp3KB, 1, 7)}`);
  }
  console.log(`\n${rows.length} sounds, ${(total / 1024).toFixed(1)} KB total in ${OUT_DIR}`);
}

main();
