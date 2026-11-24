// P7 freeze polish: the shared kit's loading and disabled states, and a guard that no stylesheet
// brings back hatch fills (CLAUDE.md: "No parallelogram or skewed plates, no hatch fills").
import * as React from 'react';
import { createElement, type ReactElement } from 'react';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { HudButton } from './HudButton';
import { HudTile } from './HudTile';
import { InkDots } from './InkDots';

// Vitest compiles TSX with the classic runtime (React.createElement); Next uses the automatic one.
(globalThis as { React?: typeof React }).React = React;
const html = (el: ReactElement): string => renderToStaticMarkup(el);

const WEB = fileURLToPath(new URL('../../..', import.meta.url));

function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) files(p, out);
    else if (/\.(css|tsx?)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}

/**
 * Angles of every repeating linear gradient in `text` that is not (near) horizontal or vertical.
 * Rules, planks, strata and ticks run along an axis (176°, 178° soil layers are fine); a hatch
 * runs on the diagonal. A gradient with no angle, or a `to <side>`, runs along an axis.
 */
function diagonalRepeats(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(/repeating-linear-gradient\(\s*(-?\d+(?:\.\d+)?)deg/g)) {
    const a = ((Number(m[1]) % 90) + 90) % 90;
    if (Math.min(a, 90 - a) > 5) out.push(Number(m[1]));
  }
  return out;
}

describe('no hatch fills', () => {
  it('spots a diagonal stripe and lets axis rules through', () => {
    expect(diagonalRepeats('background: repeating-linear-gradient(-45deg, red 0 6px, transparent 6px 12px);')).toEqual([-45]);
    expect(diagonalRepeats('repeating-linear-gradient(135deg, a, b)')).toEqual([135]);
    expect(diagonalRepeats('repeating-linear-gradient(180deg, a, b), repeating-linear-gradient(90deg, a, b)')).toEqual([]);
    expect(diagonalRepeats('repeating-linear-gradient(178deg, a, b) repeating-linear-gradient(176deg, a, b)')).toEqual([]);
  });

  it('no stylesheet or inline style in the web app draws a diagonal repeating stripe', () => {
    const found: string[] = [];
    for (const f of [...files(join(WEB, 'src')), ...files(join(WEB, 'app'))]) {
      const bad = diagonalRepeats(readFileSync(f, 'utf8'));
      if (bad.length) found.push(`${f.slice(WEB.length)}: ${bad.join(', ')}deg`);
    }
    expect(found).toEqual([]);
  });

  it('the old hatch tokens are gone', () => {
    const globals = readFileSync(join(WEB, 'app/globals.css'), 'utf8');
    expect(globals).not.toMatch(/--tex-hazard|--surface-hatch|--surface-stripes/);
  });
});

describe('kit loading and disabled states', () => {
  it('a loading button keeps focus (aria-disabled, not disabled), says it is busy and shows ink dots', () => {
    const m = html(createElement(HudButton, { loading: 'Paying…' }, 'Upgrade'));
    expect(m).toContain('aria-busy="true"');
    expect(m).toContain('aria-disabled="true"');
    expect(m).not.toMatch(/<button[^>]* disabled=""/);
    expect(m).toContain('Paying…');
    expect(m).toContain('Upgrade');
  });

  it('a disabled button is a real disabled button and not busy', () => {
    const m = html(createElement(HudButton, { disabled: true }, 'Upgrade'));
    expect(m).toMatch(/<button[^>]* disabled=""/);
    expect(m).not.toContain('aria-busy');
  });

  it('a loading tile is busy and keeps its label for screen readers', () => {
    const m = html(createElement(HudTile, { label: 'Raid', loading: 'Sniffing' }));
    expect(m).toContain('aria-busy="true"');
    expect(m).toContain('Raid');
  });

  it('ink dots are three decorative dots', () => {
    const m = html(createElement(InkDots, { size: 24 }));
    expect(m).toContain('aria-hidden="true"');
    expect(m.match(/<span><\/span>/g)).toHaveLength(3);
    expect(m).toContain('--dot:7px');
  });
});
