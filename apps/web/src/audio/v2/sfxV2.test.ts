import { existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SFX_CUE, SFX_V2_NAMES } from '@/art/v2/contracts';
import { SFX_BRIEF, SFX_DIR, SFX_NAMES } from '@/audio/names';
import { sfx } from '@/audio/sfx';
import { RISING_GAP_MS, RISING_SFX, SFX_V2_CARDS, risingRates } from './cards';
import { packF } from './gallery';

const PUBLIC = fileURLToPath(new URL('../../../public', import.meta.url));

describe('pack F sounds', () => {
  it('lists every v2 sound in SFX_NAMES with a brief', () => {
    for (const name of SFX_V2_NAMES) {
      expect(SFX_NAMES, name).toContain(name);
      const brief = SFX_BRIEF[name];
      expect(brief.use.length, name).toBeGreaterThan(0);
      expect(brief.seconds, name).toBeGreaterThan(0);
      expect(brief.seconds, name).toBeLessThanOrEqual(1);
    }
  });

  it('ships both encodings of every v2 sound, small and non-empty', () => {
    for (const name of SFX_V2_NAMES) {
      let pair = 0;
      for (const ext of ['ogg', 'mp3']) {
        const src = `${SFX_DIR}/${name}.${ext}`;
        const path = `${PUBLIC}${src}`;
        expect(existsSync(path), src).toBe(true);
        const size = statSync(path).size;
        expect(size, src).toBeGreaterThan(500);
        pair += size;
      }
      expect(pair, name).toBeLessThan(24 * 1024);
    }
  });

  it('gives every cue a sound that exists', () => {
    for (const n of Object.values(SFX_CUE)) expect(SFX_NAMES).toContain(n);
  });
});

describe('Audio v2 gallery cards', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('has one card per sound, in contract order, with its brief and cues', () => {
    expect(SFX_V2_CARDS.map((c) => c.name)).toEqual([...SFX_V2_NAMES]);
    const clang = SFX_V2_CARDS.find((c) => c.name === 'clang')!;
    expect(clang.id).toBe('sfx2-clang');
    expect(clang.use).toBe(SFX_BRIEF.clang.use);
    expect(clang.seconds).toBe(SFX_BRIEF.clang.seconds);
    expect(clang.cues).toEqual(['counterIron']);
    expect(SFX_V2_CARDS.flatMap((c) => c.cues).sort()).toEqual(Object.keys(SFX_CUE).sort());
  });

  it('rises by whole tones, starting at the recorded pitch', () => {
    const rates = risingRates(3);
    expect(rates[0]).toBe(1);
    expect(rates[1]).toBeCloseTo(2 ** (2 / 12), 6);
    expect(rates[2]).toBeCloseTo(2 ** (4 / 12), 6);
    for (const r of rates) expect(r).toBeLessThanOrEqual(4); // sfx.play clamps to 0.5..4
  });

  it('fills pack F with DOM entries only, one Play per sound and rising for clang and sizzle', () => {
    expect(packF.id).toBe('F');
    expect(packF.entries).toEqual([]);
    expect(packF.silhouetteUnits).toEqual([]);
    expect(packF.domEntries.map((e) => e.id)).toEqual(SFX_V2_NAMES.map((n) => `sfx2-${n}`));
    for (const e of packF.domEntries) {
      expect(e.section).toBe('Audio v2');
      const labels = (e.actions ?? []).map((a) => a.label);
      expect(labels[0]).toBe('Play');
      const rising = RISING_SFX.some((n) => e.id === `sfx2-${n}`);
      expect(labels.includes('Play ×3 rising'), e.id).toBe(rising);
    }
    expect([...RISING_SFX].sort()).toEqual(['clang', 'sizzle']);
  });

  it('plays the named sound, and three rising repeats spaced apart', () => {
    vi.useFakeTimers();
    const play = vi.spyOn(sfx, 'play').mockImplementation(() => {});
    const sizzle = packF.domEntries.find((e) => e.id === 'sfx2-sizzle')!;
    sizzle.actions!.find((a) => a.label === 'Play')!.run();
    expect(play).toHaveBeenLastCalledWith('sizzle');

    play.mockClear();
    sizzle.actions!.find((a) => a.label === 'Play ×3 rising')!.run();
    vi.advanceTimersByTime(RISING_GAP_MS * 2);
    expect(play.mock.calls.map(([n, o]) => [n, o?.rate])).toEqual(risingRates(3).map((rate) => ['sizzle', rate]));
  });
});
