// aria-live narration (SPEC §11): one short line per meaningful beat.
// Voice (SPEC §1.1): warm, short, a little mischievous; gold is always "gold".
import type { Beat, ReplayPlan } from './types';

const gold = (n: number) => `${n.toLocaleString('en-US')} gold`;

/** Narration line for the aria-live log, or null when a beat says nothing new. */
export function narrate(beat: Beat, plan: ReplayPlan): string | null {
  const { input } = plan;
  const { outcome: o, attackerName, defenderName } = input;
  const defender = input.perspective === 'defender';
  const fork = beat.col + 1;
  const lane = beat.lane + 1;
  const crew = defender ? `${attackerName}'s crew` : 'Your crew';

  switch (beat.kind) {
    case 'enter':
      if (beat.col !== 0) return null;
      return defender ? `${attackerName} is sneaking into your burrow.` : `${crew} slips into ${defenderName}'s burrow.`;

    case 'resolve': {
      const who = defender ? `${attackerName} walked lane ${lane} at fork ${fork}` : `Fork ${fork}, lane ${lane}`;
      if (beat.event === 'hit' || beat.event === 'weak') {
        const weak = beat.event === 'weak' ? ' It hit the lead mouse’s weak side.' : '';
        return `${who}: trap.${weak} Crew HP ${beat.hpAfter} of ${o.hpStart}.`;
      }
      const what = beat.event === 'countered' ? 'countered' : 'clear';
      return `${who}: ${what}.${beat.loot > 0 ? ` +${gold(beat.loot)}.` : ''}`;
    }

    case 'down':
      return `${crew} is down at fork ${fork}.`;

    case 'gateStep':
      return defender ? `${attackerName} reached the back door, lane ${lane}.` : `The back door, lane ${lane}.`;

    case 'vaultOpen':
      return `Gate: vault found, ${gold(beat.loot)}.`;

    case 'emptyChamber':
      return 'Gate: empty chamber.';

    case 'outro': {
      const stars = `${o.stars} star${o.stars === 1 ? '' : 's'}`;
      return defender
        ? `Raid over: ${attackerName} took ${gold(plan.totalLoot)} (${stars}).`
        : `Raid over: ${stars}, ${gold(plan.totalLoot)} nicked.`;
    }

    default:
      return null;
  }
}
