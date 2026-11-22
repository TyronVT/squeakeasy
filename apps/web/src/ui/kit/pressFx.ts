'use client';
// Pointer + press effects shared by HudTile, HudButton and IconButton: tilt toward the pointer
// (--mx/--my), a ripple from the press point, and the press sound (also for keyboard activation).
import type { KeyboardEvent, MouseEvent, PointerEvent } from 'react';
import { hoverFeedback, pressFeedback, resetPointer, ripple, trackPointer, type FeedbackKind } from './feedback';

export interface FxHandlers<E extends HTMLElement> {
  onPointerEnter?: (e: PointerEvent<E>) => void;
  onPointerMove?: (e: PointerEvent<E>) => void;
  onPointerLeave?: (e: PointerEvent<E>) => void;
  onPointerDown?: (e: PointerEvent<E>) => void;
  onClick?: (e: MouseEvent<E>) => void;
  onKeyDown?: (e: KeyboardEvent<E>) => void;
}

interface FxOptions {
  /** Inert: no press effects, and clicks are swallowed (loading / aria-disabled). */
  inert: boolean;
  /** Sound kind on press; `false` = silent. */
  sound: FeedbackKind | false;
  tilt: boolean;
  rippleColor?: string;
}

/**
 * Wrap the caller's handlers with the kit's feedback. Returns new handlers to spread on the element.
 * While `inert`, clicks are prevented (the element stays focusable so loading buttons keep focus).
 */
export function withFx<E extends HTMLElement>(user: FxHandlers<E>, o: FxOptions): Required<FxHandlers<E>> {
  return {
    onPointerEnter(e) {
      user.onPointerEnter?.(e);
      if (!o.inert && e.pointerType === 'mouse') hoverFeedback();
    },
    onPointerMove(e) {
      user.onPointerMove?.(e);
      if (o.tilt && !o.inert && e.pointerType === 'mouse') trackPointer(e.currentTarget, e.clientX, e.clientY);
    },
    onPointerLeave(e) {
      user.onPointerLeave?.(e);
      if (o.tilt) resetPointer(e.currentTarget);
    },
    onPointerDown(e) {
      user.onPointerDown?.(e);
      if (o.inert || e.button !== 0) return;
      ripple(e.currentTarget, e.clientX, e.clientY, o.rippleColor);
      if (o.sound) pressFeedback(o.sound);
    },
    onClick(e) {
      if (o.inert) {
        e.preventDefault();
        if (o.sound) pressFeedback('deny');
        return;
      }
      // Keyboard activation (Enter/Space) has no pointerdown: play the sound and ripple from the centre.
      if (e.detail === 0) {
        if (o.sound) pressFeedback(o.sound);
        const r = e.currentTarget.getBoundingClientRect();
        ripple(e.currentTarget, r.left + r.width / 2, r.top + r.height / 2, o.rippleColor);
      }
      user.onClick?.(e);
    },
    onKeyDown(e) {
      user.onKeyDown?.(e);
    },
  };
}

export const cx = (...parts: (string | false | null | undefined)[]): string => parts.filter(Boolean).join(' ');
