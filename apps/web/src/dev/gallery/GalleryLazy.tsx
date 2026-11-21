'use client';
import dynamic from 'next/dynamic';

const GalleryLazy = dynamic(() => import('./GalleryApp'), {
  ssr: false,
  loading: () => <p style={{ padding: 16 }}>Loading gallery…</p>,
});

export default GalleryLazy;
