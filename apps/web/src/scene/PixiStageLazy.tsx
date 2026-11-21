'use client';
import dynamic from 'next/dynamic';

/** Pixi is browser-only: load the stage with SSR disabled. */
const PixiStageLazy = dynamic(() => import('./PixiStage'), {
  ssr: false,
  loading: () => <div className="stage-loading">Digging…</div>,
});

export default PixiStageLazy;
