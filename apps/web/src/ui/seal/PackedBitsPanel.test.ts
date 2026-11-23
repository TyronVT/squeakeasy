import { describe, expect, it } from 'vitest';
import { packLayout, type Layout } from '@squeakeasy/rules/v2';
import { binary32, layoutBitGroups } from '@/client/handles';
import { binaryGroups, groupBitsLabel } from './PackedBitsPanel';

const layout: Layout = {
  forks: [
    { kind: 'spike', lane: 1 },
    { kind: 'empty', lane: 0 },
    { kind: 'guardFrost', lane: 3 },
    { kind: 'grate', lane: 2 },
    { kind: 'axe', lane: 0 },
    { kind: 'vent', lane: 3 },
  ],
  vault: 2,
};

describe('packed v2 register words', () => {
  const packed = packLayout(layout);
  const groups = layoutBitGroups(packed);

  it('labels each fork’s kind bits and lane bits, and the door’s lane bits', () => {
    expect(groupBitsLabel(groups[2]!)).toBe('kind bits 111 (Frost guard), lane bits 11 (lane 4)');
    expect(groupBitsLabel(groups[1]!)).toMatch(/^kind bits \d{3} \(bare fork\), lane bits 00 \(lane 1\)$/);
    expect(groupBitsLabel(groups[6]!)).toBe('lane bits 10 (lane 3)');
  });

  it('splits binary32 at the group edges, door first, F1 last', () => {
    const chunks = binaryGroups(packed);
    expect(chunks).toHaveLength(7);
    expect(chunks.join('')).toBe(binary32(packed));
    expect(chunks[0]).toBe('10');
    expect(chunks.slice(1).every((c) => c.length === 5)).toBe(true);
    expect(chunks[6]).toBe(groups[0]!.bits.join(''));
  });
});
