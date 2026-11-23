'use client';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { music, trackForPath } from '@/audio/music';

/** Root-layout hook-up: each route's base track (screens override it with useMusic). Renders nothing. */
export function MusicDirector(): null {
  const pathname = usePathname();
  useEffect(() => {
    music.init();
    music.setBase(trackForPath(pathname));
  }, [pathname]);
  return null;
}
