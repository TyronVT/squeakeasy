import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import SplashStageLazy from '@/scene/splash/SplashStageLazy';

export const metadata: Metadata = { title: 'Splash' };

/** Home splash art, full screen, for tuning the composition. Dev only. */
export default function SplashDevPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return (
    <main id="main">
      <div style={{ position: 'fixed', inset: 0, zIndex: 50 }}>
        <SplashStageLazy />
      </div>
    </main>
  );
}
