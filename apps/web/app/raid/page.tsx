import type { Metadata } from 'next';
import RaidPage from '@/ui/raid/RaidPage';

export const metadata: Metadata = { title: 'Raid' };

/** Pick a target, pick a route, watch the replay (SPEC §6 /raid). RaidPage renders the ScreenFrame,
 *  which owns the page's <main id="main"> and <h1>. */
export default function RaidRoute() {
  return <RaidPage />;
}
