import type { ReactElement } from 'react';
import { css } from '@/art/tokens';
import { elementCss, type HazardElement, type PlacedKind } from '@/art/v2/contracts';
import { INK, SvgFrame } from './svg';

// Small decorative glyphs for the v2 UI kit (always aria-hidden: the text next to them names them).
// Piece glyphs echo packs A and B (grate, axe, vent, guard mice) in the 32 x 32 icon language.

function Spike(): ReactElement {
  const metal = css('trapMetal');
  return (
    <>
      <path d="M4.6 24.4 9.4 9.6l4.8 14.8M11.2 24.4 16 5l4.8 19.4M17.8 24.4l4.8-14.8 4.8 14.8" fill={metal} />
      <path d="M15.6 10.4 14.4 18" stroke={css('eyeWhite')} strokeWidth="1.6" opacity="0.8" />
      <rect x="3.4" y="23.4" width="25.2" height="5" rx="1.6" fill={css('laneWall')} />
    </>
  );
}

function Grate(): ReactElement {
  return (
    <>
      <circle cx="10.4" cy="14.6" r="4" fill={elementCss('ember', 'deep')} />
      <circle cx="21.6" cy="14.6" r="4" fill={elementCss('ember', 'deep')} />
      <circle cx="16" cy="12.6" r="4.6" fill={elementCss('ember')} />
      <path d="M16 3.6c1.4 2 2.2 3.4 1 5.2-.6.9-2.4.9-3 0-.8-1.4.4-3 2-5.2Z" fill={elementCss('ember', 'light')} strokeWidth="1.8" />
      <rect x="4" y="16" width="24" height="11.4" rx="2.4" fill={elementCss('iron', 'deep')} />
      <path d="M10 16.4v10.6M16 16.4v10.6M22 16.4v10.6" strokeWidth="2" />
      <path d="M6.4 18.6h19.2" stroke={elementCss('iron', 'light')} strokeWidth="1.4" opacity="0.7" />
    </>
  );
}

function Axe(): ReactElement {
  return (
    <>
      <path d="M8.4 28.4 20.6 5.6" strokeWidth="5.4" />
      <path d="M8.4 28.4 20.6 5.6" stroke={css('root')} strokeWidth="2.4" />
      <path d="M16.6 7.6c4.6-4 11-2.6 12.2 3.6.4 2.2.2 3.6-.6 5-2.8-2.4-6.2-3-9.6-2.2l-2-6.4Z" fill={elementCss('iron')} />
      <path d="M21 6.6c3.4-.4 5.8 1.6 6.2 4.8" stroke={elementCss('iron', 'light')} strokeWidth="1.6" />
    </>
  );
}

function Vent(): ReactElement {
  return (
    <>
      <circle cx="11" cy="9.6" r="3.6" fill={elementCss('frost', 'light')} strokeWidth="2" />
      <circle cx="17.6" cy="7.6" r="4.4" fill={elementCss('frost', 'light')} strokeWidth="2" />
      <circle cx="22.6" cy="10.8" r="3.2" fill={elementCss('frost', 'light')} strokeWidth="2" />
      <rect x="4.6" y="13.6" width="22.8" height="14" rx="3.6" fill={elementCss('frost', 'deep')} />
      <path d="M8.6 18h14.8M8.6 23h14.8" strokeWidth="2" />
      <path d="M7.4 15.8h6" stroke={elementCss('frost', 'light')} strokeWidth="1.4" opacity="0.8" />
    </>
  );
}

/** A guard mouse head under an element-coloured cap (pack B's guards). */
function Guard({ el }: { el: HazardElement }): ReactElement {
  return (
    <>
      <circle cx="8.6" cy="11.4" r="5.2" fill={css('mouseFurShade')} />
      <circle cx="23.4" cy="11.4" r="5.2" fill={css('mouseFurShade')} />
      <circle cx="8.6" cy="11.8" r="2.6" fill={css('mouseEar')} stroke="none" />
      <circle cx="23.4" cy="11.8" r="2.6" fill={css('mouseEar')} stroke="none" />
      <ellipse cx="16" cy="19.4" rx="9.8" ry="8.6" fill={css('mouseFur')} />
      <path d="M6.4 17.2c.4-6.4 4.4-9.4 9.6-9.4s9.2 3 9.6 9.4H6.4Z" fill={elementCss(el)} />
      <path d="M9.4 13.4c1.2-2 3.2-3.2 5.4-3.4" stroke={elementCss(el, 'light')} strokeWidth="1.6" />
      <circle cx="12.4" cy="20.4" r="1.5" fill={css('pupil')} stroke="none" />
      <circle cx="19.6" cy="20.4" r="1.5" fill={css('pupil')} stroke="none" />
      <circle cx="16" cy="24.4" r="1.6" fill={css('mouseNose')} strokeWidth="1.4" />
    </>
  );
}

const PIECE_ART: Readonly<Record<PlacedKind, () => ReactElement>> = {
  spike: Spike,
  grate: Grate,
  axe: Axe,
  vent: Vent,
  guardEmber: () => <Guard el="ember" />,
  guardIron: () => <Guard el="iron" />,
  guardFrost: () => <Guard el="frost" />,
};

export function PieceGlyph({ kind, size = 28, className }: { kind: PlacedKind; size?: number; className?: string }): ReactElement {
  const Art = PIECE_ART[kind];
  return (
    <SvgFrame size={size} className={className}>
      <Art />
    </SvgFrame>
  );
}

/** A small running paw: four toe beans, a pad and two speed lines (the scout). */
export function PawGlyph({ size = 24, className }: { size?: number; className?: string }): ReactElement {
  return (
    <SvgFrame size={size} className={className}>
      <path d="M2.6 18.4h4.2M3.8 23.6h4" strokeWidth="2.2" />
      <g transform="rotate(18 18 18)">
        <ellipse cx="18.4" cy="21.4" rx="5.8" ry="4.8" fill={css('mouseEar')} />
        <circle cx="11.6" cy="14.6" r="2.4" fill={css('mouseEar')} strokeWidth="2" />
        <circle cx="15.4" cy="10.8" r="2.4" fill={css('mouseEar')} strokeWidth="2" />
        <circle cx="21.2" cy="10.8" r="2.4" fill={css('mouseEar')} strokeWidth="2" />
        <circle cx="25" cy="14.6" r="2.4" fill={css('mouseEar')} strokeWidth="2" />
      </g>
    </SvgFrame>
  );
}

/** Twine tied in a little knot: the "not yet" mark (padlocks are kept for encryption). */
export function KnotGlyph({ size = 20, className }: { size?: number; className?: string }): ReactElement {
  const twine = css('laneFloor');
  const d = 'M2.6 4.6c4 .6 6.6 2.4 8.2 5.2M16 10.4c-1.4 3.6-5.6 4.4-7.4 1.6-1.6-2.6 1.2-5.6 4.2-4.6 2.4.8 3.8 3.6 2.2 7M11.2 15.2c-1 2.6-2.8 4.6-5.4 6M15 14.6c1.4 2.6 3.4 4.4 6.4 5.2';
  return (
    <SvgFrame size={size} className={className}>
      <path d={d} strokeWidth="4.6" />
      <path d={d} stroke={twine} strokeWidth="2" />
    </SvgFrame>
  );
}

/** A brass tack head (pins cards, fills budget holes). Lantern brass, never vault gold. */
export function TackGlyph({ size = 16, className }: { size?: number; className?: string }): ReactElement {
  return (
    <SvgFrame size={size} className={className}>
      <circle cx="16" cy="16" r="11" fill={css('lantern')} />
      <circle cx="16" cy="16" r="6" fill="none" stroke={INK} strokeWidth="1.6" opacity="0.35" />
      <ellipse cx="12.4" cy="12" rx="3.4" ry="2" transform="rotate(-35 12.4 12)" fill={css('eyeWhite')} stroke="none" opacity="0.85" />
    </SvgFrame>
  );
}
