// Pure picks for the home HUD (unit-tested): the crew chief's line and the next open mission.
import { CHECKLIST, type ChecklistKey, type PlayerState } from '@/client/GameClient';
import { HOME_GREETING } from '@/copy';

/** Where the Missions panel's "next" button goes for each open checklist step. */
export const NEXT_MISSION: Record<ChecklistKey, { label: string; href?: string }> = {
  rig: { label: 'Start: rig your burrow', href: '/burrow' },
  vault: { label: 'Next: bank gold in the vault', href: '/burrow' },
  raid: { label: 'Next: raid a bandit camp', href: '/raid' },
  // No page for this one: the button runs the mock time skip itself. Named apart from the HUD's
  // "Sleep 8h" so e2e role queries stay unique.
  raided: { label: 'Next: nap and get raided' },
  upgrade: { label: 'Next: start an upgrade', href: '/upgrades' },
};

/** First unticked checklist step in demo order (null when all are done). */
export function nextMission(checklist: Record<ChecklistKey, boolean> | null): ChecklistKey | null {
  if (!checklist) return CHECKLIST[0]!.key;
  return CHECKLIST.find((c) => !checklist[c.key])?.key ?? null;
}

type GreetState = Pick<PlayerState, 'reportUnseen' | 'report' | 'checklist' | 'builder' | 'energy'>;

/** The mascot's speech bubble line, most urgent news first. */
export function greeting(s: GreetState | null): string {
  if (!s) return HOME_GREETING.loading;
  if (s.reportUnseen && s.report) return HOME_GREETING.raided(s.report.attacker);
  const done = CHECKLIST.filter((c) => s.checklist[c.key]).length;
  if (done === CHECKLIST.length) return HOME_GREETING.allDone;
  if (done === 0) return HOME_GREETING.fresh;
  if (s.builder) return HOME_GREETING.building;
  if (s.energy === 0) return HOME_GREETING.noEnergy;
  return HOME_GREETING.idle;
}
