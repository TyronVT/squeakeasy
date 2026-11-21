import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import SealDevLazy from '@/dev/seal/SealDevLazy';

export const metadata: Metadata = { title: 'Seal' };

/** "Encrypt & seal" test bench: the editor board, the packed euint16 and its handle chip. Dev only. */
export default function SealPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return (
    <main id="main">
      <SealDevLazy />
    </main>
  );
}
