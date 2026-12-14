import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import GalleryLazy from '@/dev/gallery/GalleryLazy';

export const metadata: Metadata = { title: 'Gallery' };

/** Art + animation gallery. Dev only. */
export default function GalleryPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return (
    <main id="main" className="gallery-main">
      <GalleryLazy />
    </main>
  );
}
