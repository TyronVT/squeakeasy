import { useId, type CSSProperties, type ElementType, type HTMLAttributes, type ReactElement, type ReactNode } from 'react';
import styles from './panel.module.css';

export interface HudPanelProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  title?: ReactNode;
  /** Heading level for `title` (default h2). */
  titleAs?: 'h2' | 'h3' | 'h4';
  /** Small caption above the title. */
  kicker?: ReactNode;
  /** `glass` = dark HUD glass, paper text (default); `paper` = paper card, ink text. */
  tone?: 'glass' | 'paper';
  /** Colour of the folder tab (and the tape's tint). `cipher` only for encryption panels (SPEC §7.2). */
  accent?: 'play' | 'ops' | 'glow' | 'cipher';
  /** Element to render (default `section`). */
  as?: ElementType;
  /** Title-bar right side (buttons, badges). */
  actions?: ReactNode;
  /** Stagger index for the entrance animation (`--i`); `false` disables the entrance. */
  enter?: number | false;
  testId?: string;
  style?: CSSProperties;
  children?: ReactNode;
}

/**
 * Index-card / dossier panel: folder tab on top, tape on the corner. With `title`, the panel is
 * labelled by its heading. Entrance: the card drops onto the table, staggered by `enter` (×70 ms).
 */
export function HudPanel({
  title,
  titleAs: H = 'h2',
  kicker,
  tone = 'glass',
  accent = 'glow',
  as: As = 'section',
  actions,
  enter = 0,
  testId,
  className,
  style,
  children,
  ...rest
}: HudPanelProps): ReactElement {
  const id = useId();
  const titleId = `${id}-t`;
  return (
    <As
      {...rest}
      className={className ? `${styles.panel} ${className}` : styles.panel}
      data-tone={tone}
      data-accent={accent}
      data-enter={enter === false ? undefined : ''}
      data-testid={testId}
      aria-labelledby={title ? (rest['aria-labelledby'] ?? titleId) : rest['aria-labelledby']}
      style={enter === false ? style : ({ '--i': enter, ...style } as CSSProperties)}
    >
      <span className={styles.notch} aria-hidden />
      {title || actions ? (
        <div className={styles.head}>
          <div className={styles.headText}>
            {kicker ? <span className={styles.kicker}>{kicker}</span> : null}
            {title ? (
              <H id={titleId} className={styles.title}>
                {title}
              </H>
            ) : null}
          </div>
          {actions ? <div className={styles.actions}>{actions}</div> : null}
        </div>
      ) : null}
      <div className={styles.body}>{children}</div>
    </As>
  );
}
