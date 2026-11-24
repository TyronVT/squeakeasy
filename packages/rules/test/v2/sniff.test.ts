import { describe, expect, it } from 'vitest';
import {
  FORKS,
  LANES,
  PIECE_KINDS,
  SCOUT_FORKS,
  SCOUT_STARTS,
  SNIFFS_PER_SEAL,
  WHISKERS_PER_SNIFF,
  WHISKERS_PER_VAULT_SNIFF,
  answerSniff,
  covers,
  describeSniff,
  describeSniffAnswer,
  isValidSniff,
  packSniff,
  scoutBlocked,
  scoutMask,
  sealSniffRoom,
  sniffCost,
  shuttersBlockSniff,
  sniffProblem,
  unpackSniff,
  type ForkPiece,
  type Lane,
  type Layout,
  type PieceKind,
  type SniffQuestion,
} from '../../src/v2';
import { rng } from '../rng';
import { P, lay, randomLayout } from './helpers';

// F1 spike L0, F2 grate L1, F3 grate L2, F4 frost guard L3 (also patrols L0), F5 empty, F6 axe L0. Vault L2.
const rigged = lay([P('spike', 0), P('grate', 1), P('grate', 2), P('guardFrost', 3), P('empty'), P('axe', 0)], 2);
const scout = (lane: Lane, from: 0 | 3): SniffQuestion => ({ family: 'scout', lane, from });
const VAULT: SniffQuestion = { family: 'vaultUpper' };

const ALL_QUESTIONS: SniffQuestion[] = [
  VAULT,
  ...SCOUT_STARTS.flatMap((from) => [0, 1, 2, 3].map((lane) => scout(lane as Lane, from))),
];

describe('scout', () => {
  it('two starts walk every fork exactly once', () => {
    const walked = SCOUT_STARTS.flatMap((from) => Array.from({ length: SCOUT_FORKS }, (_, i) => from + i));
    expect(walked).toEqual([0, 1, 2, 3, 4, 5]);
    expect(walked).toHaveLength(FORKS);
  });

  it('answers a 3-bit mask: bit i for fork from+i', () => {
    expect(answerSniff(rigged, scout(0, 0))).toBe(0b001); // spike at F1
    expect(answerSniff(rigged, scout(1, 0))).toBe(0b010); // grate at F2
    expect(answerSniff(rigged, scout(2, 0))).toBe(0b100); // grate at F3
    expect(answerSniff(rigged, scout(3, 0))).toBe(0);
    expect(answerSniff(rigged, scout(0, 3))).toBe(0b101); // guard at F4 wraps to L0; axe at F6
    expect(answerSniff(rigged, scout(3, 3))).toBe(0b001); // guard's own lane
    expect(answerSniff(rigged, scout(1, 3))).toBe(0);
  });

  it('any piece blocks; a guard blocks on either of its lanes; empty never blocks', () => {
    for (const kind of PIECE_KINDS) {
      for (let pl = 0; pl < LANES; pl++) {
        const piece: ForkPiece = { kind, lane: pl as Lane };
        const l = lay([piece, P('empty'), P('empty'), P('empty'), P('empty'), piece]);
        for (let lane = 0; lane < LANES; lane++) {
          const want = covers(piece, lane as Lane) ? 1 : 0;
          expect(answerSniff(l, scout(lane as Lane, 0))).toBe(want);
          expect(answerSniff(l, scout(lane as Lane, 3))).toBe(want << 2);
        }
      }
    }
  });

  it('scoutMask agrees with answerSniff and scoutBlocked reads the mask', () => {
    expect(scoutMask(rigged, 0, 3)).toBe(answerSniff(rigged, scout(0, 3)));
    expect(scoutBlocked(3, 0b101)).toEqual([3, 5]);
    expect(scoutBlocked(0, 0)).toEqual([]);
    expect(scoutBlocked(0, 0b111)).toEqual([0, 1, 2]);
  });
});

describe('vault question', () => {
  it('answers 1 for lanes 0 and 1, 0 otherwise', () => {
    expect(answerSniff(rigged, VAULT)).toBe(0);
    expect([0, 1, 2, 3].map((v) => answerSniff({ ...rigged, vault: v as Lane }, VAULT))).toEqual([1, 1, 0, 0]);
  });
});

describe('sniff validation and cost', () => {
  it('accepts the scout from F1 or F4 on any lane, and the vault question', () => {
    for (const q of ALL_QUESTIONS) expect(isValidSniff(q)).toBe(true);
    expect(ALL_QUESTIONS).toHaveLength(9);
  });

  it('rejects other starts, lanes, families and junk', () => {
    expect(isValidSniff({ family: 'scout', lane: 0, from: 1 })).toBe(false);
    expect(isValidSniff({ family: 'scout', lane: 0, from: 4 })).toBe(false);
    expect(isValidSniff({ family: 'scout', lane: 4, from: 0 })).toBe(false);
    expect(isValidSniff({ family: 'scout', lane: 1.5, from: 0 })).toBe(false);
    expect(isValidSniff({ family: 'scout', lane: '1', from: 0 })).toBe(false);
    expect(isValidSniff({ family: 'element', element: 'iron', from: 0, to: 5 })).toBe(false);
    expect(isValidSniff(null)).toBe(false);
    expect(isValidSniff(undefined)).toBe(false);
    expect(isValidSniff(3)).toBe(false);
  });

  it('a scout costs 1 whisker, the vault question 2', () => {
    expect(WHISKERS_PER_SNIFF).toBe(1);
    expect(WHISKERS_PER_VAULT_SNIFF).toBe(2);
    expect(sniffCost(scout(2, 3))).toBe(WHISKERS_PER_SNIFF);
    expect(sniffCost(VAULT)).toBe(WHISKERS_PER_VAULT_SNIFF);
  });
});

describe('sniffs per seal', () => {
  it('a seal takes two scouts or the vault question', () => {
    expect(SNIFFS_PER_SEAL).toBe(2);
    expect(sealSniffRoom(0)).toBe(2);
    expect(sealSniffRoom(1)).toBe(1);
    expect(sealSniffRoom(2)).toBe(0);
    expect(sealSniffRoom(5)).toBe(0);

    const plenty = 5;
    expect(sniffProblem(scout(0, 0), { whiskers: plenty, spentOnSeal: 0 })).toBeNull();
    expect(sniffProblem(scout(0, 0), { whiskers: plenty, spentOnSeal: 1 })).toBeNull();
    expect(sniffProblem(scout(0, 0), { whiskers: plenty, spentOnSeal: 2 })).toMatch(/reseals/);
    expect(sniffProblem(VAULT, { whiskers: plenty, spentOnSeal: 0 })).toBeNull();
    expect(sniffProblem(VAULT, { whiskers: plenty, spentOnSeal: 1 })).toMatch(/left on this seal/);
  });

  it('needs the whiskers too', () => {
    expect(sniffProblem(scout(0, 0), { whiskers: 0, spentOnSeal: 0 })).toMatch(/whiskers/);
    expect(sniffProblem(scout(0, 0), { whiskers: 1, spentOnSeal: 0 })).toBeNull();
    expect(sniffProblem(VAULT, { whiskers: 1, spentOnSeal: 0 })).toMatch(/2 whiskers/);
    expect(sniffProblem(VAULT, { whiskers: 2, spentOnSeal: 0 })).toBeNull();
  });

  it('rejects a question the contract would not take', () => {
    expect(sniffProblem({ family: 'scout', lane: 0, from: 2 }, { whiskers: 3, spentOnSeal: 0 })).toMatch(/nowhere/);
  });

  it('waits while the target\'s shutters are down (no revenge exception), in the contract\'s order', () => {
    expect(shuttersBlockSniff(2000, 1999)).toBe(true);
    expect(shuttersBlockSniff(2000, 2000)).toBe(false);
    expect(shuttersBlockSniff(0, 1500)).toBe(false);
    const up = { whiskers: 5, spentOnSeal: 0, shieldUntil: 2000, now: 1500 };
    expect(sniffProblem(scout(0, 0), up)).toMatch(/shutters/);
    expect(sniffProblem(VAULT, up)).toMatch(/shutters/);
    expect(sniffProblem(scout(0, 0), { ...up, now: 2000 })).toBeNull();
    // Contract order: a bad question first, then the shutters, then the seal's room and the whiskers.
    expect(sniffProblem({ family: 'scout', lane: 0, from: 2 }, up)).toMatch(/nowhere/);
    expect(sniffProblem(scout(0, 0), { ...up, spentOnSeal: 2, whiskers: 0 })).toMatch(/shutters/);
    // Without shutters given, the check is skipped (older callers).
    expect(sniffProblem(scout(0, 0), { whiskers: 5, spentOnSeal: 0 })).toBeNull();
  });
});

describe('describeSniff', () => {
  it('reads short, forks and lanes 1-based', () => {
    expect(describeSniff(scout(1, 0))).toBe('Scout lane 2 through F1–F3?');
    expect(describeSniff(scout(3, 3))).toBe('Scout lane 4 through F4–F6?');
    expect(describeSniff(VAULT)).toBe('Is the vault in the top two lanes?');
  });

  it('reads answers', () => {
    expect(describeSniffAnswer(scout(0, 3), 0)).toBe('Lane 1 runs clear through F4, F5 and F6.');
    expect(describeSniffAnswer(scout(0, 3), 0b101)).toBe('Blocked at F4 and F6; F5 is clear.');
    expect(describeSniffAnswer(scout(0, 0), 0b001)).toBe('Blocked at F1; F2 and F3 are clear.');
    expect(describeSniffAnswer(scout(0, 0), 0b111)).toMatch(/^Blocked at F1, F2 and F3\./);
    expect(describeSniffAnswer(VAULT, 1)).toMatch(/^Yes/);
    expect(describeSniffAnswer(VAULT, 0)).toMatch(/^No/);
  });
});

describe('packSniff / unpackSniff', () => {
  it('round-trips every question in one byte', () => {
    const seen = new Set<number>();
    for (const q of ALL_QUESTIONS) {
      const n = packSniff(q);
      expect(n).toBeGreaterThan(0);
      expect(n).toBeLessThan(32);
      expect(unpackSniff(n)).toEqual(q);
      seen.add(n);
    }
    expect(seen.size).toBe(ALL_QUESTIONS.length);
  });

  it('fixes the bit layout the contract reads', () => {
    expect(packSniff(VAULT)).toBe(1);
    expect(packSniff(scout(0, 0))).toBe(0b00010);
    expect(packSniff(scout(3, 0))).toBe(0b01110);
    expect(packSniff(scout(2, 3))).toBe(0b11010);
  });

  it('rejects every byte that is not a question', () => {
    const valid = new Set(ALL_QUESTIONS.map(packSniff));
    for (let n = 0; n < 32; n++) if (!valid.has(n)) expect(() => unpackSniff(n)).toThrow(RangeError);
    for (const bad of [-1, 32, 1.5, Number.NaN]) expect(() => unpackSniff(bad)).toThrow(RangeError);
    expect(() => packSniff({ family: 'scout', lane: 0, from: 1 } as never)).toThrow(RangeError);
  });
});

/**
 * Privacy (PIVOT §2.9): a sniff answer is a paid reveal of exactly what it asks. A scout says, for its three
 * forks, whether something covers its lane: not what, not which lane a guard stands on, nothing about other
 * forks, lanes or the vault. The vault question says only whether the vault is in the top two lanes.
 */
describe('privacy: a sniff reveals only what it asks', () => {
  const rand = rng(0x5c07);
  const randomPiece = (): ForkPiece => ({
    kind: PIECE_KINDS[Math.floor(rand() * PIECE_KINDS.length)] as PieceKind,
    lane: Math.floor(rand() * LANES) as Lane,
  });

  /** A layout that agrees with `l` only on whether each scouted fork covers `lane`. */
  function scoutTwin(l: Layout, lane: Lane, from: number): Layout {
    const forks = l.forks.map((f, j) => {
      if (j < from || j >= from + SCOUT_FORKS) return randomPiece();
      for (;;) {
        const p = randomPiece();
        if (covers(p, lane) === covers(f, lane)) return p;
      }
    });
    return { forks, vault: Math.floor(rand() * LANES) as Lane };
  }

  it('a scout answer depends only on whether its forks cover its lane', () => {
    for (let i = 0; i < 3000; i++) {
      const l = randomLayout(rand);
      const lane = Math.floor(rand() * LANES) as Lane;
      const from = SCOUT_STARTS[Math.floor(rand() * SCOUT_STARTS.length)] as 0 | 3;
      const a = answerSniff(l, scout(lane, from));
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThan(1 << SCOUT_FORKS);
      for (let k = 0; k < 4; k++) expect(answerSniff(scoutTwin(l, lane, from), scout(lane, from))).toBe(a);
    }
  });

  it('the vault answer depends only on whether the vault is in the top two lanes', () => {
    for (let i = 0; i < 2000; i++) {
      const l = randomLayout(rand);
      const a = answerSniff(l, VAULT);
      const twinVault = (a === 1 ? [0, 1] : [2, 3])[Math.floor(rand() * 2)] as Lane;
      const twin: Layout = { forks: l.forks.map(() => randomPiece()), vault: twinVault };
      expect(answerSniff(twin, VAULT)).toBe(a);
    }
  });
});
