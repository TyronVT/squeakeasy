import type { Metadata, Viewport } from 'next';
import { Fredoka, Lilita_One, Nunito } from 'next/font/google';
import { TAGLINE } from '@/copy';
import { Hud } from '@/ui/hud/Hud';
import { ToastRegion } from '@/ui/common/ToastRegion';
import { ClickBurst } from '@/ui/kit/ClickBurst';
import { RouteVeil } from '@/ui/kit/RouteVeil';
import './globals.css';

const heading = Fredoka({ subsets: ['latin'], weight: ['500', '600'], variable: '--font-heading' });
const body = Nunito({ subsets: ['latin'], variable: '--font-body' });
// Display face for the HUD: tile labels, big numbers, splash titles (docs/ui-revision.md "Type").
const display = Lilita_One({ subsets: ['latin'], weight: '400', variable: '--font-display' });

export const metadata: Metadata = {
  title: { default: 'Squeakeasy', template: 'Squeakeasy · %s' },
  description: TAGLINE,
};

// Phones: draw under the notch / home indicator (the HUD pads with env(safe-area-inset-*)),
// and tint the browser chrome to the HUD ink.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#1d120d',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${heading.variable} ${body.variable} ${display.variable}`}>
      <body>
        <Hud />
        {children}
        <ToastRegion />
        <RouteVeil />
        <ClickBurst />
      </body>
    </html>
  );
}
