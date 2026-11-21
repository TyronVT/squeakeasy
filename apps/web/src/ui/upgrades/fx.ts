'use client';
// One-shot celebration bursts for the workshop (paying for an upgrade, a level landing): coins and
// lantern sparks thrown from a point. Pooled-free on purpose (a handful of nodes, a few times per
// session): each node is fixed-positioned on <body>, animated with WAAPI on transform/opacity only,
// and removed on finish. Nothing under reduced motion (SPEC §9.6); a thinner burst in low power (§11).
import { lowPower, motionReduced } from '@/ui/kit';

export type BurstKind = 'coins' | 'sparks';

const SPARK = 'polygon(50% 0, 62% 38%, 100% 50%, 62% 62%, 50% 100%, 38% 62%, 0 50%, 38% 38%)';

function node(kind: BurstKind, i: number): HTMLSpanElement {
  const el = document.createElement('span');
  el.setAttribute('aria-hidden', 'true');
  const size = kind === 'coins' ? 14 + (i % 3) * 3 : 10 + (i % 4) * 4;
  const base: Partial<CSSStyleDeclaration> = {
    position: 'fixed',
    left: '0',
    top: '0',
    width: `${size}px`,
    height: `${size}px`,
    marginLeft: `${-size / 2}px`,
    marginTop: `${-size / 2}px`,
    pointerEvents: 'none',
    zIndex: '90',
    willChange: 'transform, opacity',
  };
  if (kind === 'coins') {
    Object.assign(base, {
      borderRadius: '50%',
      background: 'radial-gradient(circle at 35% 30%, #fff1b0 0 18%, #ffc83d 22% 62%, #d18f12 66%)',
      boxShadow: '0 0 0 2px #2b1a14',
    });
  } else {
    Object.assign(base, {
      background: i % 3 === 0 ? '#fff6dc' : '#ffd27a',
      clipPath: SPARK,
    });
  }
  Object.assign(el.style, base);
  return el;
}

/**
 * Throw `count` coins or sparks from the centre of `from` (or from client point `at`). Coins arc up
 * and fall with gravity; sparks fly straight out and spin.
 */
export function burst(from: Element | null, kind: BurstKind, count = 14, at?: { x: number; y: number }): void {
  if (typeof document === 'undefined' || motionReduced()) return;
  let x = at?.x;
  let y = at?.y;
  if (x == null || y == null) {
    if (!from) return;
    const r = from.getBoundingClientRect();
    x = r.left + r.width / 2;
    y = r.top + r.height / 2;
  }
  const n = lowPower() ? Math.ceil(count / 3) : count;
  for (let i = 0; i < n; i++) {
    const el = node(kind, i);
    document.body.appendChild(el);
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.6;
    const dist = (kind === 'coins' ? 70 : 90) + Math.random() * 80;
    const dx = Math.cos(a) * dist;
    const dy = Math.sin(a) * dist * (kind === 'coins' ? 0.7 : 1) - (kind === 'coins' ? 60 : 0);
    const spin = (Math.random() - 0.5) * 540;
    const frames: Keyframe[] =
      kind === 'coins'
        ? [
            { transform: `translate(${x}px, ${y}px) scale(0.4)`, opacity: 1 },
            { transform: `translate(${x + dx * 0.7}px, ${y + dy}px) scale(1.1) rotateY(180deg)`, opacity: 1, offset: 0.45 },
            { transform: `translate(${x + dx}px, ${y + dy + 140}px) scale(0.8) rotateY(360deg)`, opacity: 0 },
          ]
        : [
            { transform: `translate(${x}px, ${y}px) scale(0.2) rotate(0deg)`, opacity: 1 },
            { transform: `translate(${x + dx}px, ${y + dy}px) scale(1) rotate(${spin}deg)`, opacity: 0.9, offset: 0.6 },
            { transform: `translate(${x + dx * 1.15}px, ${y + dy * 1.15}px) scale(0) rotate(${spin * 1.4}deg)`, opacity: 0 },
          ];
    const anim = el.animate(frames, {
      duration: (kind === 'coins' ? 900 : 700) + Math.random() * 300,
      easing: kind === 'coins' ? 'cubic-bezier(0.2, 0.7, 0.4, 1)' : 'cubic-bezier(0.16, 1, 0.3, 1)',
      delay: i * 12,
      fill: 'backwards',
    });
    anim.onfinish = () => el.remove();
    anim.oncancel = () => el.remove();
  }
}

/**
 * Pop a card and fire its flash overlay (`flash` = selector of the overlay inside it). WAAPI, so it
 * layers over whatever CSS animation the card runs (entrance, build glow) without restarting it.
 */
export function popCard(card: HTMLElement | null, flash: string, big = false): void {
  if (!card?.animate || motionReduced()) return;
  const lift = big ? 'scale(1.1) translateY(-8px)' : 'scale(1.06) rotate(-1.2deg)';
  card.animate([{ transform: 'none' }, { transform: lift, offset: 0.28 }, { transform: 'none' }], {
    duration: big ? 760 : 520,
    easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
  });
  card.querySelector<HTMLElement>(flash)?.animate([{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 0 }], {
    duration: big ? 800 : 620,
    easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
  });
}
