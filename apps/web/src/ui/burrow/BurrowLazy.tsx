'use client';
import dynamic from 'next/dynamic';

/** Pixi and GSAP are browser-only (SPEC §2): the burrow screen loads with SSR disabled. */
const BurrowLazy = dynamic(() => import('./Burrow'), {
  ssr: false,
  loading: () => <p style={{ padding: 16 }}>Digging…</p>,
});

export default BurrowLazy;
