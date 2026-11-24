'use client';
import Link from 'next/link';
import type { CSSProperties, HTMLAttributes, MouseEvent, ReactElement, ReactNode, Ref } from 'react';
import type { FeedbackKind } from './feedback';
import { cx, withFx } from './pressFx';
import { InkDots } from './InkDots';
import styles from './tile.module.css';

export type TileVariant = 'paper' | 'ink' | 'play' | 'ops';
export type TileSize = 'sm' | 'md' | 'lg' | 'xl';

export interface HudTileProps extends Omit<HTMLAttributes<HTMLElement>, 'children' | 'onClick' | 'title'> {
  label: ReactNode;
  sub?: ReactNode;
  icon?: ReactNode;
  /** Big faded glyph behind the label (an inline SVG). */
  art?: ReactNode;
  variant?: TileVariant;
  size?: TileSize;
  /** Renders a `next/link` (prefetch off). */
  href?: string;
  onClick?: (e: MouseEvent<HTMLElement>) => void;
  /** A disabled tile renders as a disabled <button> (even with `href`). */
  disabled?: boolean;
  /** Sunk face + ink wash + ink dots + `aria-busy`; a string replaces the label while loading. Width is kept. */
  loading?: boolean | string;
  /** Corner notification badge (use `<Badge>`). */
  badge?: ReactNode;
  /** Big number on the left (Arknights "sanity"). */
  count?: ReactNode;
  /** Small caption under `count`. */
  countLabel?: ReactNode;
  /** Ordinal stamp in the corner ("01"); decorative. */
  index?: string;
  className?: string;
  style?: CSSProperties;
  testId?: string;
  /** Press sound kind (default `confirm` for play, else `tap`); `false` = silent. */
  sound?: FeedbackKind | false;
  type?: 'button' | 'submit';
  /** Native tooltip. */
  title?: string;
  ref?: Ref<HTMLAnchorElement> | Ref<HTMLButtonElement>;
}

/**
 * The feature tile: a crate (all four corners chamfered, planks or burlap per variant, nail heads)
 * with a big display-font label over a faded giant glyph and a thin accent rule. Hover lifts and tilts it toward the pointer, sweeps a sheen,
 * lights a lantern edge and pulls in corner brackets; press squashes it and ripples from the
 * pointer. Every state is driven by CSS (tile.module.css) plus `withFx` for pointer + sound.
 */
export function HudTile({
  label,
  sub,
  icon,
  art,
  variant = 'paper',
  size = 'md',
  href,
  onClick,
  disabled = false,
  loading = false,
  badge,
  count,
  countLabel,
  index,
  className,
  style,
  testId,
  sound,
  type = 'button',
  title,
  ref,
  onPointerEnter,
  onPointerMove,
  onPointerLeave,
  onPointerDown,
  onKeyDown,
  ...rest
}: HudTileProps): ReactElement {
  const busy = !!loading;
  const fx = withFx<HTMLElement>(
    { onPointerEnter, onPointerMove, onPointerLeave, onPointerDown, onKeyDown, onClick },
    { inert: busy || disabled, sound: sound ?? (variant === 'play' ? 'confirm' : 'tap'), tilt: true },
  );
  const loadingText = typeof loading === 'string' ? loading : null;

  const body = (
    <>
      <span className={styles.shadow} aria-hidden />
      <span className={styles.glow} aria-hidden />
      <span className={styles.edge} aria-hidden />
      <span className={styles.fill} data-ripple-host="">
        <span className={styles.hardware} aria-hidden />
        {art ? (
          <span className={styles.art} aria-hidden>
            {art}
          </span>
        ) : null}
        <span className={styles.spot} aria-hidden />
        <span className={styles.sheen} aria-hidden />
        {busy ? <span className={styles.wash} aria-hidden /> : null}
        <span className={styles.content}>
          {count != null ? (
            <span className={styles.countBox}>
              <span className={styles.count}>{count}</span>
              {countLabel ? <span className={styles.countLabel}>{countLabel}</span> : null}
            </span>
          ) : null}
          {icon ? (
            <span className={styles.icon} aria-hidden>
              {icon}
            </span>
          ) : null}
          <span className={styles.text}>
            <span className={styles.label}>{label}</span>
            {sub ? <span className={styles.sub}>{sub}</span> : null}
          </span>
        </span>
        <span className={styles.rule} aria-hidden />
        {index ? (
          <span className={styles.index} aria-hidden>
            {index}
          </span>
        ) : null}
      </span>
      <span className={styles.brackets} aria-hidden />
      {busy ? (
        <span className={styles.busyCap} aria-hidden>
          <InkDots size={size === 'sm' ? 18 : 24} />
          {loadingText ? <span>{loadingText}</span> : null}
        </span>
      ) : null}
      {badge ? <span className={styles.badge}>{badge}</span> : null}
    </>
  );

  const shared = {
    ...rest,
    ...fx,
    className: cx(styles.tile, className),
    style,
    title,
    'data-variant': variant,
    'data-size': size,
    'data-loading': busy ? '' : undefined,
    'data-testid': testId,
    'aria-busy': busy || undefined,
  };

  if (href && !disabled) {
    return (
      <Link
        {...shared}
        ref={ref as Ref<HTMLAnchorElement>}
        href={href}
        prefetch={false}
        aria-disabled={busy || undefined}
      >
        {body}
      </Link>
    );
  }
  return (
    <button {...shared} ref={ref as Ref<HTMLButtonElement>} type={type} disabled={disabled} aria-disabled={busy || undefined}>
      {body}
    </button>
  );
}
