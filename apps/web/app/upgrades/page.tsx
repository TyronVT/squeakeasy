import type { Metadata } from 'next';
import { UpgradesView } from '@/ui/upgrades/UpgradesView';

export const metadata: Metadata = { title: 'Upgrades' };

export default function UpgradesPage() {
  return (
    <main id="main" className="page">
      <UpgradesView />
    </main>
  );
}
