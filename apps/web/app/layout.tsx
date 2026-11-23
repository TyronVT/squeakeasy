import type { Metadata, Viewport } from 'next';
import { Fredoka, Lilita_One, Nunito } from 'next/font/google';
import { TAGLINE } from '@/copy';
import { ChainGate } from '@/ui/chain/ChainGate';
import { Hud } from '@/ui/hud/Hud';
import { ToastRegion } from '@/ui/common/ToastRegion';
import { ClickBurst } from '@/ui/kit/ClickBurst';
import { MusicDirector } from '@/ui/audio/MusicDirector';
import { RouteVeil } from '@/ui/kit/RouteVeil';
import { THEME_INIT_SCRIPT } from '@/ui/kit/themeCore';
import { ONBOARDING_GATE_SCRIPT } from '@/tutorial/onboarded';
import './globals.css';

const heading = Fredoka({ subsets: ['latin'], weight: ['500', '600'], variable: '--font-heading' });
const body = Nunito({ subsets: ['latin'], variable: '--font-body' });
// Display face for the HUD: tile labels, big numbers, splash titles (docs/ui-revision.md "Type").
const display = Lilita_One({ subsets: ['latin'], weight: '400', variable: '--font-display' });

export const metadata: Metadata = {
  title: { default: 'Squeakeasy', template: 'Squeakeasy · %s' },
  description: TAGLINE,
};

// Phones: draw under the notch / home indicator (the HUD pads with env(safe-area-inset-*)).
// No `themeColor` here: the theme script owns <meta name="theme-color"> (see applyTheme in themeCore).
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The inline script sets data-theme + color-scheme on <html> before hydration, hence the warning opt-out.
    <html lang="en" className={`${heading.variable} ${body.variable} ${display.variable}`} suppressHydrationWarning>
      <head>
        {/* Paint the saved / device theme and the browser tint before first paint (no flash). docs/ui-revision.md "Theming". */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        {/* First visit: straight to the tutorial before anything paints (src/tutorial/onboarded.ts). */}
        <script dangerouslySetInnerHTML={{ __html: ONBOARDING_GATE_SCRIPT }} />
      </head>
      <body>
        <Hud />
        {children}
        {/* Chain mode (M8): connect / switch network / name your burrow before anything else. */}
        <ChainGate />
        <ToastRegion />
        <RouteVeil />
        <ClickBurst />
        <MusicDirector />
      </body>
    </html>
  );
}
