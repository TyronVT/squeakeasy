// P5 /raid sniff panel, revenge flow and the defense report's revenge slip: copy, choices and
// static markup (no DOM needed).
import * as React from 'react';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { emptyManifest, SNIFFS_PER_SEAL, WHISKERS_MAX, type Lane, type SniffQuestion } from '@squeakeasy/rules/v2';
import type { RevengeEntry, SniffRecord, TargetSummary } from '@/client/GameClient';
import { RevengeSlip, revengeCopy, revengeHref } from '@/ui/burrow/RevengeSlip';
import { findRevenge, launchCost, revengeParam } from './revengeFlow';
import { SniffPanel } from './SniffPanel';
import {
  ALREADY_ASKED,
  answerMarks,
  askLabel,
  focusAfterSniff,
  regrowLine,
  sameQuestion,
  SCOUT_QUESTIONS,
  sniffChoice,
  sniffsLeftLine,
  VAULT_QUESTION,
} from './sniffCopy';

// Vitest compiles TSX with the classic runtime (React.createElement); Next uses the automatic one.
(globalThis as { React?: typeof React }).React = React;
const html = (el: ReactElement): string => renderToStaticMarkup(el);

const scout = (lane: number, from: 0 | 3): SniffQuestion => ({ family: 'scout', lane: lane as Lane, from });
const TARGET: TargetSummary = {
  id: 'p1',
  name: 'nyx.eth',
  kind: 'rival',
  trophies: 160,
  manifest: { ...emptyManifest(), spike: 2 },
  deckSize: 3,
  shieldUntil: 0,
  cleared: false,
  sniffsLeft: SNIFFS_PER_SEAL,
  sealedHandle: '0x00',
};
const token = (over: Partial<RevengeEntry> = {}): RevengeEntry => ({
  raidId: 'r1',
  rivalId: 'p1',
  rivalName: 'nyx.eth',
  issuedAt: 480,
  expiresAt: 1920,
  usedAt: null,
  status: 'ready',
  minutesLeft: 1270,
  ...over,
});

describe('sniff choices and copy', () => {
  it('offers eight scouts (four lanes × two halves) and the vault question', () => {
    expect(SCOUT_QUESTIONS).toHaveLength(8);
    expect(new Set(SCOUT_QUESTIONS.map((q) => `${q.lane}:${q.from}`)).size).toBe(8);
    expect(sameQuestion(VAULT_QUESTION, { family: 'vaultUpper' })).toBe(true);
    expect(sameQuestion(scout(1, 0), scout(1, 3))).toBe(false);
    expect(sameQuestion(scout(1, 0), null)).toBe(false);
  });

  it('prices and refuses from the rules: whiskers, the seal’s limit, asked already', () => {
    const full = { whiskers: WHISKERS_MAX, sniffsLeft: SNIFFS_PER_SEAL };
    expect(sniffChoice(scout(0, 0), full)).toEqual({ question: scout(0, 0), cost: 1, problem: null });
    expect(sniffChoice(VAULT_QUESTION, full)).toMatchObject({ cost: 2, problem: null });
    expect(sniffChoice(VAULT_QUESTION, { whiskers: 3, sniffsLeft: 1 }).problem).toMatch(/Not enough sniffs left/);
    expect(sniffChoice(scout(0, 0), { whiskers: 3, sniffsLeft: 0 }).problem).toMatch(/sniffed this burrow enough/);
    expect(sniffChoice(scout(0, 0), { whiskers: 0, sniffsLeft: 2 }).problem).toMatch(/Out of whiskers/);
    expect(sniffChoice(VAULT_QUESTION, { whiskers: 1, sniffsLeft: 2 }).problem).toMatch(/takes 2 whiskers/);
    expect(sniffChoice(scout(2, 3), full, [{ question: scout(2, 3) }]).problem).toBe(ALREADY_ASKED);
  });

  it('labels the ask button, the seal count and the regrowth', () => {
    expect(askLabel(null, false)).toBe('Pick a question');
    expect(askLabel(sniffChoice(VAULT_QUESTION, { whiskers: 3, sniffsLeft: 2 }), false)).toBe('Sniff · 2 whiskers');
    expect(askLabel(sniffChoice(scout(0, 0), { whiskers: 3, sniffsLeft: 2 }), false)).toBe('Sniff · 1 whisker');
    expect(askLabel(null, true)).toBe('Sniffing…');
    expect(sniffsLeftLine(2)).toBe('2 sniffs left on this seal');
    expect(sniffsLeftLine(1)).toBe('1 sniff left on this seal');
    expect(sniffsLeftLine(0)).toMatch(/re-rig/);
    expect(regrowLine(null)).toBe('Whiskers full');
    expect(regrowLine(200)).toBe('Next whisker in 3h 20m');
  });

  it('reads a scout mask as one mark per fork, in order', () => {
    expect(answerMarks(scout(1, 3), 0b110)).toEqual([
      { fork: 3, label: 'F4', mark: 'clear' },
      { fork: 4, label: 'F5', mark: 'blocked' },
      { fork: 5, label: 'F6', mark: 'blocked' },
    ]);
    expect(answerMarks(VAULT_QUESTION, 1)).toEqual([]);
  });
});

describe('SniffPanel markup', () => {
  const panel = (over: Partial<Parameters<typeof SniffPanel>[0]> = {}) =>
    html(
      createElement(SniffPanel, {
        target: TARGET,
        whiskers: 3,
        whiskersMax: 3,
        whiskersNextIn: null,
        answers: [],
        onAsk: async (q: SniffQuestion) => ({ question: q, answer: 0, at: 0 }),
        ...over,
      }),
    );

  it('shows the whisker tin, the seal count, eight scout pegs and the vault tag', () => {
    const m = panel();
    expect(m).toContain('data-testid="sniff-panel"');
    expect(m).toContain('Whiskers 3 of 3');
    expect(m).toContain('2 sniffs left on this seal');
    expect(m.match(/data-testid="sniff-scout"/g)).toHaveLength(8);
    expect(m).toContain('Is the vault in the top two lanes?');
    expect(m).toMatch(/data-testid="sniff-ask"[^>]*disabled/);
    expect(m).toContain('No answers yet');
  });

  it('locks every choice with the rules’ reason when the whiskers are gone', () => {
    const m = panel({ whiskers: 0, whiskersNextIn: 90 });
    expect(m.match(/aria-disabled="true"/g)!.length).toBeGreaterThanOrEqual(9);
    expect(m).toContain('Out of whiskers. They grow back.');
    expect(m).toContain('That one takes 2 whiskers. They grow back.');
    expect(m).toContain('Next whisker in 1h 30m');
  });

  it('lists answers privately with marks and words, and locks a question already asked', () => {
    const answers: SniffRecord[] = [
      { question: scout(1, 0), answer: 0b100, at: 480 },
      { question: VAULT_QUESTION, answer: 1, at: 481 },
    ];
    const m = panel({ answers, target: { ...TARGET, sniffsLeft: 0 } });
    expect(m.match(/data-testid="sniff-answer"/g)).toHaveLength(2);
    expect(m).toContain('Scout lane 2 through F1–F3?');
    expect(m).toContain('Blocked at F3; F1 and F2 are clear.');
    expect(m).toContain('Yes: the vault is in the top two lanes.');
    expect(m).toContain('Only you can read these');
    expect(m).toContain('No sniffs left on this seal');
  });

  it('reads answers out politely and can take focus back after a sniff (WCAG 2.4.3, SPEC §11)', () => {
    const m = panel();
    expect(m).toMatch(/aria-live="polite"[^>]*data-testid="sniff-status"/);
    // The notebook is the fallback focus target once Ask disables itself.
    expect(m).toMatch(/<section tabindex="-1"[^>]*aria-labelledby/);
    expect(focusAfterSniff(true)).toBe('ask');
    expect(focusAfterSniff(false)).toBe('notebook');
  });
});

describe('revenge flow', () => {
  it('reads the raid id from the query string', () => {
    expect(revengeParam('?revenge=r12')).toBe('r12');
    expect(revengeParam('?revenge=')).toBeNull();
    expect(revengeParam('')).toBeNull();
    expect(revengeHref('r 1')).toBe('/raid?revenge=r%201');
    expect(revengeParam(revengeHref('r 1').slice('/raid'.length))).toBe('r 1');
  });

  it('finds a ready token and its rival, or says why not', () => {
    expect(findRevenge('r1', [token()], [TARGET])).toEqual({ ok: true, entry: token(), target: TARGET });
    expect(findRevenge('r2', [token()], [TARGET])).toMatchObject({ ok: false, problem: expect.stringMatching(/isn't yours/) });
    expect(findRevenge('r1', [token({ status: 'used' })], [TARGET])).toMatchObject({ ok: false, problem: expect.stringMatching(/already took/) });
    expect(findRevenge('r1', [token({ status: 'expired' })], [TARGET])).toMatchObject({ ok: false, problem: expect.stringMatching(/gone cold/) });
    expect(findRevenge('r1', [token()], [])).toMatchObject({ ok: false, problem: expect.stringMatching(/nowhere/) });
    expect(launchCost(true)).toBe('free · revenge');
    expect(launchCost(false)).toBe('1 energy');
  });

  it('words the slip for each status', () => {
    expect(revengeCopy(token())).toMatchObject({ title: 'Revenge on nyx.eth', left: '21h 10m left' });
    expect(revengeCopy(token({ status: 'used' }))).toMatchObject({ title: 'Revenge taken', left: null });
    expect(revengeCopy(token({ status: 'expired' }))).toMatchObject({ title: 'That grudge has gone cold', left: null });
  });

  it('the slip offers the revenge raid only while the token is ready', () => {
    const ready = html(createElement(RevengeSlip, { entry: token() }));
    expect(ready).toContain('data-testid="revenge-slip"');
    expect(ready).toContain('href="/raid?revenge=r1"');
    expect(ready).toContain('Take revenge');
    expect(ready).toContain('21h 10m left');
    for (const status of ['used', 'expired'] as const) {
      const m = html(createElement(RevengeSlip, { entry: token({ status, minutesLeft: 0 }) }));
      expect(m).not.toContain('Take revenge');
      expect(m).not.toContain('data-testid="revenge-countdown"');
    }
  });

  it('never calls a grudge a token, or gold money (SPEC §1.1 voice)', () => {
    const text = (m: string) => m.replace(/<[^>]*>/g, ' ');
    const words = [
      ...(['ready', 'used', 'expired'] as const).flatMap((status) => Object.values(revengeCopy(token({ status })))),
      text(html(createElement(RevengeSlip, { entry: token(), practice: true }))),
      text(html(createElement(RevengeSlip, { entry: token() }))),
    ].join(' ');
    expect(words).not.toMatch(/\btokens?\b|\bmoney\b|\bcoins?\b/i);
    expect(words).toContain('Practice grudge');
  });

  it('a practice slip (Heist school) shows the token but starts no raid', () => {
    const m = html(createElement(RevengeSlip, { entry: token(), practice: true }));
    expect(m).toContain('21h 10m left');
    expect(m).toContain('data-testid="revenge-practice"');
    expect(m).not.toContain('Take revenge');
    expect(m).not.toContain('href="/raid?revenge=');
  });
});
