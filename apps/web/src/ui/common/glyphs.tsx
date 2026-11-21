import type { ReactElement, ReactNode } from 'react';
import { css } from '@/art/tokens';
import type { IconProps } from '@/ui/icons';

// Extra DOM glyphs for the HUD and pages, in the same flat-fill + single ink outline language
// as `src/ui/icons.tsx` (32 x 32 viewBox, no text glyphs). Colour rules (SPEC §7.2): gold only on
// the vault, cipher teal only on encryption visuals, trap red only on traps.

const INK = css('outline');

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
      strokeWidth={2.5}
      strokeLinejoin="round"
      strokeLinecap="round"
      {...a11y}
    >
      {title ? <title>{title}</title> : null}
      {children}
    </svg>
  );
}

/** Round vault door (gold: the vault is the one gold thing). */
export function VaultIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="3.5" y="5" width="25" height="22" rx="5" fill={css('vaultDeep')} />
      <circle cx="16" cy="16" r="8" fill={css('vaultGold')} />
      <path d="M16 11.5v9M11.5 16h9" strokeWidth="2.2" />
      <circle cx="16" cy="16" r="2" fill={INK} stroke="none" />
      <path d="M10 10.6a8 8 0 0 1 3.4-2.2" stroke={css('vaultLight')} strokeWidth="1.8" />
    </Svg>
  );
}

/** Burrow door with roll-down shutters. `down` = shutters closed (nobody can raid you). */
export function ShuttersIcon({ down = true, ...p }: IconProps & { down?: boolean }) {
  return (
    <Svg {...p}>
      <path d="M5 28.5V11a11 11 0 0 1 22 0v17.5Z" fill={css('soil3')} />
      {down ? (
        <>
          <path d="M8.2 28.5V12.2a7.8 7.8 0 0 1 15.6 0v16.3Z" fill={css('laneFloor')} />
          <path d="M8.6 15.5h14.8M8.4 19.6h15.2M8.3 23.8h15.4" strokeWidth="2" />
        </>
      ) : (
        <>
          <path d="M8.2 28.5V12.2a7.8 7.8 0 0 1 15.6 0v16.3Z" fill={css('bedrock')} />
          <path d="M8.6 12.6h14.8" strokeWidth="2" />
          <circle cx="13.2" cy="20" r="1.4" fill={css('lantern')} stroke="none" />
          <circle cx="18.8" cy="20" r="1.4" fill={css('lantern')} stroke="none" />
        </>
      )}
    </Svg>
  );
}

export function ClockIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="16" cy="16.5" r="11.5" fill={css('sky')} />
      <path d="M16 9.5v7l4.5 3" strokeWidth="2.6" />
      <path d="M9 4.8 5.6 7.6M23 4.8l3.4 2.8" strokeWidth="2.4" />
    </Svg>
  );
}

export function CheckIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M7 16.5l6 6L25.5 9.5" strokeWidth="4" />
    </Svg>
  );
}

export function GearIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        d="M13.6 3.5h4.8l.8 3.6 2.4 1.4 3.5-1.2 2.4 4.2-2.7 2.5v2.8l2.7 2.5-2.4 4.2-3.5-1.2-2.4 1.4-.8 3.6h-4.8l-.8-3.6-2.4-1.4-3.5 1.2-2.4-4.2 2.7-2.5v-2.8L4.5 11.5l2.4-4.2 3.5 1.2 2.4-1.4Z"
        fill={css('mouseFurShade')}
      />
      <circle cx="16" cy="16" r="4" fill={css('uiPaper')} />
    </Svg>
  );
}

/** A small spring trap (trap colours: it is a trap). */
export function TrapIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="4" y="21" width="24" height="6.5" rx="2" fill={css('trapMetal')} />
      <path d="M6.5 21 10 11l3.5 10 2.5-13 2.5 13L22 11l3.5 10" fill={css('trapRed')} />
    </Svg>
  );
}

/** Pickaxe for the builder. */
export function PickIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M9 27.5 21.5 8" strokeWidth="4" stroke={INK} />
      <path d="M9 27.5 21.5 8" strokeWidth="1.6" stroke={css('root')} />
      <path d="M8 9.5c5.5-5 13-6 18.5-3.5-3-.6-6.6.4-9 2.2" fill={css('trapMetal')} />
      <path d="M8 9.5c3 0 7 .4 9.5-1.3" />
    </Svg>
  );
}

/** Tiny padlock for the handle chip: drawn in currentColor so the chip sets it. */
export function LockGlyph({ size = 12 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 12 12" aria-hidden focusable={false}>
      <path d="M3.5 5.5V4a2.5 2.5 0 0 1 5 0v1.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <rect x="2" y="5.2" width="8" height="6" rx="1.6" fill="currentColor" />
    </svg>
  );
}
