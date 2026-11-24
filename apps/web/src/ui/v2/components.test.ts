// Static-markup checks of the v2 UI kit's states and accessible names (no DOM needed).
import * as React from 'react';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { emptyManifest, PLACED_KINDS } from '@squeakeasy/rules/v2';
import { BudgetPips } from './BudgetPips';
import { CrewSlotCard } from './CrewSlotCard';
import { ElementIcon } from './ElementIcon';
import { ManifestRow } from './ManifestRow';
import { PieceChip } from './PieceChip';
import { ScoutPickerChip } from './ScoutPickerChip';
import { WhiskerCounter } from './WhiskerCounter';
import { packE } from './gallery';

// Vitest compiles TSX with the classic runtime (React.createElement); Next uses the automatic one.
(globalThis as { React?: typeof React }).React = React;

const html = (el: ReactElement): string => renderToStaticMarkup(el);
const noop = () => {};

/** The text of the element whose id the first aria-describedby points at. */
function describedText(markup: string): string | null {
  const id = /aria-describedby="([^"]+)"/.exec(markup)?.[1];
  if (!id) return null;
  const esc = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`id="${esc}"[^>]*>([^<]*)<`).exec(markup)?.[1] ?? null;
}

describe('UiState on interactive controls', () => {
  const cases: [string, (state: 'default' | 'selected' | 'locked') => ReactElement][] = [
    ['PieceChip', (state) => createElement(PieceChip, { kind: 'axe', state, onSelect: noop })],
    ['CrewSlotCard', (state) => createElement(CrewSlotCard, { index: 2, element: 'frost', state, onSelect: noop })],
    ['ScoutPickerChip', (state) => createElement(ScoutPickerChip, { lane: 1, from: 3, state, onSelect: noop })],
  ];

  for (const [name, make] of cases) {
    it(`${name}: a toggle button in every state`, () => {
      expect(html(make('default'))).toMatch(/<button[^>]*aria-pressed="false"/);
      expect(html(make('selected'))).toMatch(/<button[^>]*aria-pressed="true"/);
      const locked = html(make('locked'));
      expect(locked).toMatch(/<button[^>]*aria-disabled="true"/);
      expect(locked).toMatch(/title="Not yet/);
      expect(describedText(locked)).toMatch(/^Not yet/);
      expect(html(make('default'))).not.toContain('aria-disabled');
    });
  }

  it('locked reasons name the upgrade, or take an override', () => {
    expect(describedText(html(createElement(PieceChip, { kind: 'axe', state: 'locked', onSelect: noop })))).toBe(
      'Not yet: comes with Trap kinds level 2.',
    );
    expect(describedText(html(createElement(CrewSlotCard, { index: 0, element: 'frost', state: 'locked', onSelect: noop })))).toBe(
      'Not yet: Frost mice join with Crew elements level 3.',
    );
    expect(
      describedText(html(createElement(ScoutPickerChip, { lane: 0, from: 0, state: 'locked', lockedReason: 'Two scouts per seal.', onSelect: noop }))),
    ).toBe('Two scouts per seal.');
  });

  it('a readout is not a button and claims no pressed state', () => {
    const m = html(createElement(PieceChip, { kind: 'spike', count: 2, state: 'locked' }));
    expect(m).not.toContain('<button');
    expect(m).not.toContain('aria-pressed');
    expect(m).not.toContain('aria-disabled');
    expect(describedText(m)).toBe('Not yet.');
  });
});

describe('content', () => {
  it('piece chip: name, count, cost, and the element when the name hides it', () => {
    const m = html(createElement(PieceChip, { kind: 'axe', count: 2, showCost: true, onSelect: noop }));
    expect(m).toContain('Swinging axe');
    expect(m).toContain('(Iron)');
    expect(m).toContain('×2');
    expect(m).toContain('costs 2');
    expect(html(createElement(PieceChip, { kind: 'grate' }))).not.toContain('(Ember)');
  });

  it('crew slot says what it leads; empty slot says so', () => {
    const m = html(createElement(CrewSlotCard, { index: 0, element: 'ember' }));
    expect(m).toContain('Mouse 1');
    expect(m).toContain('Ember');
    expect(m).toContain('leads F1 &amp; F4');
    expect(html(createElement(CrewSlotCard, { index: 1, element: null }))).toContain('Empty slot');
  });

  it('scout chip names lane and forks', () => {
    const m = html(createElement(ScoutPickerChip, { lane: 1, from: 3 }));
    expect(m).toContain('Lane 2');
    expect(m).toContain('F4–F6');
    expect(m).toContain('forks 4 to 6');
  });

  it('budget and whiskers carry their text alternative', () => {
    expect(html(createElement(BudgetPips, { used: 7, total: 12 }))).toContain('aria-label="Budget 7 of 12"');
    const pips = html(createElement(BudgetPips, { used: 11, total: 12, pending: 3 }));
    expect(pips.match(/data-kind="over"/g)).toHaveLength(2);
    expect(html(createElement(WhiskerCounter, { have: 2, max: 3, spend: 1 }))).toContain('aria-label="Whiskers 2 of 3, this question uses 1"');
  });

  it('element icons are decorative unless titled', () => {
    expect(html(createElement(ElementIcon, { element: 'iron' }))).toContain('aria-hidden="true"');
    expect(html(createElement(ElementIcon, { element: 'iron', title: 'Iron' }))).toContain('aria-label="Iron"');
  });

  it('manifest row lists only placed kinds', () => {
    const m = html(createElement(ManifestRow, { manifest: { ...emptyManifest(), vent: 2, spike: 1 } }));
    expect(m.match(/<li/g)).toHaveLength(2);
    expect(html(createElement(ManifestRow, { manifest: emptyManifest() }))).toContain('Nothing rigged yet');
  });

  it('every piece kind renders a chip', () => {
    for (const k of PLACED_KINDS) expect(html(createElement(PieceChip, { kind: k, showCost: true }))).toContain('<svg');
  });
});

describe('gallery pack E', () => {
  it('lists every required card with a play button, and each renders', () => {
    const ids = packE.domEntries.map((e) => e.id);
    for (const id of ['ui2-element-icons', 'ui2-manifest-row', 'ui2-budget-pips', 'ui2-whiskers'])
      expect(ids).toContain(id);
    for (const base of ['ui2-piece-chips', 'ui2-crew-slots', 'ui2-scout-chips'])
      for (const s of ['default', 'selected', 'locked']) expect(ids).toContain(`${base}-${s}`);
    expect(new Set(ids).size).toBe(ids.length);
    expect(packE.entries).toEqual([]);
    expect(packE.silhouetteUnits).toEqual([]);
    for (const e of packE.domEntries) {
      expect(e.section).toBe('UI kit v2');
      expect(e.actions?.length ?? 0).toBeGreaterThan(0);
      expect(() => renderToStaticMarkup(createElement(() => e.render() as ReactElement))).not.toThrow();
    }
  });
});
