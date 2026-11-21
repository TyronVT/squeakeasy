'use client';
import type { CSSProperties, ReactElement, ReactNode } from 'react';
import { TopBar } from '@/ui/hud/TopBar';
import { CrossIcon } from '@/ui/icons';
import { useRegisterChrome } from './chrome';
import { IconButton } from './IconButton';
import { goBack } from './RouteVeil';
import styles from './frame.module.css';

export interface ScreenFrameProps {
  /** The page title: rendered as the page's <h1> in the top bar's title plate. */
  title: ReactNode;
  /** Small caption above the title. */
  kicker?: ReactNode;
  /**
   * `immersive`: the backdrop (Pixi stage) fills the viewport and `children` float over it as HUD.
   * `menu`: the backdrop dims + blurs and `children` sit in a big framed panel (Clash "Treasure").
   */
  variant?: 'immersive' | 'menu';
  /** Full-bleed layer behind everything (a Pixi stage, art). Defaults to the burrow-chrome backdrop. */
  backdrop?: ReactNode;
  /** Menu variant: tabs on the panel's top edge (e.g. `<HudTabs>`). */
  tabs?: ReactNode;
  /** Extra controls in the top bar, after the title. */
  actions?: ReactNode;
  /** Show the Back socket (default true). */
  back?: boolean;
  /** Menu variant: the close (X) button on the panel (default true; goes back). */
  close?: boolean;
  className?: string;
  /** Class for the HUD layer (immersive) / panel body (menu). */
  bodyClassName?: string;
  style?: CSSProperties;
  testId?: string;
  children?: ReactNode;
}

/** The default backdrop: a deep soil cross-section with drifting dust and lantern shafts. */
function ChromeBackdrop(): ReactElement {
  return (
    <div className={styles.chrome} aria-hidden>
      <span className={styles.strata} />
      <span className={styles.beams} />
      <span className={styles.dust} />
      <span className={styles.dust2} />
      <span className={styles.vignette} />
    </div>
  );
}

/**
 * Layout for every screen but Home: the HUD top bar (Back, Home, title plate with the page <h1>,
 * resources, system cluster), a full-bleed backdrop and the HUD layer. Renders the page's single
 * `<main id="main">` (backdrop + content), so pages must not render their own <main>.
 */
export function ScreenFrame({
  title,
  kicker,
  variant = 'immersive',
  backdrop,
  tabs,
  actions,
  back = true,
  close = true,
  className,
  bodyClassName,
  style,
  testId,
  children,
}: ScreenFrameProps): ReactElement {
  useRegisterChrome();
  return (
    <div className={className ? `${styles.frame} ${className}` : styles.frame} data-variant={variant} data-testid={testId} style={style}>
      <TopBar title={title} kicker={kicker} actions={actions} back={back} />
      <main id="main" className={styles.main} data-shake-root="">
        <div className={styles.backdrop} data-variant={variant}>
          {backdrop ?? <ChromeBackdrop />}
          {variant === 'menu' ? <span className={styles.dim} aria-hidden /> : null}
        </div>
        {variant === 'menu' ? (
          <div className={styles.menuWrap}>
            <div className={styles.menuPanel}>
              {tabs ? <div className={styles.menuTabs}>{tabs}</div> : null}
              <div className={styles.menuFrame}>
                {close ? (
                  <IconButton
                    className={styles.menuClose}
                    label="Close menu"
                    icon={<CrossIcon />}
                    variant="danger"
                    size="md"
                    tooltip={false}
                    sound="back"
                    onClick={() => goBack()}
                  />
                ) : null}
                <div className={bodyClassName ? `${styles.menuBody} ${bodyClassName}` : styles.menuBody}>{children}</div>
              </div>
            </div>
          </div>
        ) : (
          <div className={bodyClassName ? `${styles.layer} ${bodyClassName}` : styles.layer}>{children}</div>
        )}
      </main>
    </div>
  );
}
