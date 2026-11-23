import type { ReactElement, ReactNode } from 'react';
import { css } from '@/art/tokens';

// Shared inline-SVG frame for the v2 UI kit: the same 32 x 32 viewBox, flat fills and single ink
// outline (2.5 px round joins) as `ui/icons.tsx`. Decorative unless given a title.

export const INK = css('outline');
export const STROKE = 2.5;

export interface SvgFrameProps {
  size?: number;
  title?: string;
  className?: string;
  children: ReactNode;
}

export function SvgFrame({ size = 24, title, className, children }: SvgFrameProps): ReactElement {
  const a11y = title ? { role: 'img', 'aria-label': title } : { 'aria-hidden': true as const, focusable: false };
  return (
    <svg
      className={className}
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

const r2 = (n: number): number => Math.round(n * 100) / 100;

/**
 * Snowflake strokes centred on (16, 16): three spokes through the centre and a V-branch near each
 * spoke end. Returned as one path `d` so it can be stroked twice (ink under, ice on top).
 */
export function snowflakePath(radius = 12.2, branchAt = 7.4, branchLen = 4): string {
  const c = 16;
  const parts: string[] = [];
  for (let k = 0; k < 6; k++) {
    const a = ((90 + 60 * k) * Math.PI) / 180;
    const ex = c + radius * Math.cos(a);
    const ey = c - radius * Math.sin(a);
    if (k < 3) {
      // Full spoke through the centre (k and k + 3 share it).
      const ox = c - radius * Math.cos(a);
      const oy = c + radius * Math.sin(a);
      parts.push(`M${r2(ox)} ${r2(oy)}L${r2(ex)} ${r2(ey)}`);
    }
    const px = c + branchAt * Math.cos(a);
    const py = c - branchAt * Math.sin(a);
    for (const side of [-1, 1]) {
      const b = a + (side * 48 * Math.PI) / 180;
      parts.push(`M${r2(px)} ${r2(py)}L${r2(px + branchLen * Math.cos(b))} ${r2(py - branchLen * Math.sin(b))}`);
    }
  }
  return parts.join('');
}
