'use client';
import dynamic from 'next/dynamic';

/**
 * The burrow's Pixi host (SPEC §8.4), loaded client-only like `PixiStageLazy`, but with no
 * "Digging…" text: Burrow shows the HUD's digging mouse over the stage until the scene is up.
 */
const StageLazy = dynamic(() => import('@/scene/PixiStage'), { ssr: false, loading: () => null });

export default StageLazy;
