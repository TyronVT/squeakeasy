'use client';
import dynamic from 'next/dynamic';
import { LoadingMice } from '@/ui/kit';
import styles from './tutorial.module.css';

/** Pixi and GSAP are browser-only and load lazily. */
const TutorialStageLazy = dynamic(() => import('./TutorialStage'), {
  ssr: false,
  loading: () => (
    <div className={`${styles.stage} ${styles.stageLoading}`}>
      <LoadingMice label="Digging to the burrow" live />
    </div>
  ),
});

export default TutorialStageLazy;
