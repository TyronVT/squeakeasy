import type { Metadata, Viewport } from 'next';
import { Fredoka, Nunito } from 'next/font/google';
import { TAGLINE } from '@/copy';
import { Hud } from '@/ui/hud/Hud';
import { ToastRegion } from '@/ui/common/ToastRegion';
import './globals.css';

const heading = Fredoka({ subsets: ['latin'], weight: ['500', '600'], variable: '--font-heading' });
const body = Nunito({ subsets: ['latin'], variable: '--font-body' });

export const metadata: Metadata = {
  title: { default: 'Squeakeasy', template: 'Squeakeasy · %s' },
  description: TAGLINE,
};

// Phones: draw under the notch / home indicator (the HUD and tab bar pad with env(safe-area-inset-*)),
// and tint the browser chrome to the HUD sky (C.sky, SPEC §7.2).
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#f6e7c8',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${heading.variable} ${body.variable}`}>
      <body>
        <Hud />
        {children}
        <ToastRegion />
      </body>
    </html>
  );
}
