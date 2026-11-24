// The owner's P7 calls on /raid: no sniff panel on camps (Q7) or behind shutters (Q8), only the newest grudge
// per rival (Q9), and revenge from the rival's card (Q10).
import * as React from 'react';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { emptyManifest, SNIFFS_PER_SEAL } from '@squeakeasy/rules/v2';
import { REVENGE_SUPERSEDED, type PlayerState, type RevengeEntry, type TargetSummary } from '@/client/GameClient';
import { findRevenge, revengeCardLine, revengeOn } from './revengeFlow';
import { sniffClosedReason } from './sniffCopy';
import { TargetList } from './TargetList';

(globalThis as { React?: typeof React }).React = React;
const html = (el: ReactElement): string => renderToStaticMarkup(el);

const NOW = 900;
const RIVAL: TargetSummary = {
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
const CAMP: TargetSummary = { ...RIVAL, id: 'c1A', name: 'Bandit camp A', kind: 'camp', trophies: 0, deckSize: 1, sniffsLeft: 0, sniffable: false };
const token = (over: Partial<RevengeEntry> = {}): RevengeEntry => ({
  raidId: 'r1',
  rivalId: 'p1',
  rivalName: 'nyx.eth',
  issuedAt: 480,
  expiresAt: 1920,
  usedAt: null,
  status: 'ready',
  minutesLeft: 1020,
  ...over,
});
const state = (revenge: RevengeEntry[], energy = 5) => ({ trophies: 150, energy, now: NOW, revenge }) as unknown as PlayerState;
const list = (targets: TargetSummary[], revenge: RevengeEntry[], energy = 5) =>
  html(createElement(TargetList, { state: state(revenge, energy), targets, intel: new Set<string>(), busy: false, onRaid: () => undefined, onRevenge: () => undefined }));

describe('when the sniff panel is shut', () => {
  it('is open on a rival with its shutters up', () => {
    expect(sniffClosedReason(RIVAL, NOW)).toBeNull();
    expect(sniffClosedReason({ ...RIVAL, shieldUntil: NOW }, NOW)).toBeNull();
  });

  it('says why on a camp and behind shutters, warmly and briefly', () => {
    expect(sniffClosedReason(CAMP, NOW)).toBe('Camps keep no seal to sniff. Save your whiskers for a rival.');
    expect(sniffClosedReason({ ...RIVAL, sniffable: false }, NOW)).toMatch(/^Camps keep no seal/);
    const shut = sniffClosedReason({ ...RIVAL, shieldUntil: NOW + 135 }, NOW)!;
    expect(shut).toBe('Their shutters are down, so noses stay out for 2h 15m. Your crew can still walk in.');
    expect(shut.length).toBeLessThan(100);
  });
});

describe('revenge from the target list', () => {
  it('offers the newest ready grudge on that rival only', () => {
    expect(revengeOn('p1', [token()])).toEqual(token());
    expect(revengeOn('P1', [token()])).toEqual(token());
    expect(revengeOn('p2', [token()])).toBeNull();
    expect(revengeOn('p1', [token({ status: 'used' })])).toBeNull();
    expect(revengeOn('p1', [token({ status: 'expired' })])).toBeNull();
    // A newer (used) grudge from the same rival replaced the older ready one.
    expect(revengeOn('p1', [token({ raidId: 'r2', status: 'used' }), token()])).toBeNull();
    expect(revengeOn('p1', [token({ raidId: 'r2' }), token()])!.raidId).toBe('r2');
  });

  it('refuses a replaced grudge from a stale link', () => {
    const tokens = [token({ raidId: 'r2' }), token()];
    expect(findRevenge('r1', tokens, [RIVAL])).toEqual({ ok: false, problem: REVENGE_SUPERSEDED });
    expect(findRevenge('r2', tokens, [RIVAL])).toMatchObject({ ok: true, entry: { raidId: 'r2' } });
    expect(findRevenge('r2', [token({ raidId: 'r2', rivalId: '0xABC' })], [{ ...RIVAL, id: '0xabc' }])).toMatchObject({ ok: true });
  });

  it('a rival card with a grudge gets a free revenge button, even with its shutters down and no energy', () => {
    const shut = { ...RIVAL, shieldUntil: NOW + 120 };
    const m = list([shut, CAMP], [token()], 0);
    expect(m).toContain('data-testid="target-revenge"');
    expect(m).toContain('Take revenge · free');
    expect(m).toContain(revengeCardLine(token()));
    expect(m).toContain('17h left to hit back');
    // The raid button still says why it can't go, but the card is not dimmed as locked.
    expect(m).toContain('Shutters down 2h');
    expect(m.match(/data-locked=""/g)).toHaveLength(1); // the camp (no energy), not the rival
    expect(m).toContain('data-revenge=""');
    expect((m.match(/data-testid="target-revenge"/g) ?? []).length).toBe(1);
  });

  it('no grudge, no revenge button; and camps never get one', () => {
    expect(list([RIVAL, CAMP], [])).not.toContain('target-revenge');
    expect(list([RIVAL], [token({ status: 'used' })])).not.toContain('target-revenge');
    expect(list([CAMP], [token({ rivalId: CAMP.id })])).not.toContain('target-revenge');
  });

  it('never calls a grudge a token (SPEC §1.1 voice)', () => {
    const text = list([RIVAL], [token()]).replace(/<[^>]*>/g, ' ');
    expect(text).not.toMatch(/\btokens?\b|\bmoney\b/i);
    expect(revengeCardLine(token())).not.toMatch(/\btokens?\b/i);
  });
});
