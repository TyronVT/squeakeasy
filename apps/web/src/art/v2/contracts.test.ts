import { describe, expect, it } from 'vitest';
import { BEATS, ELEMENTS, HAZARD_ELEMENTS, PIECES, PLACED_KINDS } from '@squeakeasy/rules/v2';
import { SFX_NAMES } from '@/audio/names';
import {
  BURST_FOR,
  COUNTER_LOOK,
  CREW_WEAPON,
  ELEMENT_HAZARD_KINDS,
  ELEMENT_TONE,
  GUARD_ELEMENT,
  GUARD_KINDS,
  HAZARD_KINDS,
  SFX_CUE,
  SFX_V2_NAMES,
  elementCss,
  scoutResultFromMask,
} from './contracts';
import { C } from '../tokens';

describe('P3 asset pack contracts', () => {
  it('covers every placed piece kind exactly once across hazards and guards', () => {
    expect([...HAZARD_KINDS, ...GUARD_KINDS].sort()).toEqual([...PLACED_KINDS].sort());
  });

  it('agrees with the rules on each piece element', () => {
    for (const k of ELEMENT_HAZARD_KINDS) expect(PIECES[k].guard).toBe(false);
    for (const k of GUARD_KINDS) expect(PIECES[k].element).toBe(GUARD_ELEMENT[k]);
    expect(PIECES.spike.element).toBe('plain');
  });

  it('gives each element hazard the counter look of the element that beats it', () => {
    const beatenBy = (el: string) => (Object.keys(BEATS) as (keyof typeof BEATS)[]).find((a) => BEATS[a] === el);
    const look = { ember: 'doused', iron: 'frozen', frost: 'melted' } as const;
    for (const k of ELEMENT_HAZARD_KINDS) {
      const el = PIECES[k].element as keyof typeof look;
      expect(COUNTER_LOOK[k]).toBe(look[el]);
      expect(beatenBy(el)).toBeDefined();
    }
  });

  it('has a tone, a weapon and a burst for every element', () => {
    for (const el of ELEMENTS) {
      expect(ELEMENT_TONE[el]).toBeDefined();
      expect(CREW_WEAPON[el]).toBeDefined();
      expect(elementCss(el)).toMatch(/^#[0-9a-f]{6}$/);
    }
    for (const el of HAZARD_ELEMENTS) expect(BURST_FOR[el]).toBeDefined();
  });

  it('keeps reserved colours out of the element palette (SPEC §7.2)', () => {
    const reserved: number[] = [C.trapRed, C.vaultGold, C.cipher];
    for (const el of ELEMENTS) for (const v of Object.values(ELEMENT_TONE[el])) expect(reserved).not.toContain(v);
  });

  it('reads a 3-bit scout mask in fork order', () => {
    expect(scoutResultFromMask(0)).toEqual(['clear', 'clear', 'clear']);
    expect(scoutResultFromMask(0b101)).toEqual(['blocked', 'clear', 'blocked']);
    expect(scoutResultFromMask(0b010)).toEqual(['clear', 'blocked', 'clear']);
  });

  it('names new sounds that do not clash with the existing ones and cues only those', () => {
    expect(new Set(SFX_V2_NAMES).size).toBe(SFX_V2_NAMES.length);
    for (const cue of Object.values(SFX_CUE)) expect(SFX_V2_NAMES).toContain(cue);
    // Before pack F lands none of them exist; after, all of them do. Never a half-added list.
    const present = SFX_V2_NAMES.filter((n) => (SFX_NAMES as readonly string[]).includes(n));
    expect([0, SFX_V2_NAMES.length]).toContain(present.length);
  });
});
