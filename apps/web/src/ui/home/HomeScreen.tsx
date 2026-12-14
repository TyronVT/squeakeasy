'use client';
// Home: the animated splash fills the viewport and the HUD floats on
// top, Arknights style. Desktop: player plate, system cluster and speech bubble top-left, resources
// top-right, the slanted tile cluster and Missions down the calm right side, the wordmark and the
// news crawl bottom-left. Phones: plate + resource strip on top, the splash in the middle, a chunky
// 2-column tile grid and a giant RAID slab at the bottom (Bloons / Axie).
// DOM order is the keyboard order: the first-load card (and its retry), the wordmark, the tiles (RAID first), Missions, then the chrome.
import { useEffect, useRef, useState, type CSSProperties, type ReactElement, type RefObject } from 'react';
import { DISCLAIMER, TAGLINE, type HowTab } from '@/copy';
import SplashStageLazy from '@/scene/splash/SplashStageLazy';
import { PlayerPlate, ResourceBar, SystemButtons } from '@/ui/hud';
import { HomeLoading } from './HomeLoading';
import { HomeTiles } from './HomeTiles';
import { Greeting, NewsTicker } from './HomeNews';
import { HowItWorks } from './HowItWorks';
import { Missions } from './Missions';
import styles from './home.module.css';

const WORD = 'Squeakeasy';

/**
 * Toasts sit under `--hud-top-h` (common.module.css). Home has no TopBar to publish it, so publish
 * the bottom of the resource bar instead, and drop it again on the way out.
 */
function usePublishTopHeight(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;
    // Layout offsets, not getBoundingClientRect: the bar is mid fly-in (transformed) when this first runs.
    const apply = () => {
      let y = el.offsetHeight;
      for (let n: HTMLElement | null = el; n; n = n.offsetParent as HTMLElement | null) y += n.offsetTop;
      root.style.setProperty('--hud-top-h', `${Math.ceil(y)}px`);
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    window.addEventListener('resize', apply);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', apply);
      root.style.removeProperty('--hud-top-h');
    };
  }, [ref]);
}

export function HomeScreen(): ReactElement {
  const [howOpen, setHowOpen] = useState(false);
  const [howTab, setHowTab] = useState<HowTab>('loop');
  const resRef = useRef<HTMLDivElement>(null);
  usePublishTopHeight(resRef);

  return (
    <main id="main" className={styles.home} data-shake-root="">
      <div className={styles.stage}>
        <SplashStageLazy />
        <div className={styles.grade} aria-hidden />
        <div className={styles.decor} aria-hidden>
          <span className={styles.cornerTL} />
          <span className={styles.cornerBR} />
          <span className={styles.rail} />
        </div>
      </div>

      <HomeLoading />

      <div className={styles.hud}>
        <div className={styles.brand}>
          <h1 className={styles.wordmark}>
            <span className="sr-only">{WORD}</span>
            <span className={styles.word} aria-hidden>
              {WORD.split('').map((ch, i) => (
                <span key={i} className={styles.letter} style={{ '--l': i } as CSSProperties}>
                  {ch}
                </span>
              ))}
            </span>
          </h1>
          <p className={styles.tagline}>{TAGLINE}</p>
          <p className={styles.disclaimer} data-testid="disclaimer">{DISCLAIMER}</p>
        </div>

        <div className={styles.cluster}>
          <HomeTiles onHowItWorks={() => setHowOpen(true)} />
          <Missions className={styles.missionsArea} />
        </div>

        <NewsTicker className={styles.newsArea} />

        <div className={styles.side}>
          <PlayerPlate />
        </div>
        <Greeting className={styles.greetArea} />

        <SystemButtons className={styles.sys} />

        <div ref={resRef} className={styles.res}>
          <ResourceBar />
        </div>
      </div>

      <HowItWorks open={howOpen} tab={howTab} onTab={setHowTab} onClose={() => setHowOpen(false)} />
    </main>
  );
}
