'use client';
import dynamic from 'next/dynamic';

/** Pixi and GSAP are browser-only: load the seal dev page with SSR disabled. */
const SealDevLazy = dynamic(() => import('./SealDev'), {
  ssr: false,
  loading: () => <p style={{ padding: 16 }}>Loading seal…</p>,
});

export default SealDevLazy;
