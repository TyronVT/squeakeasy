'use client';
import dynamic from 'next/dynamic';

/** The revenge stamp's Pixi canvas, loaded on demand with SSR off (Pixi is browser-only). */
const RevengeStampLazy = dynamic(() => import('./RevengeStampCanvas'), { ssr: false, loading: () => null });

export default RevengeStampLazy;
