'use client';
import Link from 'next/link';
import type { ButtonHTMLAttributes, ReactElement, ReactNode, Ref } from 'react';
import type { FeedbackKind } from './feedback';
import { cx, withFx } from './pressFx';
import { Spinner } from './Spinner';
import styles from './iconButton.module.css';

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLElement>, 'children' | 'aria-label'> {
  /** Accessible name (becomes `aria-label`) and the hover tooltip. */
  label: string;
  icon: ReactNode;
  variant?: 'paper' | 'ink' | 'play' | 'ops' | 'danger';
  shape?: 'round' | 'hex' | 'square';
  size?: 'sm' | 'md' | 'lg';
  href?: string;
  /** Corner badge (use `<Badge>`). */
  badge?: ReactNode;
  /** Show the label as a tooltip under the button on hover/focus (default true). */
  tooltip?: boolean;
  /** Tooltip side. */
  tipSide?: 'bottom' | 'top' | 'right' | 'left';
  loading?: boolean;
  sound?: FeedbackKind | false;
  testId?: string;
  ref?: Ref<HTMLButtonElement> | Ref<HTMLAnchorElement>;
}

/** Round (or hex) icon-only button with the kit's feedback; `label` is its accessible name. */
export function IconButton({
  label,
  icon,
  variant = 'paper',
  shape = 'round',
  size = 'md',
  href,
  badge,
  tooltip = true,
  tipSide = 'bottom',
  loading = false,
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
}: IconButtonProps): ReactElement {
  const fx = withFx<HTMLElement>(
    { onPointerEnter, onPointerMove, onPointerLeave, onPointerDown, onKeyDown, onClick },
    { inert: loading || disabled, sound: sound ?? 'tap', tilt: false },
  );
  const body = (
    <>
      <span className={styles.shadow} aria-hidden />
      <span className={styles.glow} aria-hidden />
      <span className={styles.edge} aria-hidden />
      <span className={styles.fill} data-ripple-host="" aria-hidden>
        <span className={styles.sheen} />
        <span className={styles.icon}>{loading ? <Spinner size={size === 'lg' ? 26 : 20} /> : icon}</span>
      </span>
      {tooltip ? (
        // Text via CSS attr(): the label is already the accessible name, so the tip adds no DOM text.
        <span className={styles.tip} data-side={tipSide} data-tip={label} aria-hidden />
      ) : null}
      {badge ? (
        <span className={styles.badge} aria-hidden>
          {badge}
        </span>
      ) : null}
    </>
  );
  const shared = {
    ...rest,
    ...fx,
    className: cx(styles.ib, className),
    'aria-label': label,
    'data-variant': variant,
    'data-shape': shape,
    'data-size': size,
    'data-loading': loading ? '' : undefined,
    'data-testid': testId,
    'aria-busy': loading || undefined,
  };
  if (href && !disabled) {
    return (
      <Link {...shared} ref={ref as Ref<HTMLAnchorElement>} href={href} prefetch={false}>
        {body}
      </Link>
    );
  }
  return (
    <button {...shared} ref={ref as Ref<HTMLButtonElement>} type={type} disabled={disabled} aria-disabled={loading || undefined}>
      {body}
    </button>
  );
}
