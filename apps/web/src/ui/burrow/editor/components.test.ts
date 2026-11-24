// Static-markup checks of the piece editor's pieces: locked tags say why, the empty tag is a toggle,
// the kit shows the budget the rules count, the manifest slip shows the seal problem.
import * as React from 'react';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { manifestOf, PLACED_KINDS, unlockedKinds, type Layout } from '@squeakeasy/rules/v2';
import { pieceLockReason } from '@/ui/v2';
import { EraserChip } from './EraserChip';
import { ManifestPreview } from './ManifestPreview';
import { PiecePalette } from './PiecePalette';
import { RigKit } from './RigKit';
import { burrowEditorGalleryEntries } from './gallery';

// Vitest compiles TSX with the classic runtime (React.createElement); Next uses the automatic one.
(globalThis as { React?: typeof React }).React = React;

const html = (el: ReactElement): string => renderToStaticMarkup(el);
const noop = () => {};
const count = (s: string, re: RegExp) => (s.match(re) ?? []).length;

describe('PiecePalette', () => {
  it('has a tag per piece plus the empty tag, the pick pressed', () => {
    const m = html(createElement(PiecePalette, { tool: 'grate', unlocked: unlockedKinds(3), onSelect: noop }));
    expect(count(m, /<button/g)).toBe(PLACED_KINDS.length + 1);
    expect(count(m, /aria-pressed="true"/g)).toBe(1);
    expect(m).toMatch(/data-kind="grate"[^>]*aria-pressed="true"|aria-pressed="true"[^>]*data-kind="grate"/);
    expect(m).toContain('role="group"');
    expect(m).toContain('aria-label="Pieces"');
  });

  it('locks the kinds the Trap kinds level has not brought, with the reason', () => {
    const m = html(createElement(PiecePalette, { tool: 'spike', unlocked: unlockedKinds(0), onSelect: noop }));
    expect(count(m, /aria-disabled="true"/g)).toBe(PLACED_KINDS.length - unlockedKinds(0).length);
    expect(m).toContain(pieceLockReason('guardFrost'));
    expect(m).toContain(pieceLockReason('axe'));
  });
});

describe('EraserChip', () => {
  it('is a 44 px paper tag toggle named Clear fork', () => {
    expect(html(createElement(EraserChip, { selected: false, onSelect: noop }))).toMatch(/<button[^>]*aria-pressed="false"/);
    const on = html(createElement(EraserChip, { selected: true, onSelect: noop }));
    expect(on).toMatch(/<button[^>]*aria-pressed="true"/);
    expect(on).toContain('Clear fork');
    expect(on).toContain('costs nothing');
  });
});

describe('RigKit', () => {
  it('shows the budget it is given, with the pick’s preview, and the hint', () => {
    const m = html(createElement(RigKit, { tool: 'axe', unlocked: unlockedKinds(1), onSelect: noop, used: 7, total: 12, pending: 2 }));
    expect(m).toContain('Budget 7 of 12, this piece adds 2');
    expect(m).toContain('Rig kit');
    expect(m).toContain('Swinging axe (2 points)');
  });

  it('lists wrapping guards', () => {
    const m = html(
      createElement(RigKit, {
        tool: 'spike',
        unlocked: unlockedKinds(3),
        onSelect: noop,
        used: 3,
        total: 12,
        pending: 0,
        wrapNotes: ['F2: the Iron guard on lane 4 also guards lane 1.'],
      }),
    );
    expect(m).toContain('Guards that wrap round');
    expect(m).toContain('also guards lane 1');
  });
});

describe('ManifestPreview', () => {
  const layout: Layout = {
    forks: [
      { kind: 'spike', lane: 0 },
      { kind: 'spike', lane: 1 },
      { kind: 'guardIron', lane: 2 },
      { kind: 'empty', lane: 0 },
      { kind: 'empty', lane: 0 },
      { kind: 'empty', lane: 0 },
    ],
    vault: 0,
  };

  it('summarises the manifest and the points, and shows the seal problem', () => {
    const m = html(createElement(ManifestPreview, { manifest: manifestOf(layout), used: 5, total: 12, problem: 'That piece is still locked.' }));
    expect(m).toContain('3 pieces: 2 × Spike, 1 × Iron guard · 5 of 12 points');
    expect(m).toContain('That piece is still locked.');
    expect(m).toContain('aria-label="Manifest preview"');
  });

  it('says so when nothing is rigged', () => {
    const bare = { forks: layout.forks.map(() => ({ kind: 'empty' as const, lane: 0 as const })), vault: 0 as const };
    const m = html(createElement(ManifestPreview, { manifest: manifestOf(bare), used: 0, total: 12, problem: null }));
    expect(m).toContain('Nothing rigged');
    expect(m).not.toContain('seal-problem');
  });
});

describe('gallery cards', () => {
  it('have unique kebab-case ids, play buttons, and render', () => {
    const ids = burrowEditorGalleryEntries.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const e of burrowEditorGalleryEntries) {
      expect(e.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(e.actions?.length ?? 0).toBeGreaterThan(0);
      expect(html(e.render() as ReactElement).length).toBeGreaterThan(0);
    }
  });

  it('their actions run without throwing', () => {
    for (const e of burrowEditorGalleryEntries) for (const a of e.actions ?? []) expect(() => a.run()).not.toThrow();
  });
});
