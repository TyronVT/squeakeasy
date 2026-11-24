import * as React from 'react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PRODUCTION_PER_HOUR, STORE_CAP } from '@squeakeasy/rules';
import { budgetFor, CREW_UNLOCKS, KIND_UNLOCKS, PIECES, RIG_BUDGET, UPGRADE_KEYS, UPGRADES, WHISKERS_MAX, whiskerCap } from '@squeakeasy/rules/v2';
import { ELEMENT_LABEL } from '@/art/v2/contracts';
import { elementLockReason, pieceLockReason } from '@/ui/v2/logic';
import { UPGRADES_LEDE } from '@/copy';
import { upgradeFinishedNote, upgradeNow, upgradePreview, upgradeStep } from './effects';
import { UpgradePreview } from './UpgradePreview';

// Vitest compiles TSX with the classic runtime (React.createElement); Next uses the automatic one.
(globalThis as { React?: typeof React }).React = React;

describe('upgrade effects in plain words', () => {
  it('kinds: names the piece each level unlocks', () => {
    expect(upgradeStep('kinds', 0).headline).toBe('Unlocks the swinging axe');
    expect(upgradeStep('kinds', 0).detail).toBe('Iron piece, 2 rig points. It joins your rig kit.');
    expect(upgradeStep('kinds', 1).headline).toBe('Unlocks the frost vent');
    expect(upgradeStep('kinds', 2).headline).toBe('Unlocks guard mice');
    expect(upgradeStep('kinds', 2).detail).toBe('Ember, iron and frost guards, 3 rig points each. A guard covers two lanes.');
  });

  it('crew: names the element and what it counters', () => {
    expect(upgradeStep('crew', 0)).toEqual({ headline: 'Unlocks iron mice', detail: 'Iron mice counter ember pieces. Pick them for your crew before a raid.' });
    expect(upgradeStep('crew', 1)).toEqual({ headline: 'Unlocks frost mice', detail: 'Frost mice counter iron pieces. Pick them for your crew before a raid.' });
  });

  it('budget and nose: +1 per level, with the numbers from the rules', () => {
    expect(upgradeStep('budget', 0)).toEqual({ headline: '+1 rig point', detail: `${RIG_BUDGET} → ${RIG_BUDGET + 1} rig points for every layout.` });
    expect(upgradeStep('budget', 2).detail).toBe(`${budgetFor(2)} → ${budgetFor(3)} rig points for every layout.`);
    expect(upgradeStep('nose', 0)).toEqual({ headline: '+1 whisker', detail: `${WHISKERS_MAX} → ${WHISKERS_MAX + 1} whiskers to sniff with.` });
  });

  it('gold tracks: the gain up front, then from → to', () => {
    expect(upgradeStep('cap', 0).headline).toBe(`+${(STORE_CAP[1]! - STORE_CAP[0]!).toLocaleString('en-US')} gold of pantry room`);
    expect(upgradeStep('cap', 0).detail).toBe('2,000 → 3,000 gold in the pantry.');
    expect(upgradeStep('prod', 0).headline).toBe(`+${PRODUCTION_PER_HOUR[1]! - PRODUCTION_PER_HOUR[0]!} gold an hour`);
    expect(upgradeStep('slot', 0).headline).toBe('+1 layout in the rotation');
  });

  it('every level of every track has a headline and detail (never tokens or money)', () => {
    for (const k of UPGRADE_KEYS) {
      for (let l = 0; l < UPGRADES[k].max; l++) {
        const s = upgradeStep(k, l);
        expect(s.headline.length, `${k} ${l}`).toBeGreaterThan(3);
        expect(s.detail.length, `${k} ${l}`).toBeGreaterThan(3);
        expect(`${s.headline} ${s.detail}`).not.toMatch(/token|money|nothing new|undefined|NaN/i);
        expect(upgradeFinishedNote(k, l + 1)).toMatch(/^Upgrade finished: /);
        expect(upgradeFinishedNote(k, l + 1)).not.toMatch(/undefined|NaN/);
      }
    }
  });

  it('now: what the track gives at a level', () => {
    expect(upgradeNow('kinds', 0)).toBe('Spike and ember grate');
    expect(upgradeNow('kinds', 1)).toBe('Spike, ember grate and swinging axe');
    expect(upgradeNow('crew', 0)).toBe('Plain and ember mice');
    expect(upgradeNow('crew', 2)).toBe('Plain, ember, iron and frost mice');
    expect(upgradeNow('budget', 1)).toBe(`${budgetFor(1)} rig points`);
    expect(upgradeNow('nose', 2)).toBe(`${whiskerCap(2)} whiskers`);
    expect(upgradeNow('slot', 1)).toBe('4 layouts');
  });

  it('finished notes say where the new thing shows up', () => {
    expect(upgradeFinishedNote('kinds', 1)).toBe('Upgrade finished: the swinging axe is in your rig kit.');
    expect(upgradeFinishedNote('kinds', 3)).toBe('Upgrade finished: guard mice are in your rig kit.');
    expect(upgradeFinishedNote('crew', 2)).toBe('Upgrade finished: frost mice can join your crew.');
    expect(upgradeFinishedNote('budget', 1)).toBe(`Upgrade finished: ${budgetFor(1)} rig points for every layout.`);
    expect(upgradeFinishedNote('nose', 1)).toBe(`Upgrade finished: room for ${whiskerCap(1)} whiskers.`);
    expect(upgradeFinishedNote('slot', 1)).toBe('Upgrade finished: layout 4 is open in your burrow.');
    expect(upgradeFinishedNote('cap', 1)).toBe('Upgrade finished: your pantry holds 3,000 gold.');
  });

  it('previews: piece tags, element medals, budget tacks, whiskers; none for gold tracks', () => {
    expect(upgradePreview('kinds', 0)).toEqual({ kind: 'pieces', pieces: KIND_UNLOCKS[1] });
    expect(upgradePreview('kinds', UPGRADES.kinds.max)).toBeNull();
    expect(upgradePreview('crew', 1)).toEqual({ kind: 'elements', elements: ['frost'] });
    expect(upgradePreview('budget', 0)).toEqual({ kind: 'budget', from: RIG_BUDGET, to: RIG_BUDGET + 1 });
    expect(upgradePreview('nose', 1)).toEqual({ kind: 'whiskers', from: whiskerCap(1), to: whiskerCap(2) });
    for (const k of ['cap', 'prod', 'slot'] as const) expect(upgradePreview(k, 0)).toBeNull();
  });

  it('the preview renders with the UI kit and stays out of the accessibility tree', () => {
    const guards = renderToStaticMarkup(createElement(UpgradePreview, { data: upgradePreview('kinds', 2)! }));
    expect(guards).toMatch(/^<div[^>]*aria-hidden="true"/);
    for (const k of KIND_UNLOCKS[3]!) expect(guards).toContain(PIECES[k].name);
    expect(guards).not.toContain('<button');
    const crew = renderToStaticMarkup(createElement(UpgradePreview, { data: upgradePreview('crew', 0)! }));
    expect(crew).toContain('Iron mice');
    const budget = renderToStaticMarkup(createElement(UpgradePreview, { data: upgradePreview('budget', 0)! }));
    expect(budget).toContain(`Budget ${RIG_BUDGET} of ${RIG_BUDGET + 1}`);
    const nose = renderToStaticMarkup(createElement(UpgradePreview, { data: upgradePreview('nose', 0)! }));
    expect(nose).toContain(`Whiskers ${WHISKERS_MAX} of ${WHISKERS_MAX + 1}`);
  });

  it('a locked piece or element names the same level the workshop card counts to', () => {
    // The card reads "Level l + 1" at level index l; buying index i - 1 → i brings KIND_UNLOCKS[i].
    for (let i = 1; i < KIND_UNLOCKS.length; i++) {
      for (const k of KIND_UNLOCKS[i]!) {
        expect(pieceLockReason(k), k).toBe(`Not yet: comes with ${UPGRADES.kinds.name} level ${i + 1}.`);
        const headline = upgradeStep('kinds', i - 1).headline.toLowerCase();
        expect(PIECES[k].guard ? headline.includes('guard') : headline.includes(PIECES[k].name.toLowerCase()), `${k} on the level ${i + 1} card`).toBe(true);
      }
    }
    for (let i = 1; i < CREW_UNLOCKS.length; i++) {
      for (const e of CREW_UNLOCKS[i]!) {
        expect(elementLockReason(e), e).toBe(`Not yet: ${ELEMENT_LABEL[e]} mice join with ${UPGRADES.crew.name} level ${i + 1}.`);
        expect(upgradeStep('crew', i - 1).headline).toBe(`Unlocks ${e} mice`);
      }
    }
  });

  it('the workshop lede gives the real range of build times', () => {
    const minutes = UPGRADE_KEYS.flatMap((k) => Array.from({ length: UPGRADES[k].max }, (_, l) => UPGRADES[k].minutes(l)));
    const hours = (m: number) => m / 60;
    expect(UPGRADES_LEDE).toContain(`each takes ${hours(Math.min(...minutes))} to ${hours(Math.max(...minutes))} hours of game time`);
  });
});
