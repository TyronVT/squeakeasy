import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, manifestOf, resolveRaid, type Crew, type Layout, type Route } from '@squeakeasy/rules/v2';
import type { DefenseReport, RaidResult } from '@/client/GameClient';
import { defenderReplayInput, raiderReplayInput } from './inputs';

const LAYOUT: Layout = {
  forks: [
    { kind: 'spike', lane: 0 },
    { kind: 'grate', lane: 1 },
    { kind: 'empty', lane: 0 },
    { kind: 'empty', lane: 0 },
    { kind: 'empty', lane: 0 },
    { kind: 'empty', lane: 0 },
  ],
  vault: 2,
};
const ROUTE: Route = [0, 1, 0, 0, 1, 1, 1];
const CREW: Crew = ['ember', 'plain', 'plain'];
const MANIFEST = manifestOf(LAYOUT);
const OUTCOME = resolveRaid(ROUTE, CREW, LAYOUT, 1600, 900, 'rival', DEFAULT_RULES);

describe('replay inputs', () => {
  it('the raider input carries route, crew and outcome, never a layout', () => {
    const result: RaidResult = { route: ROUTE, crew: CREW, outcome: OUTCOME, handles: {}, toStore: 0, toVault: 0 };
    const input = raiderReplayInput(result, { id: 'r1', name: 'nyx.eth', manifest: MANIFEST });
    expect(input.perspective).toBe('raider');
    expect(input.layout).toBeUndefined();
    expect(input.crew).toEqual(CREW);
    expect(input.outcome).toBe(OUTCOME);
    expect(input.defenderTrophyDelta).toBeUndefined();
  });

  it('the defender input carries their own layout and the trophy change the client reported', () => {
    const report: DefenseReport = {
      attacker: 'pip.eth',
      route: ROUTE,
      crew: CREW,
      layout: LAYOUT,
      manifest: MANIFEST,
      slot: 0,
      autoFilled: false,
      outcome: OUTCOME,
      at: 0,
      trophyDelta: 7,
    };
    const input = defenderReplayInput(report);
    expect(input.perspective).toBe('defender');
    expect(input.layout).toBe(LAYOUT);
    expect(input.defenderTrophyDelta).toBe(7);
  });
});
