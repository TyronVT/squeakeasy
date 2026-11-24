'use client';
import Link from 'next/link';
import type { ButtonHTMLAttributes, CSSProperties, ReactElement, ReactNode, Ref } from 'react';
import type { FeedbackKind } from './feedback';
import { cx, withFx } from './pressFx';
import { InkDots } from './InkDots';
import styles from './button.module.css';

export type ButtonVariant = 'paper' | 'ink' | 'play' | 'ops' | 'danger' | 'ghost';

export interface HudButtonProps extends Omit<ButtonHTMLAttributes<HTMLElement>, 'children'> {
  children?: ReactNode;
  variant?: ButtonVariant;
  size?: 'sm' | 'md' | 'lg';
  /** Leading icon (decorative). */
  icon?: ReactNode;
  /** Trailing icon (decorative). */
  iconEnd?: ReactNode;
  /** Renders a `next/link` (prefetch off). Ignored while disabled. */
  href?: string;
  /** Sunk face + ink wash + ink dots + `aria-busy`; a string replaces the label while loading (width is kept). */
  loading?: boolean | string;
  /** Stretch to the container width. */
  block?: boolean;
  /** Press sound kind (default: `confirm` for play, `deny` for danger, else `tap`); `false` = silent. */
  sound?: FeedbackKind | false;
  testId?: string;
  style?: CSSProperties;
  ref?: Ref<HTMLButtonElement> | Ref<HTMLAnchorElement>;
}

/**
 * Compact HUD action button with the full feedback set (hover lift + sheen + lantern edge, press
 * squash + ripple + sound, focus ring, flattened "not yet" disabled, ink-dot loading). Use it instead of `.btn`.
 */
export function HudButton({
  children,
  variant = 'ink',
  size = 'md',
  icon,
  iconEnd,
  href,
  loading = false,
  block = false,
  sound,
  testId,
  className,
  disabled = false,
  type = 'button',
  ref,
  onPointerEnter,
  onPointerMove,
  onPointerLeave,
  onPointerDown,
  onKeyDown,
  onClick,
  ...rest
}: HudButtonProps): ReactElement {
  const busy = !!loading;
  const fx = withFx<HTMLElement>(
    { onPointerEnter, onPointerMove, onPointerLeave, onPointerDown, onKeyDown, onClick },
    {
      inert: busy || disabled,
      sound: sound ?? (variant === 'play' ? 'confirm' : variant === 'danger' ? 'deny' : 'tap'),
      tilt: false,
    },
  );
  const loadingText = typeof loading === 'string' ? loading : null;
  const body = (
    <>
      <span className={styles.shadow} aria-hidden />
      <span className={styles.glow} aria-hidden />
      <span className={styles.edge} aria-hidden />
      <span className={styles.fill} data-ripple-host="">
        <span className={styles.sheen} aria-hidden />
        {busy ? <span className={styles.wash} aria-hidden /> : null}
        <span className={styles.content}>
          {icon ? (
            <span className={styles.icon} aria-hidden>
              {icon}
            </span>
          ) : null}
          {children != null ? <span className={styles.label}>{children}</span> : null}
          {iconEnd ? (
            <span className={styles.icon} aria-hidden>
              {iconEnd}
            </span>
          ) : null}
        </span>
        {busy ? (
          <span className={styles.busyCap} aria-hidden>
            <InkDots size={size === 'lg' ? 24 : 18} />
            {loadingText ? <span>{loadingText}</span> : null}
          </span>
        ) : null}
      </span>
    </>
  );
  const shared = {
    ...rest,
    ...fx,
    className: cx(styles.btn, className),
    'data-variant': variant,
    'data-size': size,
    'data-block': block ? '' : undefined,
    'data-loading': busy ? '' : undefined,
    'data-testid': testId,
    'aria-busy': busy || undefined,
  };
  if (href && !disabled) {
    return (
      <Link {...shared} ref={ref as Ref<HTMLAnchorElement>} href={href} prefetch={false} aria-disabled={busy || undefined}>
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
