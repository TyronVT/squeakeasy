'use client';
// Portrait "dig down" (SPEC §8.2) for the editor and the route picker: the stage is exactly as
// tall as the portrait world at scale 1, so every cell is full size and the page scrolls.
import { useEffect, useState, type RefObject } from 'react';
import { computeLayout, LANDSCAPE_MIN_W } from '@/scene/layout';

/** Height (CSS px, content box) of a portrait world `width` px wide, or null if it would be landscape. */
export function portraitWorldHeight(width: number): number | null {
  if (width <= 0 || width >= LANDSCAPE_MIN_W) return null;
  // The sky band grows with the viewport height (clamped), so settle on a fixed point.
  let h = 1;
  for (let i = 0; i < 8; i++) {
    const next = Math.ceil(computeLayout(width, h).world.height);
    if (next === h) break;
    h = next;
  }
  return h;
}

/**
 * Watches the stage's content width and returns the full portrait world height for it (null in
 * landscape or when `enabled` is false). Pair with a CSS fallback height for the first render.
 */
export function usePortraitStageHeight(ref: RefObject<HTMLElement | null>, enabled: boolean): number | null {
  const [height, setHeight] = useState<number | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) {
      setHeight(null);
      return;
    }
    const measure = () => setHeight(portraitWorldHeight(el.clientWidth));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, enabled]);
  return height;
}
