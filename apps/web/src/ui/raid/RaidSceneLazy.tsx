'use client';
import dynamic from 'next/dynamic';
import styles from './raid.module.css';

/** Pixi and GSAP are browser-only and load lazily: the target list renders without them. */
const RaidSceneLazy = dynamic(() => import('./RaidScene'), {
  ssr: false,
  loading: () => (
    <div className={styles.stage}>
      <div className="stage-loading">Digging…</div>
    </div>
  ),
});

export default RaidSceneLazy;
