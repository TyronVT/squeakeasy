import type { Metadata } from 'next';
import { ChainLog } from '@/ui/log/ChainLog';

export const metadata: Metadata = { title: 'Chain log' };

export default function LogPage() {
  return (
    <main id="main" className="page">
      <ChainLog />
    </main>
  );
}
