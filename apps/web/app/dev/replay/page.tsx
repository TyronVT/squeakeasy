import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import ReplayDevLazy from '@/dev/replay/ReplayDevLazy';

export const metadata: Metadata = { title: 'Replay' };

/** Replay engine test bench: mock raids, controls, narration and result card. Dev only. */
export default function ReplayPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return (
    <main id="main">
      <ReplayDevLazy />
    </main>
  );
}
