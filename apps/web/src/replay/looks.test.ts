import { describe, expect, it } from 'vitest';
import { ELEMENTS, PIECE_KINDS, resolveRaid, type Crew, type Lane, type Layout } from '@squeakeasy/rules/v2';
import { beatenBy, forkLooks, hurts, leadIndexAt, raiderLook } from './looks';

const route: Lane[] = [0, 0, 0, 0, 0, 0, 0];
const one = (kind: Layout['forks'][number]['kind'], lane: Lane = 0): Layout => ({
  forks: [{ kind, lane }, ...Array.from({ length: 5 }, () => ({ kind: 'empty' as const, lane: 0 as Lane }))],
  vault: 3,
});
const look0 = (crew: Crew, layout: Layout) => raiderLook(route, crew, resolveRaid(route, crew, layout, 1600, 900), 0)!;

describe('raiderLook', () => {
  it('clear fork: nothing drawn', () => {
    expect(look0(['iron', 'plain', 'plain'], one('empty'))).toMatchObject({ style: 'clear', show: null, burst: null });
  });

  it('countered: the element the lead beats, with the lead’s burst', () => {
    expect(look0(['iron', 'plain', 'plain'], one('grate'))).toMatchObject({ style: 'counter', burst: 'iron', show: { as: 'hazard', kind: 'grate' } });
    // A countered guard reads the same as a countered hazard of its element: the raider cannot tell.
    expect(look0(['iron', 'plain', 'plain'], one('guardEmber'))).toEqual(look0(['iron', 'plain', 'plain'], one('grate')));
  });

  it('weak hit: the element that beats the lead (hazard or, by its damage, a guard)', () => {
    // Piece weak hits are lethal (100): the source is unknown, so a hazard of that element.
    expect(look0(['ember', 'plain', 'plain'], one('axe'))).toMatchObject({ style: 'weak', weak: true, burst: 'iron', show: { as: 'hazard', kind: 'axe' } });
    expect(look0(['ember', 'plain', 'plain'], one('guardIron'))).toMatchObject({
      style: 'guard',
      weak: true,
      burst: 'iron',
      show: { as: 'guard', kind: 'guardIron' },
    });
  });

  it('plain hit: the generic trap, whatever the piece', () => {
    for (const kind of ['spike', 'grate', 'axe', 'vent'] as const) {
      expect(look0(['plain', 'plain', 'plain'], one(kind)).show).toEqual({ as: 'trap' });
    }
  });

  it('guard hit: a guard on the walked lane; shadowed when the element is not implied', () => {
    expect(look0(['plain', 'plain', 'plain'], one('guardFrost')).show).toEqual({ as: 'guard', kind: null });
    // A guard on lane 3 covers lane 0 too: still drawn on the walked lane.
    const wrap = look0(['plain', 'plain', 'plain'], one('guardFrost', 3));
    expect(wrap).toMatchObject({ lane: 0, style: 'guard', show: { as: 'guard', kind: null } });
    expect(look0(['frost', 'plain', 'plain'], one('guardFrost')).show).toEqual({ as: 'guard', kind: 'guardFrost' });
  });

  it('nothing after the crew falls', () => {
    const crew: Crew = ['plain', 'plain', 'plain'];
    const layout: Layout = { forks: Array.from({ length: 6 }, () => ({ kind: 'spike' as const, lane: 0 as Lane })), vault: 0 };
    const looks = forkLooks({ perspective: 'raider', route, crew, outcome: resolveRaid(route, crew, layout, 800, 800) });
    expect(looks.map((l) => l.col)).toEqual([0, 1]);
  });
});

describe('forkLooks', () => {
  it('the lead rotates: mouse j % 3 leads fork j', () => {
    expect([0, 1, 2, 3, 4, 5].map(leadIndexAt)).toEqual([0, 1, 2, 0, 1, 2]);
  });

  it('beatenBy inverts BEATS', () => {
    expect(beatenBy('ember')).toBe('iron');
    expect(beatenBy('iron')).toBe('frost');
    expect(beatenBy('frost')).toBe('ember');
  });

  it('defender looks share events, damage and timing class with the raider’s over random raids', () => {
    let a = 17;
    const rand = () => ((a = (a * 1103515245 + 12345) >>> 0) / 2 ** 32);
    for (let i = 0; i < 2000; i++) {
      const lane = () => Math.floor(rand() * 4) as Lane;
      const r = Array.from({ length: 7 }, lane);
      const crew = [0, 1, 2].map(() => ELEMENTS[Math.floor(rand() * 4)]!) as unknown as Crew;
      const layout: Layout = {
        forks: Array.from({ length: 6 }, () => ({ kind: PIECE_KINDS[Math.floor(rand() * PIECE_KINDS.length)]!, lane: lane() })),
        vault: lane(),
      };
      const outcome = resolveRaid(r, crew, layout, 1600, 900);
      const raider = forkLooks({ perspective: 'raider', route: r, crew, outcome });
      const defender = forkLooks({ perspective: 'defender', route: r, crew, outcome, layout });
      expect(defender.map((l) => [l.col, l.event, l.damage, l.weak, hurts(l.style)])).toEqual(
        raider.map((l) => [l.col, l.event, l.damage, l.weak, hurts(l.style)]),
      );
      for (const l of defender) expect(l.show).toBeNull();
    }
  });
});
