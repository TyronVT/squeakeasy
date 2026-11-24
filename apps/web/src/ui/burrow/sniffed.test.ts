// "Noses at your door" on /burrow (owner's call, P7 open question 11).
import * as React from 'react';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { SniffOnYou } from '@/client/GameClient';
import { SniffedNote } from './SniffedNote';
import { SNIFFED_FOOT, SNIFFED_TITLE, sniffedAsked, sniffedLine } from './sniffedCopy';

(globalThis as { React?: typeof React }).React = React;
const html = (el: ReactElement): string => renderToStaticMarkup(el);

const scout: SniffOnYou = { byId: 'p1', byName: 'nyx.eth', question: { family: 'scout', lane: 1, from: 3 }, at: 1500, slot: 0 };
const vault: SniffOnYou = { byId: 'p3', byName: '0xmarites', question: { family: 'vaultUpper' }, at: 1490, slot: 2 };

describe('sniffed copy', () => {
  it('says what was asked, on which layout', () => {
    expect(sniffedAsked(scout)).toBe('sent a scout down lane 2, F4–F6, on layout 1');
    expect(sniffedAsked(vault)).toBe("asked if layout 3's vault is in the top two lanes");
    expect(sniffedLine(scout)).toBe('nyx.eth sent a scout down lane 2, F4–F6, on layout 1.');
  });
});

describe('SniffedNote', () => {
  it('lists each sniff with who and when, and never an answer', () => {
    const m = html(createElement(SniffedNote, { sniffs: [scout, vault] }));
    expect(m).toContain('data-testid="sniffed-note"');
    expect(m).toContain(SNIFFED_TITLE);
    expect((m.match(/data-testid="sniffed-item"/g) ?? []).length).toBe(2);
    expect(m).toContain('<b>nyx.eth</b> sent a scout down lane 2, F4–F6, on layout 1.');
    expect(m).toContain('Day 2 · 01:00');
    expect(m).toContain(SNIFFED_FOOT);
    expect(m).not.toMatch(/blocked|runs clear|Yes:|No:/);
  });

  it('renders nothing when nobody sniffed', () => {
    expect(html(createElement(SniffedNote, { sniffs: [] }))).toBe('');
  });

  it('has its own heading, under the page title (SPEC §11)', () => {
    expect(html(createElement(SniffedNote, { sniffs: [scout] }))).toMatch(/<h2[^>]*>[^<]*Noses at your door/);
  });
});
