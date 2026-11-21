// Home splash composition (pure, unit-tested). World units are UNIT-64 art px; the whole
// tableau is drawn in "group space": origin = the tank's feet, ground at y = 0, up is -y.
// The camera maps group space to the screen with one scale `k` and an offset.
import { HIT } from './swing';

/** Horizontal / vertical step of the dig staircase: each miner stands just inside the lip of its ledge. */
export const STEP = { x: Math.round(HIT.x + 14), y: 56 } as const;

export type MinerRole = 'tank' | 'scout' | 'leader';

/** Miners from the floor up the staircase; they face -x (the rock is on the left). */
export const MINERS: readonly { role: MinerRole; x: number; y: number }[] = [
  { role: 'tank', x: 0, y: 0 },
  { role: 'scout', x: -STEP.x, y: -STEP.y },
  { role: 'leader', x: -2 * STEP.x, y: -2 * STEP.y },
];

/** Rock face i sits where miner i's pick lands. */
export function faceX(i: number): number {
  const m = MINERS[i]!;
  return m.x - HIT.x;
}

/** Hauler stands on the floor right of the dig, catching nuggets. */
export const HAULER = { x: 62, y: 0 } as const;
/** Tunnel ceiling (group space). */
export const CEILING_Y = -246;
/** Horizontal extent of the hero tableau (rock lip on the left to the hauler's back). */
export const GROUP = { left: faceX(2) - 30, right: HAULER.x + 28, top: -2 * STEP.y - 72 } as const;
const GROUP_W = GROUP.right - GROUP.left;
const GROUP_CX = (GROUP.left + GROUP.right) / 2;

export interface SplashLayout {
  /** Screen px per world unit. */
  k: number;
  /** Screen position of the group origin (tank's feet). */
  ox: number;
  oy: number;
  portrait: boolean;
  /** Visible world rect in group space. */
  view: { left: number; right: number; top: number; bottom: number };
  /** Screen rect of the hero action (mice + rock face), px. */
  hero: { x: number; y: number; w: number; h: number };
}

/** HUD bands the art keeps calm (px): top/bottom strips; on landscape also the right share. */
export const CALM = { top: 90, bottom: 90, rightShare: 0.45 } as const;

/**
 * Fit the tableau to a W x H canvas. Landscape: the hero sits left-centre, ending before the
 * right 45 %, feet just above the bottom HUD band; scaled by height. Portrait: centred, scaled
 * to the width, feet at 60 % height so the lower third stays free for big buttons.
 */
export function splashLayout(W: number, H: number): SplashLayout {
  const w = Math.max(1, W);
  const h = Math.max(1, H);
  const portrait = w / h < 0.9;
  let k: number;
  let ox: number;
  let oy: number;
  if (portrait) {
    // Narrow screens: the rock lip may bleed off the left edge; the miners and hauler stay in.
    k = Math.min((0.97 * w) / (GROUP_W - 26), h / 400);
    ox = w / 2 - (GROUP_CX + 13) * k;
    oy = Math.round(h * 0.6);
  } else {
    // Short landscape (phones on their side) shrink the calm bands so the mice keep some size.
    const calmTop = Math.min(CALM.top, h * 0.14);
    const bottomPad = Math.max(Math.min(CALM.bottom + 10, h * 0.16), h * 0.13);
    oy = h - bottomPad;
    // Height drives the scale; the width cap keeps the hero out of the right HUD share,
    // the headroom cap keeps the top HUD band clear.
    k = Math.min(h / 340, ((1 - CALM.rightShare - 0.02) * w) / GROUP_W, (oy - calmTop - 16) / -GROUP.top);
    const cx = Math.max(0.28 * w, GROUP_W * k * 0.5 + 0.015 * w);
    ox = cx - GROUP_CX * k;
  }
  k = Math.max(0.35, k);
  const view = { left: -ox / k, right: (w - ox) / k, top: -oy / k, bottom: (h - oy) / k };
  const hero = {
    x: ox + GROUP.left * k,
    y: oy + GROUP.top * k,
    w: GROUP_W * k,
    h: -GROUP.top * k,
  };
  return { k, ox, oy, portrait, view, hero };
}
