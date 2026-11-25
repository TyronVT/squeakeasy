// Settings picture buttons: one mouse face per choice, with a small prop that says what the choice
// does (sun, moon, speed lines, sparkles, a flat battery…). Inline SVG from the art tokens, same
// flat fill + single dark outline as the rest of the DOM icons. No text glyphs.
import type { ReactElement, ReactNode } from 'react';
import { css } from '@/art/tokens';

export type MouseKind =
  | 'themeAuto'
  | 'themeLight'
  | 'themeDark'
  | 'speedFast'
  | 'speedSlow'
  | 'motionFull'
  | 'motionCalm'
  | 'gfxAuto'
  | 'gfxFull'
  | 'gfxLow';

export const MOUSE_KINDS: readonly MouseKind[] = [
  'themeAuto',
  'themeLight',
  'themeDark',
  'speedFast',
  'speedSlow',
  'motionFull',
  'motionCalm',
  'gfxAuto',
  'gfxFull',
  'gfxLow',
];

const INK = css('outline');
const FUR = css('mouseFur');
const NIGHT_FUR = '#8d86a8';
const GOLD = css('vaultGold');
const PAPER = css('uiPaper');

interface FaceProps {
  fur?: string;
  /** Eyes: open dots, shut arcs (asleep) or wide (startled by speed). */
  eyes?: 'open' | 'shut' | 'wide';
  /** Painted over the right half of the face (the "auto" theme: half day, half night). */
  halfNight?: boolean;
}

/** The mouse face, centred on (28, 22) in a 56 x 40 box. */
function Face({ fur = FUR, eyes = 'open', halfNight = false }: FaceProps): ReactElement {
  return (
    <g>
      <circle cx="17" cy="11" r="7" fill={fur} />
      <circle cx="39" cy="11" r="7" fill={halfNight ? NIGHT_FUR : fur} />
      <circle cx="17" cy="11" r="3.2" fill={css('mouseEar')} stroke="none" />
      <circle cx="39" cy="11" r="3.2" fill={css('mouseEar')} stroke="none" />
      <ellipse cx="28" cy="23" rx="15" ry="12" fill={fur} />
      {halfNight ? <path d="M28 11a15 12 0 0 1 0 24Z" fill={NIGHT_FUR} /> : null}
      {eyes === 'shut' ? (
        <path d="M20 23.5q2.5 2 5 0M31 23.5q2.5 2 5 0" strokeWidth="2" />
      ) : (
        <>
          <circle cx="22.5" cy="22.5" r={eyes === 'wide' ? 2.5 : 1.9} fill={INK} stroke="none" />
          <circle cx="33.5" cy="22.5" r={eyes === 'wide' ? 2.5 : 1.9} fill={INK} stroke="none" />
        </>
      )}
      <ellipse cx="28" cy="28.4" rx="2.3" ry="1.8" fill={css('mouseNose')} strokeWidth="1.3" />
      <path d="M15.5 28 9 26.5M15.5 30.5 9 32M40.5 28 47 26.5M40.5 30.5 47 32" strokeWidth="1.4" />
    </g>
  );
}

function Sun({ x, y }: { x: number; y: number }): ReactElement {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M0-8.5v-2M0 8.5v2M-8.5 0h-2M8.5 0h2M-6-6l-1.4-1.4M6 6l1.4 1.4M-6 6l-1.4 1.4M6-6l1.4-1.4" strokeWidth="2" />
      <circle r="5" fill={GOLD} strokeWidth="2" />
    </g>
  );
}

function Moon({ x, y }: { x: number; y: number }): ReactElement {
  return <path transform={`translate(${x} ${y})`} d="M2-7a7 7 0 1 0 5 10.5A6 6 0 0 1 2-7Z" fill={css('vaultLight')} strokeWidth="2" />;
}

/** A four-point sparkle. */
function Spark({ x, y, s = 1 }: { x: number; y: number; s?: number }): ReactElement {
  return (
    <path
      transform={`translate(${x} ${y}) scale(${s})`}
      d="M0-6 1.5-1.5 6 0 1.5 1.5 0 6-1.5 1.5-6 0-1.5-1.5Z"
      fill={GOLD}
      strokeWidth={1.6 / s}
    />
  );
}

// Built per render: nothing here runs when the module is only imported.
const EXTRAS: Record<MouseKind, () => { face: FaceProps; shift?: number; prop: ReactNode }> = {
  themeAuto: () => ({
    face: { halfNight: true },
    prop: (
      <>
        <Sun x={7} y={8} />
        <Moon x={49} y={9} />
      </>
    ),
  }),
  themeLight: () => ({ face: {}, prop: <Sun x={46} y={9} /> }),
  themeDark: () => ({
    face: { fur: NIGHT_FUR, eyes: 'shut' },
    prop: (
      <>
        <Moon x={47} y={9} />
        <Spark x={8} y={8} s={0.5} />
      </>
    ),
  }),
  speedFast: () => ({ face: { eyes: 'wide' }, shift: 5, prop: <path d="M2 16h9M0 23h8M3 30h8" strokeWidth="2.4" /> }),
  speedSlow: () => ({
    face: {},
    prop: (
      <g transform="translate(46 30)">
        <circle r="7.5" fill={PAPER} strokeWidth="2" />
        <path d="M0-4v4l3 2" strokeWidth="2" />
      </g>
    ),
  }),
  motionFull: () => ({ face: { eyes: 'wide' }, shift: 5, prop: <path d="M2 16h9M0 23h8M3 30h8" strokeWidth="2.4" /> }),
  motionCalm: () => ({
    face: { eyes: 'shut' },
    // A steady floor line: the mouse sits still.
    prop: <path d="M6 37.5h44" strokeWidth="2.4" />,
  }),
  gfxAuto: () => ({
    face: {},
    // A little cog: the game picks for you.
    prop: (
      <g transform="translate(46 30)">
        <path d="M0-8.5v3M0 5.5v3M-8.5 0h3M5.5 0h3M-6-6l2.1 2.1M3.9 3.9 6 6M-6 6l2.1-2.1M3.9-3.9 6-6" strokeWidth="3.4" />
        <circle r="5.2" fill={css('pebble')} strokeWidth="2" />
        <circle r="1.7" fill={INK} stroke="none" />
      </g>
    ),
  }),
  gfxFull: () => ({
    face: {},
    prop: (
      <>
        <Spark x={47} y={9} />
        <Spark x={8} y={12} s={0.6} />
        <Spark x={48} y={31} s={0.5} />
      </>
    ),
  }),
  gfxLow: () => ({
    face: { eyes: 'shut' },
    // A nearly flat battery.
    prop: (
      <g transform="translate(37 25)">
        <rect x="0" y="0" width="15" height="10" rx="2" fill={PAPER} strokeWidth="2" />
        <path d="M17.2 3.2v3.6" strokeWidth="2.4" />
        <rect x="2.6" y="2.6" width="3.4" height="4.8" fill={css('bad')} stroke="none" />
      </g>
    ),
  }),
};

export function SettingMouse({ kind, size = 34 }: { kind: MouseKind; size?: number }): ReactElement {
  const { face, shift = 0, prop } = EXTRAS[kind]();
  return (
    <svg
      width={(size * 56) / 40}
      height={size}
      viewBox="0 0 56 40"
      fill="none"
      stroke={INK}
      strokeWidth="2.4"
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden
      focusable={false}
    >
      <g transform={shift ? `translate(${shift} 0)` : undefined}>
        <Face {...face} />
      </g>
      {prop}
    </svg>
  );
}
