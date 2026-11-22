import type { ReactElement, ReactNode } from 'react';
import { css } from '@/art/tokens';

export interface IconProps {
  size?: number;
  title?: string;
}

// DOM UI icons (SPEC §7.4): inline SVG from the art tokens, same flat-fill + single dark
// outline language as the Pixi art. 32 x 32 viewBox; no text glyphs (fonts vary).

const INK = css('outline');
const STROKE = 2.5;

function Svg({ size = 24, title, children }: IconProps & { children: ReactNode }): ReactElement {
  const a11y = title ? { role: 'img', 'aria-label': title } : { 'aria-hidden': true as const, focusable: false };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      stroke={INK}
      strokeWidth={STROKE}
      strokeLinejoin="round"
      strokeLinecap="round"
      {...a11y}
    >
      {title ? <title>{title}</title> : null}
      {children}
    </svg>
  );
}

export function HeartIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        d="M16 27.5C9 22.6 3.5 18 3.5 11.6 3.5 7.6 6.6 4.8 10.2 4.8c2.6 0 4.6 1.4 5.8 3.6 1.2-2.2 3.2-3.6 5.8-3.6 3.6 0 6.7 2.8 6.7 6.8 0 6.4-5.5 11-12.5 15.9Z"
        fill={css('mouseNose')}
      />
      <ellipse cx="10" cy="10.5" rx="2.4" ry="1.6" transform="rotate(-35 10 10.5)" fill={css('eyeWhite')} stroke="none" opacity="0.8" />
    </Svg>
  );
}

export function CoinIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="16" cy="16" r="12.5" fill={css('vaultGold')} />
      <circle cx="16" cy="16" r="8.3" fill="none" stroke={css('vaultDeep')} strokeWidth="2" />
      {/* Mouse-ear mint mark. */}
      <circle cx="13.2" cy="13.6" r="2" fill={css('vaultDeep')} stroke="none" />
      <circle cx="18.8" cy="13.6" r="2" fill={css('vaultDeep')} stroke="none" />
      <ellipse cx="16" cy="17.6" rx="3.6" ry="3.2" fill={css('vaultDeep')} stroke="none" />
      <path d="M8.6 10.6a9 9 0 0 1 4.2-4" stroke={css('vaultLight')} strokeWidth="2" />
    </Svg>
  );
}

export function PadlockIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M10 14.5V10.5a6 6 0 0 1 12 0v4" fill="none" strokeWidth="5.5" />
      <path d="M10 14.5V10.5a6 6 0 0 1 12 0v4" fill="none" stroke={css('fog')} strokeWidth="2" />
      <rect x="5.5" y="13.5" width="21" height="15" rx="4" fill={css('cipher')} />
      <circle cx="16" cy="19.6" r="2.3" fill={INK} stroke="none" />
      <path d="M16 20.5v4" strokeWidth="2.4" />
      <path d="M8.8 17v4" stroke={css('fog')} strokeWidth="1.8" opacity="0.8" />
    </Svg>
  );
}

export function BoltIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M18.5 2.8 6.5 18h8l-2 11.2L25.5 13.6h-8.2l1.2-10.8Z" fill={css('lantern')} />
      <path d="M16.6 7.4 11 15" stroke={css('eyeWhite')} strokeWidth="1.6" opacity="0.85" />
    </Svg>
  );
}

export function ShieldIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M16 3.5 26.5 7.2v7.6c0 6.4-4.4 11.2-10.5 13.8C9.9 26 5.5 21.2 5.5 14.8V7.2L16 3.5Z" fill={css('good')} />
      <path d="M16 7v18.2c-4-2.2-6.8-5.6-6.8-10.2V9.6L16 7Z" fill={css('uiPaper')} stroke="none" opacity="0.45" />
      <path d="M11.4 15.6l3.2 3.2 6-6.4" strokeWidth="2.6" />
    </Svg>
  );
}

export function TrophyIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M9 7.5H5.2c0 5 1.8 7.6 5.6 8.2M23 7.5h3.8c0 5-1.8 7.6-5.6 8.2" fill="none" />
      <path d="M8.6 4.5h14.8v5.8c0 5-3.2 8.6-7.4 8.6s-7.4-3.6-7.4-8.6V4.5Z" fill={css('lantern')} />
      <path d="M14 18.6h4l.8 4.4h-5.6l.8-4.4Z" fill={css('lantern')} />
      <rect x="9.5" y="23" width="13" height="5.5" rx="1.6" fill={css('laneWall')} />
      <path d="M12 7.4v3.4" stroke={css('eyeWhite')} strokeWidth="1.8" opacity="0.85" />
    </Svg>
  );
}

/** Speech bubble with a tail at the lower left; the glyph goes in a 6..26 x 5..21 box. */
function Bubble({ children, ...p }: IconProps & { children: ReactNode }) {
  return (
    <Svg {...p}>
      <path
        d="M9.5 3.5h13c3.6 0 6 2.4 6 6v6c0 3.6-2.4 6-6 6h-7.2L8.2 28v-6.6C5.4 20.8 3.5 18.6 3.5 15.5v-6c0-3.6 2.4-6 6-6Z"
        fill={css('uiPaper')}
      />
      {children}
    </Svg>
  );
}

export function EmoteQuestionIcon(p: IconProps) {
  return (
    <Bubble {...p}>
      <path d="M12.6 9.6c.4-2 1.8-3 3.6-3 2.2 0 3.6 1.4 3.6 3.1 0 2.6-3.6 2.8-3.6 5.4" strokeWidth="2.8" />
      <circle cx="16.2" cy="18.3" r="1.6" fill={INK} stroke="none" />
    </Bubble>
  );
}

export function EmoteExclaimIcon(p: IconProps) {
  return (
    <Bubble {...p}>
      <path d="M16 7v7.6" strokeWidth="3.4" />
      <circle cx="16" cy="18.3" r="1.8" fill={INK} stroke="none" />
    </Bubble>
  );
}

export function EmoteHeartIcon(p: IconProps) {
  return (
    <Bubble {...p}>
      <path
        d="M16 18.6c-3.4-2.4-5.8-4.4-5.8-7.2 0-1.8 1.4-3 3-3 1.2 0 2.2.6 2.8 1.7.6-1.1 1.6-1.7 2.8-1.7 1.6 0 3 1.2 3 3 0 2.8-2.4 4.8-5.8 7.2Z"
        fill={css('mouseNose')}
        strokeWidth="1.8"
      />
    </Bubble>
  );
}

export function EmoteDotsIcon(p: IconProps) {
  return (
    <Bubble {...p}>
      <circle cx="10.6" cy="12.5" r="1.9" fill={INK} stroke="none" />
      <circle cx="16" cy="12.5" r="1.9" fill={INK} stroke="none" />
      <circle cx="21.4" cy="12.5" r="1.9" fill={INK} stroke="none" />
    </Bubble>
  );
}

// ---- HUD glyphs (docs/ui-revision.md): paper "stickers" with the ink outline, so they read on
// paper, ink and coloured buttons alike. Not in ICONS (the gallery lists the art icons only).

/** Back: a chunky arrow pointing left. */
export function ArrowBackIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M14.5 5.5 3.5 16l11 10.5v-6.2h8.2c3.3 0 5.8-2.5 5.8-5.8v-1c0-.6-.4-1-1-1H14.5Z" fill={css('uiPaper')} />
    </Svg>
  );
}

/** Plus, for "+" buttons on resource pills. */
export function PlusIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M12.5 4.5h7v8h8v7h-8v8h-7v-8h-8v-7h8Z" fill={css('uiPaper')} />
    </Svg>
  );
}

/** Close: a chunky cross. */
export function CrossIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="m9 4.5 7 7 7-7 4.5 4.5-7 7 7 7-4.5 4.5-7-7-7 7L4.5 23l7-7-7-7Z" fill={css('uiPaper')} />
    </Svg>
  );
}

/** Play: a rounded triangle. */
export function PlayIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M9 5.2c0-1.6 1.7-2.5 3-1.7l15.3 10.8c1.2.8 1.2 2.6 0 3.4L12 28.5c-1.3.9-3-.1-3-1.7Z" fill={css('uiPaper')} />
      <path d="M12.5 9.5v6" stroke={css('eyeWhite')} strokeWidth="2" opacity="0.9" />
    </Svg>
  );
}

/** Sleep: a crescent moon with a little star. */
export function MoonIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M19.5 4.5A11.5 11.5 0 1 0 27.5 22 9.5 9.5 0 0 1 19.5 4.5Z" fill={css('mouseFur')} />
      <path d="m25 5.5.9 2 2 .9-2 .9-.9 2-.9-2-2-.9 2-.9Z" fill={css('lantern')} strokeWidth="1.4" />
    </Svg>
  );
}

/** Time skip: a clock face with a forward chevron. */
export function FastForwardIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4 7.5v17l11-8.5Z" fill={css('uiPaper')} />
      <path d="M15.5 7.5v17l11-8.5Z" fill={css('uiPaper')} />
    </Svg>
  );
}

/** Info: a speech bubble "i", for help / how it works. */
export function InfoIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="16" cy="16" r="12.5" fill={css('uiPaper')} />
      <path d="M16 14.5v8" strokeWidth="3.4" />
      <circle cx="16" cy="9.6" r="2" fill={INK} stroke="none" />
    </Svg>
  );
}

/** DOM UI icons (SPEC §7.4), name → component. */
export const ICONS: Record<string, (p: IconProps) => ReactElement> = {
  heart: HeartIcon,
  coin: CoinIcon,
  padlock: PadlockIcon,
  bolt: BoltIcon,
  shield: ShieldIcon,
  trophy: TrophyIcon,
  'emote-question': EmoteQuestionIcon,
  'emote-exclaim': EmoteExclaimIcon,
  'emote-heart': EmoteHeartIcon,
  'emote-dots': EmoteDotsIcon,
};
