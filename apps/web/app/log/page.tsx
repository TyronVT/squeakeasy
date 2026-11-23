import type { Metadata } from 'next';
import { ScreenFrame } from '@/ui/kit';
import { ChainLog } from '@/ui/log/ChainLog';
import { MenuBackdrop } from '@/ui/upgrades/MenuBackdrop';

export const metadata: Metadata = { title: 'Chain log' };

// Overlay menu (docs/ui-revision.md "Menu screens"): ScreenFrame renders <main> and the <h1>.
export default function LogPage() {
  return (
    <ScreenFrame title="Chain log" kicker="Ledger" variant="menu" backdrop={<MenuBackdrop kind="ledger" />}>
      <ChainLog />
    </ScreenFrame>
  );
}
