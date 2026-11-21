import type { Metadata } from 'next';
import RaidPage from '@/ui/raid/RaidPage';

export const metadata: Metadata = { title: 'Raid' };

/** Pick a target, pick a route, watch the replay (SPEC §6 /raid). */
export default function RaidRoute() {
  return (
    <main id="main">
      <RaidPage />
    </main>
  );
}
