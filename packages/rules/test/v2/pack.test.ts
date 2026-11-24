import { describe, expect, it } from 'vitest';
import {
  PIECE_KINDS,
  kindCode,
  kindFromCode,
  packForkEvents,
  packLayout,
  packManifest,
  packRoute,
  unpackForkEvents,
  unpackLayout,
  unpackManifest,
  unpackRoute,
  type ForkEvent,
} from '../../src/v2';
import { rng } from '../rng';
import { C, P, R, bare, lay, randomCrew, randomLayout, randomRoute } from './helpers';

describe('v2 packing', () => {
  it('kind codes: low two bits element, high bit guard, guard + plain = empty', () => {
    expect(PIECE_KINDS.map(kindCode)).toEqual([4, 0, 1, 2, 3, 5, 6, 7]);
    for (const k of PIECE_KINDS) expect(kindFromCode(kindCode(k))).toBe(k);
    expect(() => kindFromCode(8)).toThrow(RangeError);
  });

  it('places fork j at bits 5j.. and the vault at bits 30–31', () => {
    expect(packLayout(lay([P('spike', 0), P('empty'), P('empty'), P('empty'), P('empty'), P('empty')], 0))).toBe(
      0b10000_10000_10000_10000_10000_00000,
    );
    const top = packLayout({ ...bare(3), forks: bare().forks.map(() => P('guardFrost', 3)) });
    expect(top).toBe(2 ** 32 - 1);
  });

  it('layout round-trips (random layouts and random 32-bit words)', () => {
    const rand = rng(0x1a70);
    for (let i = 0; i < 2000; i++) {
      const l = randomLayout(rand);
      expect(unpackLayout(packLayout(l))).toEqual(l);
      const n = Math.floor(rand() * 2 ** 32);
      expect(packLayout(unpackLayout(n))).toBe(n);
    }
  });

  it('route + crew: 14 route bits then 3 × 2 crew bits', () => {
    expect(packRoute(R(3, 0, 0, 0, 0, 0, 0), C('plain', 'plain', 'frost'))).toBe(3 | (3 << 18));
    const rand = rng(0x40e7);
    for (let i = 0; i < 2000; i++) {
      const route = randomRoute(rand);
      const crew = randomCrew(rand);
      const n = packRoute(route, crew);
      expect(n).toBeLessThan(2 ** 20);
      expect(unpackRoute(n)).toEqual({ route, crew });
    }
  });

  it('fork events: 2 bits each', () => {
    const ev: ForkEvent[] = ['clear', 'hit', 'weak', 'countered', 'clear', 'hit'];
    expect(packForkEvents(ev)).toBe(0b01_00_11_10_01_00);
    expect(unpackForkEvents(packForkEvents(ev))).toEqual(ev);
  });

  it('manifest: 3 bits per kind', () => {
    const m = { spike: 2, grate: 1, axe: 0, vent: 0, guardEmber: 0, guardIron: 0, guardFrost: 1 };
    expect(unpackManifest(packManifest(m))).toEqual(m);
    expect(() => packManifest({ ...m, spike: 7 })).toThrow(RangeError);
  });

  it('rejects out-of-range words', () => {
    expect(() => unpackLayout(2 ** 32)).toThrow(RangeError);
    expect(() => unpackLayout(-1)).toThrow(RangeError);
    expect(() => unpackRoute(2 ** 20)).toThrow(RangeError);
    expect(() => unpackForkEvents(2 ** 12)).toThrow(RangeError);
    expect(() => packForkEvents(['clear'])).toThrow(RangeError);
  });
});
