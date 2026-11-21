'use client';
import dynamic from 'next/dynamic';
import styles from './SplashStage.module.css';

export interface SplashStageProps {
  className?: string;
  /** Screen-reader description of the art (the canvas itself is aria-hidden). */
  label?: string;
}

/** Home splash art (Pixi is browser-only): SSR off, a matching dark gradient while it loads. */
const SplashStageLazy = dynamic<SplashStageProps>(() => import('./SplashStage'), {
  ssr: false,
  loading: () => <div className={styles.host} aria-hidden="true" />,
});

export default SplashStageLazy;
