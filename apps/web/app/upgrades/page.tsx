import type { Metadata } from 'next';
import { ScreenFrame } from '@/ui/kit';
import { MenuBackdrop } from '@/ui/upgrades/MenuBackdrop';
import { MenuTabs } from '@/ui/upgrades/MenuTabs';
import { UpgradesView } from '@/ui/upgrades/UpgradesView';

export const metadata: Metadata = { title: 'Upgrades' };

// Overlay menu (docs/ui-revision.md "Menu screens"): ScreenFrame renders <main> and the <h1>.
export default function UpgradesPage() {
  return (
    <ScreenFrame title="Upgrades" kicker="Workshop" variant="menu" backdrop={<MenuBackdrop kind="workshop" />} tabs={<MenuTabs current="upgrades" />}>
      <UpgradesView />
    </ScreenFrame>
  );
}
