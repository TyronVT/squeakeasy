import type { Metadata } from 'next';
import BurrowLazy from '@/ui/burrow/BurrowLazy';
import { ScreenFrame } from '@/ui/kit';

export const metadata: Metadata = { title: 'My burrow' };

/**
 * "My burrow" (SPEC §6): rig and seal layouts, bank gold, and watch the last defense. Immersive
 * frame: the tunnel stage is the screen and every control floats over it as HUD.
 */
export default function BurrowPage() {
  return (
    <ScreenFrame title="My burrow" kicker="Rig · seal · defend" variant="immersive">
      <BurrowLazy />
    </ScreenFrame>
  );
}
