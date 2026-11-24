import type { ReactElement } from 'react';
import { elementCss, type Element, type ElementIconProps } from '@/art/v2/contracts';
import { INK, snowflakePath, SvgFrame } from './svg';

// Element icons (PIVOT §4 pack E): ember flame, frost snowflake, iron anvil, plain pebble.
// Shape carries the element, not colour alone, so each reads in greyscale and at 16 px.

const FLAKE = snowflakePath();

function Ember(): ReactElement {
  return (
    <>
      <path
        d="M16 3.4c1.4 4.6 6.6 7.2 8.6 12.4 2.2 6.2-2.4 12.7-8.6 12.7S5.2 22 7.4 15.9c1-2.9 3.4-4.4 4-7.2 1.1 2.2.9 4.3 2 5.6.6-3.6 1.4-7 2.6-10.9Z"
        fill={elementCss('ember')}
      />
      <path
        d="M16 15.2c1.4 2.6 4.6 4 4.6 7.6 0 2.8-2.1 4.6-4.6 4.6s-4.6-1.8-4.6-4.6c0-2.2 1.6-3.1 2.4-4.9.7 1 .9 1.9 1.6 2.5.2-1.8.3-3.2.6-5.2Z"
        fill={elementCss('ember', 'light')}
        strokeWidth="1.8"
      />
    </>
  );
}

function Frost(): ReactElement {
  return (
    <>
      <path d={FLAKE} stroke={INK} strokeWidth="6" />
      <path d={FLAKE} stroke={elementCss('frost')} strokeWidth="2.4" />
      <circle cx="16" cy="16" r="3.6" fill={elementCss('frost', 'light')} strokeWidth="2.2" />
    </>
  );
}

function Iron(): ReactElement {
  return (
    <>
      <path
        d="M3.4 10.6C5.8 9.3 8 9 10 9h17.2v5.2h-5c-1.6 1.2-1.9 3.2-.9 5.6h4.4v6.8H6.8v-6.8h4.6c.8-2.4.2-4.4-1.6-5.4-2.6-.8-4.8-1.8-6.4-3.8Z"
        fill={elementCss('iron')}
      />
      <path d="M11 11.6h13.8" stroke={elementCss('iron', 'light')} strokeWidth="1.8" />
      <path d="M9.4 23.6h14.2" stroke={elementCss('iron', 'deep')} strokeWidth="1.8" />
    </>
  );
}

function Plain(): ReactElement {
  return (
    <>
      <path
        d="M6.6 23.2c-2.6-3.4-1.4-8.8 2.6-11.6 3.4-2.4 7-3.6 11.2-2.6 4.6 1.1 7.6 4.6 7.2 8.8-.4 4.4-4.1 7.8-9.6 8.4-4.8.5-8.9-.1-11.4-3Z"
        fill={elementCss('plain')}
      />
      <ellipse cx="13" cy="14.6" rx="3.6" ry="1.8" transform="rotate(-18 13 14.6)" fill={elementCss('plain', 'light')} stroke="none" />
      <circle cx="20.6" cy="20.4" r="1.2" fill={elementCss('plain', 'deep')} stroke="none" />
      <circle cx="16.4" cy="22.6" r="0.9" fill={elementCss('plain', 'deep')} stroke="none" />
    </>
  );
}

const ART: Readonly<Record<Element, () => ReactElement>> = { ember: Ember, frost: Frost, iron: Iron, plain: Plain };

export function ElementIcon({ element, size = 24, title }: ElementIconProps): ReactElement {
  const Art = ART[element];
  return (
    <SvgFrame size={size} title={title}>
      <Art />
    </SvgFrame>
  );
}
