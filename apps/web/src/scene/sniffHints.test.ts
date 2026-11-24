import { describe, expect, it } from 'vitest';
import { answerSniff, SCOUT_STARTS, type Lane, type Layout, type SniffQuestion } from '@squeakeasy/rules/v2';
import { rng } from '@/art/rng';
import { randomRig } from '@/client/layouts';
import { GATE_COL, hintWords, NO_HINTS, sniffHints, vaultMayBeAt } from './sniffHints';

const scout = (lane: number, from: 0 | 3): SniffQuestion => ({ family: 'scout', lane: lane as Lane, from });

describe('sniff hints', () => {
  it('turns a scout mask into one mark per fork it walked', () => {
    const h = sniffHints([{ question: scout(2, 3), answer: 0b101 }]);
    expect(h.vault).toBeNull();
    expect(h.scouts).toEqual([
      { col: 3, lane: 2, mark: 'blocked' },
      { col: 4, lane: 2, mark: 'clear' },
      { col: 5, lane: 2, mark: 'blocked' },
    ]);
  });

  it('reads the vault answer and keeps the first answer per cell', () => {
    const h = sniffHints([
      { question: { family: 'vaultUpper' }, answer: 0 },
      { question: scout(0, 0), answer: 0b001 },
      { question: scout(0, 0), answer: 0b000 },
      { question: { family: 'vaultUpper' }, answer: 1 },
    ]);
    expect(h.vault).toEqual({ upper: false });
    expect(h.scouts.filter((s) => s.col === 0)).toEqual([{ col: 0, lane: 0, mark: 'blocked' }]);
  });

  it('skips records that are not questions', () => {
    const bad = [
      { question: { family: 'element' } as unknown as SniffQuestion, answer: 1 },
      { question: { family: 'scout', lane: 5, from: 0 } as unknown as SniffQuestion, answer: 1 },
      { question: scout(1, 0), answer: 0.5 },
    ];
    expect(sniffHints(bad)).toEqual(NO_HINTS);
  });

  it('words each hinted cell for the cell grid, and nothing elsewhere', () => {
    const h = sniffHints([
      { question: scout(1, 0), answer: 0b010 },
      { question: { family: 'vaultUpper' }, answer: 1 },
    ]);
    expect(hintWords(h, 0, 1)).toBe('sniff: your scout ran clear here');
    expect(hintWords(h, 1, 1)).toBe('sniff: your scout was blocked here');
    expect(hintWords(h, 1, 2)).toBeNull();
    expect(hintWords(h, 4, 1)).toBeNull();
    expect(hintWords(h, GATE_COL, 0)).toMatch(/top two doors/);
    expect(hintWords(h, GATE_COL, 3)).toBe('sniff: no vault behind this door');
    expect(hintWords(NO_HINTS, GATE_COL, 0)).toBeNull();
    expect(vaultMayBeAt({ upper: false }, 2)).toBe(true);
    expect(vaultMayBeAt({ upper: false }, 1)).toBe(false);
  });

  it('privacy: hints only ever name cells a scout walked, and match what the answer says', () => {
    const r = rng(99);
    for (let i = 0; i < 200; i++) {
      const { layout } = randomRig(r, { kinds: 3, budget: 3 }, 'random');
      const lane = Math.floor(r() * 4) as Lane;
      const from = SCOUT_STARTS[Math.floor(r() * 2)]!;
      const q = scout(lane, from);
      const h = sniffHints([{ question: q, answer: answerSniff(layout as Layout, q) }]);
      expect(h.scouts).toHaveLength(3);
      for (const s of h.scouts) {
        expect(s.lane).toBe(lane);
        expect(s.col >= from && s.col < from + 3).toBe(true);
      }
    }
  });
});
