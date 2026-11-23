import type { Metadata } from 'next';
import { Tutorial } from '@/ui/tutorial/Tutorial';

export const metadata: Metadata = { title: 'Heist school' };

/**
 * First-run tutorial (Heist school): play one pass of the loop in a practice sandbox. First-time
 * players land here from any game screen (ONBOARDING_GATE_SCRIPT in app/layout.tsx); Settings and
 * How it works link back here to replay it.
 */
export default function TutorialPage() {
  return <Tutorial />;
}
