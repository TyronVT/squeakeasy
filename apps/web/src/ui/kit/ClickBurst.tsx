'use client';
// Global click burst (docs/ui-revision.md): every pointerdown anywhere pops an ink-and-lantern star
// burst + ring at the pointer. Pooled DOM nodes animated with WAAPI (transform/opacity only).
// Off under reduced motion and low power; 3 sparks instead of 7 on coarse pointers (SPEC §9.6, §11).
import { useEffect, useRef, type ReactElement } from 'react';
import { sfx } from '@/audio/sfx';
import { lowPower, motionReduced } from './feedback';
import styles from './burst.module.css';

const POOL = 6;
const SPARKS = 7;

export function ClickBurst(): ReactElement {
  const layer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    sfx.init();
    const root = layer.current;
    if (!root) return;
    const bursts = [...root.querySelectorAll<HTMLElement>('[data-burst]')];
    let next = 0;
    const coarse = window.matchMedia('(pointer: coarse)').matches;

    const onDown = (e: PointerEvent) => {
      if (!e.isPrimary || motionReduced() || lowPower()) return;
      const b = bursts[next];
      next = (next + 1) % bursts.length;
      if (!b) return;
      for (const a of b.getAnimations({ subtree: true })) a.cancel();
      b.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
      const ring = b.firstElementChild as HTMLElement;
      const flash = ring.nextElementSibling as HTMLElement;
      ring.animate(
        [
          { transform: 'scale(0.15)', opacity: 1 },
          { transform: 'scale(1)', opacity: 0 },
        ],
        { duration: 460, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
      );
      flash.animate(
        [
          { transform: 'scale(0.4) rotate(0deg)', opacity: 1 },
          { transform: 'scale(1.2) rotate(45deg)', opacity: 0 },
        ],
        { duration: 260, easing: 'ease-out' },
      );
      const sparks = [...b.querySelectorAll<HTMLElement>('[data-spark]')];
      const n = coarse ? 3 : sparks.length;
      const turn = Math.random() * Math.PI * 2;
      sparks.forEach((s, i) => {
        if (i >= n) return;
        const ang = turn + (i / n) * Math.PI * 2;
        const dist = 26 + Math.random() * 22;
        const x = Math.cos(ang) * dist;
        const y = Math.sin(ang) * dist;
        const spin = (Math.random() - 0.5) * 220;
        s.animate(
          [
            { transform: 'translate(0, 0) scale(0.4) rotate(0deg)', opacity: 1 },
            { transform: `translate(${x * 0.7}px, ${y * 0.7}px) scale(1.1) rotate(${spin * 0.6}deg)`, opacity: 1, offset: 0.45 },
            { transform: `translate(${x}px, ${y + 6}px) scale(0) rotate(${spin}deg)`, opacity: 0 },
          ],
          { duration: 520 + Math.random() * 120, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
        );
      });
    };
    window.addEventListener('pointerdown', onDown, { capture: true, passive: true });
    return () => window.removeEventListener('pointerdown', onDown, { capture: true });
  }, []);

  return (
    <div ref={layer} className={styles.layer} aria-hidden>
      {Array.from({ length: POOL }, (_, i) => (
        <div key={i} className={styles.burst} data-burst="">
          <span className={styles.ring} />
          <span className={styles.flash} />
          {Array.from({ length: SPARKS }, (_, j) => (
            <span key={j} className={styles.spark} data-spark="" data-alt={j % 2 ? '' : undefined} />
          ))}
        </div>
      ))}
    </div>
  );
}
