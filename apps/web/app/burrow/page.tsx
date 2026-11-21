import type { Metadata } from 'next';
import BurrowLazy from '@/ui/burrow/BurrowLazy';

export const metadata: Metadata = { title: 'My burrow' };

/** "My burrow" (SPEC §6): rig and seal layouts, bank gold, and watch the last defense. */
export default function BurrowPage() {
  return (
    <main id="main" className="page">
      <BurrowLazy />
    </main>
  );
}
