import { describe, expect, it } from 'vitest';
import { BEATS, HAZARD_ELEMENTS, PIECES, PLACED_KINDS, unlockedElements, type Crew, type HazardElement, type Manifest } from '@squeakeasy/rules/v2';
import { PLAIN_CREW } from '@/client/GameClient';
import {
  counterOf,
  crewSpoken,
  elementChoices,
  elementHint,
  fitCrew,
  joinAnd,
  matchupNotes,
  piecePlural,
  withSlot,
} from './crewCopy';
import { manifestLine, RAID_STEPS } from './raidCopy';

const EMPTY: Manifest = { spike: 0, grate: 0, axe: 0, vent: 0, guardEmber: 0, guardIron: 0, guardFrost: 0 };
const m = (p: Partial<Manifest>): Manifest => ({ ...EMPTY, ...p });

describe('crew slots', () => {
  it('swaps one mouse without touching the input', () => {
    const next = withSlot(PLAIN_CREW, 1, 'ember');
    expect(next).toEqual(['plain', 'ember', 'plain']);
    expect(PLAIN_CREW).toEqual(['plain', 'plain', 'plain']);
  });

  it('sends locked elements back to plain', () => {
    const crew: Crew = ['frost', 'ember', 'iron'];
    expect(fitCrew(crew, unlockedElements(0))).toEqual(['plain', 'ember', 'plain']);
    expect(fitCrew(crew, unlockedElements(1))).toEqual(['plain', 'ember', 'iron']);
    expect(fitCrew(crew, unlockedElements(2))).toEqual(crew);
    // Plain is always allowed, even from an empty list.
    expect(fitCrew(PLAIN_CREW, [])).toEqual(PLAIN_CREW);
  });

  it('offers every element in rules order, locked ones with a reason', () => {
    const at0 = elementChoices(unlockedElements(0));
    expect(at0.map((c) => c.element)).toEqual(['plain', 'ember', 'iron', 'frost']);
    expect(at0.filter((c) => c.locked).map((c) => c.element)).toEqual(['iron', 'frost']);
    expect(at0.find((c) => c.element === 'iron')?.reason).toMatch(/^Not yet: Iron mice join with Crew elements level 1\.$/);
    expect(at0.find((c) => c.element === 'frost')?.reason).toMatch(/level 2/);
    expect(at0.find((c) => c.element === 'ember')?.reason).toBeNull();
    expect(elementChoices(unlockedElements(2)).every((c) => !c.locked)).toBe(true);
  });

  it('speaks the crew in lead order', () => {
    expect(crewSpoken(['ember', 'plain', 'iron'])).toBe('Ember, Plain and Iron');
  });
});

describe('matchups (BEATS and PIECES only)', () => {
  it('names the counter of each hazard element', () => {
    for (const h of HAZARD_ELEMENTS) expect(BEATS[counterOf(h)]).toBe(h);
    expect(counterOf('ember')).toBe('iron');
    expect(elementHint('iron')).toBe('counters Ember');
    expect(elementHint('plain')).toBe('steady: never weak');
  });

  it('lists notes only for the pieces a manifest holds', () => {
    expect(matchupNotes(EMPTY)).toEqual([]);
    const notes = matchupNotes(m({ spike: 2, grate: 1, guardEmber: 1 }));
    expect(notes.map((n) => n.text)).toEqual([
      'Iron counters Ember grates and Ember guards',
      'Ember grates and Ember guards hit Frost mice twice as hard',
      'Spikes hit every mouse the same',
    ]);
    expect(notes.map((n) => n.element)).toEqual(['iron', 'frost', 'plain']);
  });

  it('covers every placed kind exactly once across counter and steady notes', () => {
    const all = m(Object.fromEntries(PLACED_KINDS.map((k) => [k, 1])));
    const notes = matchupNotes(all);
    const covered = notes.filter((n) => n.kind !== 'weak').flatMap((n) => n.pieces);
    expect([...covered].sort()).toEqual([...PLACED_KINDS].sort());
    for (const n of notes) {
      if (n.kind === 'counter') for (const k of n.pieces) expect(PIECES[k].element).toBe(BEATS[n.element as HazardElement]);
      if (n.kind === 'weak') for (const k of n.pieces) expect(BEATS[PIECES[k].element as HazardElement]).toBe(n.element);
      expect(n.text).not.toMatch(/\bF\d\b|fork|lane/i); // never a position
    }
  });

  it('pluralises and joins piece names', () => {
    expect(piecePlural('axe')).toBe('Swinging axes');
    expect(joinAnd([])).toBe('');
    expect(joinAnd(['a'])).toBe('a');
    expect(joinAnd(['a', 'b', 'c'])).toBe('a, b and c');
  });
});

describe('raid copy', () => {
  it('says the size of a manifest', () => {
    expect(manifestLine(1, 1)).toBe('1 piece, 1 rig point');
    expect(manifestLine(4, 9)).toBe('4 pieces, 9 rig points');
  });

  it('seals route and crew as one euint32', () => {
    expect(RAID_STEPS[0]?.tech).toMatch(/route and crew/);
    expect(RAID_STEPS[0]?.tech).toMatch(/euint32/);
  });
});
