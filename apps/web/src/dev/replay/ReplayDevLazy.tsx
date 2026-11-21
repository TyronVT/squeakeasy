'use client';
import dynamic from 'next/dynamic';

/** Pixi and GSAP are browser-only: load the replay dev page with SSR disabled. */
const ReplayDevLazy = dynamic(() => import('./ReplayDev'), {
  ssr: false,
  loading: () => <p style={{ padding: 16 }}>Loading replay…</p>,
});

export default ReplayDevLazy;
