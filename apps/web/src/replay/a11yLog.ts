// aria-live narration (SPEC §11): one short line per meaningful beat.
// Voice (SPEC §1.1): warm, short, a little mischievous; gold is always "gold".
import { PIECES, type Layout } from '@squeakeasy/rules/v2';
import type { Beat, ReplayPlan } from './types';

const gold = (n: number) => `${n.toLocaleString('en-US')} gold`;
const article = (word: string) => (/^[aeiou]/i.test(word) ? 'an' : 'a');
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Element word of a piece the raider's stage drew (e.g. 'axe' → 'iron'). */
function elementOfShow(kind: keyof typeof PIECES): string {
  return PIECES[kind].element;
}

/** The defender's own piece at a fork, lower-cased for a sentence ("ember grate"). */
function ownPiece(layout: Layout | undefined, col: number): string | null {
  const kind = layout?.forks[col]?.kind;
  if (!kind || kind === 'empty') return null;
  return PIECES[kind].name.toLowerCase();
}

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
      const hp = `Crew HP ${beat.hpAfter} of ${o.hpStart}.`;
      const loot = beat.loot > 0 ? ` +${gold(beat.loot)}.` : '';
      const look = beat.look;
      const piece = defender ? ownPiece(input.layout, beat.col) : null;
      if (look?.style === 'counter') {
        const lead = cap(look.lead);
        if (defender) return `${who}: their ${lead} lead countered your ${piece ?? 'piece'}.${loot}`;
        const beaten = look.show?.as === 'hazard' ? elementOfShow(look.show.kind) : null;
        return `${who}: countered! ${lead} beats ${beaten ?? 'that'}.${loot}`;
      }
      if (look?.style === 'guard') {
        const weak = look.weak && look.burst ? ` ${cap(look.burst)} beats ${look.lead}: double damage.` : '';
        if (defender) return `${who}: your ${piece ?? 'guard'} caught them.${weak} ${hp}`;
        const kind = look.show?.as === 'guard' && look.show.kind ? `${elementOfShow(look.show.kind)} guard` : 'guard';
        return `${who}: ${article(kind)} ${kind} pounced!${weak} ${hp}`;
      }
      if (look?.style === 'weak' || beat.event === 'weak') {
        const by = look?.burst ? cap(look.burst) : 'It';
        const lead = look ? look.lead : 'lead';
        if (defender) return `${who}: your ${piece ?? 'trap'} found their ${cap(lead)} lead's weak side, double damage. ${hp}`;
        return `${who}: weak hit! ${by} beats ${lead}, double damage. ${hp}`;
      }
      if (beat.event === 'hit') return `${who}: trap. ${hp}`;
      const what = beat.event === 'countered' ? 'countered' : 'clear';
      return `${who}: ${what}.${loot}`;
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

const times = (n: number, one: string, many: string) => (n === 1 ? one : `${n} ${many}`);

/**
 * The v2 matchups in one short line (PIVOT §2.1): counters, weak hits, guard fights. Read from the
 * plan's resolve beats (the outcome's events), never recomputed. Null when the raid had none.
 */
export function matchupLine(plan: ReplayPlan): string | null {
  const looks = plan.beats.flatMap((b) => (b.kind === 'resolve' && b.look ? [b.look] : []));
  const counters = looks.filter((l) => l.style === 'counter').length;
  const weak = looks.filter((l) => l.weak).length;
  const guards = looks.filter((l) => l.style === 'guard').length;
  const defender = plan.input.perspective === 'defender';
  const parts: string[] = [];
  if (defender) {
    if (counters) parts.push(`They countered ${times(counters, 'one of your pieces', 'of your pieces')}.`);
    if (weak) parts.push(`Your pieces found ${times(weak, 'a weak spot', 'weak spots')}: double damage.`);
    if (guards) parts.push(`Your guards pounced ${times(guards, 'once', 'times')}.`);
  } else {
    if (counters) parts.push(`Your crew countered ${times(counters, 'a piece', 'pieces')}. Right mouse, right fork!`);
    if (weak) parts.push(`${times(weak, 'A weak hit', 'weak hits')} stung double.`);
    if (guards) parts.push(`${times(guards, 'A guard', 'guards')} pounced.`);
  }
  return parts.length ? parts.join(' ') : null;
}
