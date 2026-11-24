import { DEFENDERS } from './defenders';
import type { Stakes } from './plan';
import { EXPLORATORY_VARIANTS, SNIFF_VARIANTS, blind, manifestBot, perfectBot, repeatBot, repeatDeckBot, sniffBot, type SniffVariant } from './raiders';
import type { PairResult, RoundResult } from './run';

export interface Gate {
  id: string;
  question: string;
  rule: string;
  measured: string;
  pass: boolean;
}

export interface Gates {
  gates: Gate[];
  /** Sniff variant that passes G1 with the most loot, or failing that, the one with the most loot after two sniffs. */
  variant: SniffVariant;
  variantPasses: boolean;
}

const pct = (x: number): string => `${x >= 0 ? '+' : ''}${(100 * x).toFixed(1)}%`;
const f0 = (x: number): string => x.toFixed(0);
const f2 = (x: number): string => x.toFixed(2);
const p0 = (x: number): string => `${(100 * x).toFixed(1)}%`;

/** Sniff variants a round ran; results saved before rounds 3–4 do not list them, so derive from the pairs. */
function variantsOf(r: RoundResult, exploratory = false): SniffVariant[] {
  const listed = exploratory ? r.exploratory : r.variants;
  if (listed) return listed;
  const all = exploratory ? EXPLORATORY_VARIANTS : SNIFF_VARIANTS;
  return all.filter((v) => r.pairs.some((p) => p.raider === `sniff1-${v}`));
}

function pairs(r: RoundResult, raider: string): PairResult[] {
  return r.pairs.filter((p) => p.raider === raider);
}
function mean(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0) / (xs.length || 1);
}
/** Mean over defender bots (each weighted equally). */
function loot(r: RoundResult, raider: string): number {
  return mean(pairs(r, raider).map((p) => p.main.loot));
}
function pair(r: RoundResult, raider: string, defender: string): PairResult {
  const p = r.pairs.find((x) => x.raider === raider && x.defender === defender);
  if (!p) throw new Error(`missing ${raider} × ${defender}`);
  return p;
}

export function sniffGains(r: RoundResult, v: SniffVariant): { one: number; two: number; l1: number; l2: number } {
  const lm = loot(r, 'manifest');
  const l1 = loot(r, `sniff1-${v}`);
  const l2 = loot(r, `sniff2-${v}`);
  return { one: l1 / lm - 1, two: l2 / l1 - 1, l1, l2 };
}

export function decideGates(r: RoundResult): Gates {
  const gates: Gate[] = [];
  const lb = loot(r, 'blind');
  const lm = loot(r, 'manifest');

  // G1
  const scored = variantsOf(r).map((v) => ({ v, ...sniffGains(r, v) }));
  const passing = scored.filter((s) => s.one >= 0.05 && s.two >= 0.05).sort((a, b) => b.l2 - a.l2);
  const chosen = passing[0] ?? [...scored].sort((a, b) => b.l2 - a.l2)[0];
  if (!chosen) throw new Error('no sniff variants');
  gates.push({
    id: 'G1',
    question: 'Does information pay?',
    rule: 'Manifest beats blind by ≥ 10% mean loot; each of the first two sniffs adds ≥ 5%.',
    measured: `manifest ${pct(lm / lb - 1)} over blind; with ${chosen.v}: whisker 1 ${pct(chosen.one)}, whisker 2 ${pct(chosen.two)}`,
    pass: lm / lb - 1 >= 0.1 && chosen.one >= 0.05 && chosen.two >= 0.05,
  });

  // G2
  const mp = pairs(r, 'manifest');
  const best = mean(mp.map((p) => p.main.loot));
  const worst = mean(mp.map((p) => p.worstCrew?.loot ?? 0));
  gates.push({
    id: 'G2',
    question: 'Does crew choice matter?',
    rule: 'With the manifest known, best crew beats worst crew by ≥ 15% mean loot.',
    measured: `best ${f0(best)} vs worst ${f0(worst)} gold: ${pct(best / worst - 1)}`,
    pass: best / worst - 1 >= 0.15,
  });

  // G3
  const tops = r.crewTable.map((t) => t.crews[0]?.crew ?? '');
  const counts = new Map<string, number>();
  for (const c of tops) counts.set(c, (counts.get(c) ?? 0) + 1);
  const [topCrew, topCount] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
  // Reported-only raiders (`repeat-deck`, added in P6) stay out of the gate, so its definition does not move.
  const raiders = [...new Set(r.pairs.map((p) => p.raider))].filter(
    (x) => x !== 'perfect' && x !== repeatDeckBot.name && !variantsOf(r, true).some((v) => x.endsWith(`-${v}`)),
  );
  const bestDef = raiders.map((x) => {
    const ps = pairs(r, x);
    return ps.reduce((a, b) => (b.main.loot < a.main.loot ? b : a)).defender;
  });
  const defCounts = new Map<string, number>();
  for (const d of bestDef) defCounts.set(d, (defCounts.get(d) ?? 0) + 1);
  const [topDef, topDefN] = [...defCounts.entries()].sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
  const crewShare = topCount / tops.length;
  gates.push({
    id: 'G3',
    question: 'Any dominant strategy?',
    rule: 'No crew is the best response to more than 60% of defender bots; no defender bot is best against every raider bot.',
    measured: `top crew ${topCrew} is best vs ${topCount}/${tops.length} defenders (${p0(crewShare)}); ${topDef} is the best defence vs ${topDefN}/${raiders.length} raider bots`,
    pass: crewShare <= 0.6 && topDefN < raiders.length,
  });

  // G4
  const rRandom = pair(r, 'repeat', 'random').main.loot;
  const rAdaptive = pair(r, 'repeat', 'adaptive').main.loot;
  gates.push({
    id: 'G4',
    question: 'Does the defender have a game?',
    rule: 'Adaptive defender cuts the repeat raider’s loot by ≥ 10% compared with the random defender.',
    measured: `second raid ${f0(rAdaptive)} vs adaptive, ${f0(rRandom)} vs random: ${pct(rAdaptive / rRandom - 1)}`,
    pass: rAdaptive / rRandom - 1 <= -0.1,
  });

  // G5
  const unchanged = pairs(r, 'repeat').filter((p) => p.defender !== 'adaptive');
  const g1 = mean(unchanged.map((p) => p.first?.loot ?? 0));
  const g2 = mean(unchanged.map((p) => p.main.loot));
  gates.push({
    id: 'G5',
    question: 'Snowball',
    rule: 'Repeat raider gains ≤ 25% on the second raid of an unchanged layout.',
    measured: `first ${f0(g1)} → second ${f0(g2)} gold: ${pct(g2 / g1 - 1)}`,
    pass: g2 / g1 - 1 <= 0.25,
  });

  // G6
  const bStars = pair(r, 'blind', 'random').main.stars;
  const informed = ['manifest', `sniff1-${chosen.v}`, `sniff2-${chosen.v}`];
  const vr = informed.map((x) => mean(pairs(r, x).map((p) => p.main.vaultRate)));
  gates.push({
    id: 'G6',
    question: 'Sanity',
    rule: 'Blind vs random averages 1.0–2.0 stars; informed vault rate stays within 10–35%.',
    measured: `blind vs random ${f2(bStars)} stars; vault rate ${informed.map((x, i) => `${x} ${p0(vr[i] ?? 0)}`).join(', ')}`,
    pass: bStars >= 1 && bStars <= 2 && vr.every((v) => v >= 0.1 && v <= 0.35),
  });

  return { gates, variant: chosen.v, variantPasses: passing.length > 0 };
}

/** G5's numbers for the deck-rotation variant (`repeat-deck`), or null for rounds run before P6 added it. */
interface DeckVariant {
  first: number;
  second: number;
  gain: number;
  fresh: number;
  freshGain: number;
}

export function deckVariant(r: RoundResult): DeckVariant | null {
  const ps = pairs(r, repeatDeckBot.name).filter((p) => p.defender !== 'adaptive');
  if (!ps.length) return null;
  const first = mean(ps.map((p) => p.first?.loot ?? 0));
  const second = mean(ps.map((p) => p.main.loot));
  const fresh = mean(ps.map((p) => p.fresh?.loot ?? 0));
  return { first, second, gain: second / first - 1, fresh, freshGain: fresh / first - 1 };
}

const deckLine = (d: DeckVariant): string =>
  `G5 beside the gate, with the deck rotating (\`repeat-deck\`, reported only): the second raid meets the next of 3 slots the same defender built. First ${f0(d.first)} → second ${f0(d.second)} gold (${pct(d.gain)}) reusing the first raid when the manifest matches; ${f0(d.fresh)} (${pct(d.freshGain)}) raiding the new slot fresh. Same defenders as G5 (\`adaptive\` left out).`;

/** Markdown table; a column is right-aligned when every cell in it is a number (with %, + or −). */
function table(head: string[], rows: string[][]): string {
  const line = (cells: string[]): string => `| ${cells.join(' | ')} |`;
  const numeric = (i: number): boolean => rows.length > 0 && rows.every((r) => /^[+-]?[\d.,]+%?$/.test(r[i] ?? ''));
  return [line(head), line(head.map((_, i) => (numeric(i) ? '---:' : '---'))), ...rows.map(line)].join('\n');
}

function cfgRows(r: RoundResult): string[][] {
  const c = r.cfg;
  return [
    ['Crew HP', String(c.crewHp)],
    ['Piece damage (spike, grate, axe, vent)', String(c.pieceDamage)],
    ['Guard damage', String(c.guardDamage)],
    ['Weak multiplier', `×${c.weakMultiplier}`],
    ['Costs', Object.entries(c.cost).map(([k, v]) => `${k} ${v}`).join(', ')],
    ['Rig budget', String(c.baseBudget)],
    ['A hit costs that fork\u2019s pantry slice', c.hitDropsSlice ? 'yes' : 'no'],
    // Results saved before P6 have no vaultLootDiv: they took half.
    ['A vaulted raid takes', (c.vaultLootDiv ?? 2) === 2 ? 'half the vault' : `1/${c.vaultLootDiv} of the vault`],
    ['Vault question costs', `${r.vaultCost ?? 1} whisker${(r.vaultCost ?? 1) > 1 ? 's' : ''} (others 1; 2 per seal)`],
  ];
}

function roundSection(r: RoundResult, g: Gates, stakes: Stakes): string {
  const defs = DEFENDERS.map((d) => d.name);
  const raiderNames = [...new Set(r.pairs.map((p) => p.raider))];
  const out: string[] = [];
  out.push(`## ${r.round}: ${r.why}`, '');
  out.push(table(['Constant', 'Value'], cfgRows(r)), '');
  out.push('### Gates', '');
  out.push(table(['#', 'Question', 'Pass when', 'Measured', 'Result'], g.gates.map((x) => [x.id, x.question, x.rule, x.measured, x.pass ? '✅ pass' : '❌ fail'])), '');
  const deck = deckVariant(r);
  if (deck) out.push(deckLine(deck), '');

  out.push('### Mean loot (gold) by raider × defender', '');
  out.push(
    `Store ${stakes.store}, vault ${stakes.vault}: at most ${(stakes.store / 8) * 6} from the pantry plus ${Math.floor(stakes.vault / (r.cfg.vaultLootDiv ?? 2))} from the vault. ${r.raids.toLocaleString('en')} raids per cell.`,
    '',
  );
  out.push(
    table(
      ['Raider', ...defs, 'mean'],
      raiderNames.map((x) => [x, ...defs.map((d) => f0(pair(r, x, d).main.loot)), f0(loot(r, x))]),
    ),
    '',
  );

  out.push('### Other metrics (mean over defender bots)', '');
  const key = ['blind', 'manifest', `sniff1-${g.variant}`, `sniff2-${g.variant}`, 'repeat', ...(deck ? [repeatDeckBot.name] : []), 'perfect'];
  out.push(
    table(
      ['Raider', 'Stars', 'Pantry loot', 'Vault rate', 'Crew survives F6'],
      key.map((x) => {
        const ps = pairs(r, x);
        return [x, f2(mean(ps.map((p) => p.main.stars))), f0(mean(ps.map((p) => p.main.storeLoot))), p0(mean(ps.map((p) => p.main.vaultRate))), p0(mean(ps.map((p) => p.main.survival)))];
      }),
    ),
    '',
  );

  out.push('### Sniff families (loot gained per sniff)', '');
  out.push(
    'A*n*: "any *element* in forks a..b?" with ranges up to *n* forks wide. B: "is the vault in the top two lanes?" S (scout): "send a scout down lane *L* through F1–F3 (or F4–F6): which forks block it?" Columns are by whiskers spent: a raider has 2 per seal.',
    '',
  );
  out.push(
    table(
      ['Variant', 'Loot, 1 whisker', 'Loot, 2 whiskers', 'Whisker 1 adds', 'Whisker 2 adds'],
      variantsOf(r).map((v) => {
        const s = sniffGains(r, v);
        return [v + (v === g.variant ? (g.variantPasses ? ' (ship)' : ' (most loot)') : ''), f0(s.l1), f0(s.l2), pct(s.one), pct(s.two)];
      }),
    ),
    '',
  );

  out.push('#### Exploratory: a lane family (not in PIVOT §2.5, never used by the gates)', '');
  out.push(
    'C: "does anything at fork *j* cover lane *l*?" PIVOT §5\'s no-go fallback ships "lane and vault questions"; this is data for that call.',
    '',
  );
  out.push(
    table(
      ['Variant', 'Loot, 1 sniff', 'Loot, 2 sniffs', 'Sniff 1 adds', 'Sniff 2 adds', 'Vault rate, 2 sniffs'],
      variantsOf(r, true).map((v) => {
        const s = sniffGains(r, v);
        return [v, f0(s.l1), f0(s.l2), pct(s.one), pct(s.two), p0(mean(pairs(r, `sniff2-${v}`).map((p) => p.main.vaultRate)))];
      }),
    ),
    '',
  );

  out.push('### Crew choice', '');
  const mp = pairs(r, 'manifest');
  out.push(
    table(
      ['Defender', 'Best crew for manifest', 'Worst crew for manifest', 'Gap'],
      mp.map((p) => [p.defender, f0(p.main.loot), f0(p.worstCrew?.loot ?? 0), pct(p.main.loot / (p.worstCrew?.loot ?? 1) - 1)]),
    ),
    '',
  );
  out.push('Fixed crew compositions with a random route (P plain, E ember, I iron, F frost), top three per defender:', '');
  out.push(
    table(
      ['Defender', '1st', '2nd', '3rd', 'worst'],
      r.crewTable.map((t) => {
        const c = t.crews;
        const cell = (i: number): string => (c[i] ? `${c[i].crew} ${f0(c[i].loot)}` : '');
        return [t.defender, cell(0), cell(1), cell(2), cell(c.length - 1)];
      }),
    ),
    '',
  );

  out.push('### Repeat raids', '');
  if (deck) {
    out.push(
      'Same layout: G5\u2019s `repeat`. Next slot: `repeat-deck`, whose second raid meets the next slot of a 3-slot deck (the game rotates the deck every raid), reusing the first raid when the manifest matches, or fresh (as `manifest`, ignoring the first raid). A fourth raid would meet the first slot again, so the same-layout column still applies to a raider who comes back once round the deck.',
      '',
    );
    out.push(
      table(
        ['Defender', 'First raid', 'Second raid, same layout', 'Change', 'Next slot, reusing', 'Change', 'Next slot, fresh', 'Change'],
        pairs(r, 'repeat').map((p) => {
          const d = pair(r, repeatDeckBot.name, p.defender);
          return [
            p.defender,
            f0(p.first?.loot ?? 0),
            f0(p.main.loot),
            pct(p.main.loot / (p.first?.loot ?? 1) - 1),
            f0(d.main.loot),
            pct(d.main.loot / (d.first?.loot ?? 1) - 1),
            f0(d.fresh?.loot ?? 0),
            pct((d.fresh?.loot ?? 0) / (d.first?.loot ?? 1) - 1),
          ];
        }),
      ),
      '',
    );
  } else {
    out.push(
      table(
        ['Defender', 'First raid', 'Second raid', 'Change'],
        pairs(r, 'repeat').map((p) => [p.defender, f0(p.first?.loot ?? 0), f0(p.main.loot), pct(p.main.loot / (p.first?.loot ?? 1) - 1)]),
      ),
      '',
    );
  }

  out.push('### New players: L0 crew (plain, ember) against full burrows', '');
  out.push(
    table(
      ['Defender', 'Manifest bot, all elements', 'Manifest bot, L0 crew', 'Gap'],
      r.l0.map((p) => {
        const full = pair(r, 'manifest', p.defender).main.loot;
        return [p.defender, f0(full), f0(p.main.loot), pct(p.main.loot / full - 1)];
      }),
    ),
    '',
  );
  out.push(`Round ran in ${r.seconds.toFixed(0)} s.`, '');
  return out.join('\n');
}

export function writeReport(results: RoundResult[], stakes: Stakes): string {
  const last = results[results.length - 1];
  if (!last) return '';
  const all = results.map((r) => ({ r, g: decideGates(r) }));
  const final = all[all.length - 1] as { r: RoundResult; g: Gates };
  const g12 = final.g.gates.filter((x) => x.id === 'G1' || x.id === 'G2').every((x) => x.pass);
  const out: string[] = [];
  out.push('# Balance report: Crews & Kinds (P1, re-run in P6)', '');
  out.push('Generated by `pnpm --filter @squeakeasy/rules sim`. Do not edit by hand; edit `packages/rules/sim/` and re-run.', '');
  out.push('## Verdict', '');
  const failed = final.g.gates.filter((x) => !x.pass).map((x) => x.id);
  out.push(
    g12
      ? `**G1 and G2 pass on ${final.r.round}**, so by PIVOT §5 the pivot is not a no-go.`
      : `**${failed.filter((x) => x === 'G1' || x === 'G2').join(' and ')} ${failed.filter((x) => x === 'G1' || x === 'G2').length > 1 ? 'fail' : 'fails'} on ${final.r.round}**. By PIVOT §5's rule that is a no-go: ship the baseline plus sniff (lane and vault questions only) and revenge raid.`,
    '',
    `Failing on ${final.r.round}: ${failed.length ? failed.join(', ') : 'none'}. The go / no-go decision is the owner's.`,
    '',
  );
  const finalDeck = deckVariant(final.r);
  if (finalDeck) out.push(deckLine(finalDeck), '');
  out.push(table(['Round', ...final.g.gates.map((x) => x.id)], all.map(({ r, g }) => [r.round, ...g.gates.map((x) => (x.pass ? '✅' : '❌'))])), '');
  out.push(
    final.g.variantPasses
      ? `Sniff families to ship: **${final.g.variant}**.`
      : `No sniff family passes G1. The most loot after two sniffs comes from **${final.g.variant}**.`,
    '',
  );
  out.push('## Bots', '');
  out.push(
    table(
      ['Raider', 'Plays'],
      [blind, manifestBot, sniffBot('A6', 1), sniffBot('A6', 2), repeatBot, repeatDeckBot, perfectBot].map((b) => [b.name.replace('-A6', '-*'), b.about.replace('(A6)', '(per family variant)')]),
    ),
    '',
  );
  out.push(table(['Defender', 'Plays'], DEFENDERS.map((d) => [d.name, d.about])), '');
  out.push(
    'Raider bots know the rules and the manifest, and assume pieces sit at uniformly random forks and lanes. They do not model the defender bot they face. Every defender bot rigs with the base budget and all piece kinds unlocked; raiders have all four crew elements unless noted.',
    '',
  );
  for (const { r, g } of [...all].reverse()) out.push(roundSection(r, g, stakes));
  out.push('## Limits', '');
  out.push(
    '- Bots show whether decisions matter mathematically, not whether they feel good.',
    '- Nothing here measures chain compute cost; that is P2.',
    '- Raider bots plan on sampled beliefs (1,000 layouts for crew choice, 400 for sniff and route plans, 160 for the repeat raid), so plans are near-optimal, not optimal.',
    '- "Loot" is pantry plus vault gold at fixed stakes (pantry 1600, vault 1600). A vault-heavy or pantry-heavy economy would weigh the vault sniff differently, and so does the share a vaulted raid takes (half until round 4, a quarter from round 5).',
    '- A raid walks every fork it survives, and each fork holds one piece, so a survived raid shows a safe lane at every fork. That pantry snowball is structural: in P6 exploration, budget, costs and damage moved G5 by a point or two; the vault\u2019s share moved it most.',
    '- A scout answers about cells the route may never walk. That is deliberate (a sniff is a paid question), but the privacy rule in PIVOT §3.2 would need an explicit "except what a sniff answers" clause.',
    '- Sniff bots spend whiskers greedily by expected loot. When the vault question costs 2, they weigh it against the best cheap question plus its best follow-up.',
    '- The repeat raider plans as if the layout were unchanged. Against `adaptive` that belief is stale on purpose: it measures what re-rigging costs a raider who keeps coming back.',
    '- `repeat-deck` assumes every deck slot is built by the same bot, independently. A real defender may fill slots alike or differently; it cannot hide which slot is next, and the next slot\u2019s manifest is public.',
    '- Sniff questions are chosen by expected loot after the answer, using a quick planner over the eight best crews for the manifest.',
    '',
  );
  return out.join('\n');
}
