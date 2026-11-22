import { describe, expect, it } from 'vitest';
import type { ChecklistKey, DefenseReport } from '@/client/GameClient';
import { HOME_GREETING } from '@/copy';
import { greeting, nextMission, NEXT_MISSION } from './homeState';

const none: Record<ChecklistKey, boolean> = { rig: false, vault: false, raid: false, raided: false, upgrade: false };
const all: Record<ChecklistKey, boolean> = { rig: true, vault: true, raid: true, raided: true, upgrade: true };
const base = { reportUnseen: false, report: null, checklist: none, builder: null, energy: 5 };
const report = { attacker: 'kaito.eth' } as DefenseReport;

describe('nextMission', () => {
  it('starts with rigging, also before the game loads (e2e clicks "Start: rig your burrow")', () => {
    expect(nextMission(null)).toBe('rig');
    expect(nextMission(none)).toBe('rig');
    expect(NEXT_MISSION.rig).toEqual({ label: 'Start: rig your burrow', href: '/burrow' });
  });
  it('walks the checklist in order and ends at null', () => {
    expect(nextMission({ ...none, rig: true })).toBe('vault');
    expect(nextMission({ ...all, raid: false, upgrade: false })).toBe('raid');
    expect(nextMission(all)).toBeNull();
  });
  it('never names a button like the HUD time skip', () => {
    for (const m of Object.values(NEXT_MISSION)) expect(m.label.toLowerCase()).not.toContain('sleep 8h');
  });
});

describe('greeting', () => {
  it('waits for the game, then greets a fresh burrow', () => {
    expect(greeting(null)).toBe(HOME_GREETING.loading);
    expect(greeting(base)).toBe(HOME_GREETING.fresh);
  });
  it('puts an unseen raid report first', () => {
    expect(greeting({ ...base, checklist: all, reportUnseen: true, report })).toBe(HOME_GREETING.raided('kaito.eth'));
    expect(greeting({ ...base, checklist: all, reportUnseen: false, report })).toBe(HOME_GREETING.allDone);
  });
  it('mentions the builder, then an empty energy bar', () => {
    const some = { ...none, rig: true };
    expect(greeting({ ...base, checklist: some, builder: { key: 'cap', start: 0, done: 90 } })).toBe(HOME_GREETING.building);
    expect(greeting({ ...base, checklist: some, energy: 0 })).toBe(HOME_GREETING.noEnergy);
    expect(greeting({ ...base, checklist: some })).toBe(HOME_GREETING.idle);
  });
});
