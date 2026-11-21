'use client';
import dynamic from 'next/dynamic';
import { LoadingMice } from '@/ui/kit';
import styles from './raid.module.css';

/** Pixi and GSAP are browser-only and load lazily: the target list renders without them. */
const RaidSceneLazy = dynamic(() => import('./RaidScene'), {
  ssr: false,
  loading: () => (
    <div className={`${styles.stage} ${styles.stageLoading}`}>
      <LoadingMice label="Digging to the burrow" live />
    </div>
  ),
});

export default RaidSceneLazy;
