'use client';
import { useEffect, useRef, useState } from 'react';
import { motionReduced } from './feedback';

/**
 * Animated number for readouts: eases from the previous value to `value` over `duration` ms
 * (ease-out cubic). Jumps straight there under reduced motion, on the first render, and when the
 * change is a single step (a clock tick should not roll), or when `jump` is set.
 */
export function useCountUp(value: number, duration = 650, jump = false): number {
  const [shown, setShown] = useState(value);
  const shownRef = useRef(value);

  useEffect(() => {
    const start = shownRef.current;
    if (jump || start === value || Math.abs(value - start) <= 1 || motionReduced()) {
      shownRef.current = value;
      setShown(value);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / duration);
      const e = 1 - Math.pow(1 - k, 3);
      const v = k >= 1 ? value : Math.round(start + (value - start) * e);
      shownRef.current = v;
      setShown(v);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
    };
  }, [value, duration, jump]);

  return shown;
}
