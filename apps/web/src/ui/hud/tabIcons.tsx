import type { ReactElement, ReactNode } from 'react';
import { css } from '@/art/tokens';

// Phone tab bar + "More" glyphs. Same flat-fill + single ink outline language as `src/ui/icons.tsx`
// (32 x 32 viewBox). Colour rules (SPEC §7.2): no gold, no cipher teal, no trap red here.

const INK = css('outline');

function Svg({ size = 26, children }: { size?: number; children: ReactNode }): ReactElement {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      stroke={INK}
      strokeWidth={2.5}
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden
      focusable={false}
    >
      {children}
    </svg>
  );
}

/** My burrow: a grassy mound with a round door. */
export function BurrowTabIcon({ size }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M2.5 27.5C4 17.5 9.5 11 16 11s12 6.5 13.5 16.5Z" fill={css('soil1')} />
      <path d="M5.2 19.5C7.6 14.3 11.4 11 16 11s8.4 3.3 10.8 8.5" stroke={css('grassDark')} strokeWidth="3.2" />
      <path d="M2.5 27.5C4 17.5 9.5 11 16 11s12 6.5 13.5 16.5Z" />
      <path d="M11.5 27.5v-4.2a4.5 4.5 0 0 1 9 0v4.2Z" fill={css('soil3')} />
    </Svg>
  );
}

/** Raid: a mouse head in a bandit mask. */
export function RaidTabIcon({ size }: { size?: number }) {
  return (
    <Svg size={size}>
      <circle cx="8.5" cy="9.5" r="5" fill={css('mouseFur')} />
      <circle cx="23.5" cy="9.5" r="5" fill={css('mouseFur')} />
      <circle cx="8.5" cy="9.5" r="2.2" fill={css('mouseEar')} stroke="none" />
      <circle cx="23.5" cy="9.5" r="2.2" fill={css('mouseEar')} stroke="none" />
      <circle cx="16" cy="18" r="10" fill={css('mouseFur')} />
      <path d="M6.6 15.2c3-1.4 15.8-1.4 18.8 0l-.6 4.2c-3 .9-14.6.9-17.6 0Z" fill={INK} />
      <circle cx="12" cy="17.3" r="1.5" fill="#fff" stroke="none" />
      <circle cx="20" cy="17.3" r="1.5" fill="#fff" stroke="none" />
      <circle cx="16" cy="23" r="1.4" fill={css('mouseNose')} stroke="none" />
    </Svg>
  );
}

/** Upgrades: a little hammer. */
export function UpgradeTabIcon({ size }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="m8 27 11-11" strokeWidth="5" />
      <path d="m8 27 11-11" strokeWidth="2" stroke={css('root')} />
      <path d="m14.5 9.5 6-6 9 9-6 6Z" fill={css('trapMetal')} />
      <path d="m17.5 6.5 9 9" strokeWidth="1.6" />
    </Svg>
  );
}

/** Chain log: a page of entries. */
export function LogTabIcon({ size }: { size?: number }) {
  return (
    <Svg size={size}>
      <rect x="6" y="3.5" width="20" height="25" rx="3.5" fill={css('uiPaper')} />
      <path d="M10.5 10h11M10.5 15.5h11M10.5 21h7" strokeWidth="2.2" />
    </Svg>
  );
}

/** "More": three dots in currentColor (paper on the ink HUD button). */
export function MoreIcon({ size = 22 }: { size?: number }) {
  return (
    <Svg size={size}>
      <circle cx="7" cy="16" r="3" fill="currentColor" stroke="none" />
      <circle cx="16" cy="16" r="3" fill="currentColor" stroke="none" />
      <circle cx="25" cy="16" r="3" fill="currentColor" stroke="none" />
    </Svg>
  );
}

/** Close: a soft cross. */
export function CloseIcon({ size = 20 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="m9 9 14 14M23 9 9 23" strokeWidth="3" />
    </Svg>
  );
}
