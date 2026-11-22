'use client';
// Quick travel between screens from the top bar (Arknights' home-button menu, flattened): round
// sockets for My burrow, Raid, Upgrades and Chain log. Not on Home, whose tiles are the navigation.
import { usePathname } from 'next/navigation';
import type { ReactElement } from 'react';
import { Badge } from '@/ui/kit/Badge';
import { IconButton } from '@/ui/kit/IconButton';
import { BurrowTabIcon, LogTabIcon, RaidTabIcon, UpgradeTabIcon } from './tabIcons';
import { useHudState } from './useHudState';
import styles from './hud.module.css';

const NAV = [
  { href: '/burrow', label: 'My burrow', icon: BurrowTabIcon },
  { href: '/raid', label: 'Raid', icon: RaidTabIcon },
  { href: '/upgrades', label: 'Upgrades', icon: UpgradeTabIcon },
  { href: '/log', label: 'Chain log', icon: LogTabIcon },
] as const;

export function QuickNav(): ReactElement {
  const pathname = usePathname() ?? '/';
  const s = useHudState();
  const reportUnseen = !!s?.reportUnseen;
  return (
    <nav className={styles.quickNav} aria-label="Main">
      {NAV.map((n) => {
        const on = pathname === n.href || pathname.startsWith(`${n.href}/`);
        const Icon = n.icon;
        let label: string = n.label;
        let badge = null;
        if (n.href === '/burrow' && reportUnseen) {
          label = 'My burrow (new raid report)';
          badge = <Badge testId="nav-report-pill" />;
        } else if (n.href === '/raid' && s) {
          label = `Raid (${s.energy} energy)`;
          badge = <Badge tone="glow">{s.energy}</Badge>;
        }
        return (
          <span key={n.href} className={styles.navItem}>
            <IconButton
              href={n.href}
              label={label}
              icon={<Icon size={30} />}
              variant={on ? 'paper' : 'ink'}
              size="md"
              badge={badge}
              aria-current={on ? 'page' : undefined}
            />
            {/* Caption for the phone sheet (the button is already named by its label). */}
            <span className={styles.navCaption} aria-hidden>
              {n.label}
            </span>
          </span>
        );
      })}
    </nav>
  );
}
