import type { PartDef } from '../ArtKit';
import { taperPts } from './tiles';
import { C } from '../tokens';

/*
 * Pickaxe prop (UI revision splash), drawn at UNIT 64 like the mouse parts:
 *   prop.pickaxe   origin = the grip (lower paw), handle straight up (-y), pick head across the top;
 *                  the sharp pick points +x (the swing direction when the mouse faces +x)
 *   prop.paw       a mouse paw, origin = centre (fur: tint it with the fur when needed)
 * Steel uses `trapMetal` grey: the pickaxe is a tool, not a trap, and grey is not a trap hue.
 */

/** Tip of the pick (the point that hits rock), relative to the grip, handle upright. */
export const PICKAXE_TIP = { x: 19, y: -33 } as const;
/** Where the two paws sit on the handle, relative to the grip. */
export const PICKAXE_PAWS = [
  { x: 0, y: 0 },
  { x: 0, y: -9 },
] as const;

const pickaxe: PartDef = {
  key: 'prop.pickaxe',
  draw(pen) {
    // Handle: wood, slightly flared at the butt, a lighter grain streak.
    pen.poly(taperPts([0, 7, 0.3, -12, 0, -38], 4.8, 3.8), { fill: C.root, outline: 2 });
    pen.line([-0.6, 4, -0.4, -16, -0.7, -34], { width: 1, color: C.laneFloor, alpha: 0.7 });
    // Head: curved steel crescent, blunt adze behind, sharp pick in front.
    const head = [
      -13, -36.5, -12.5, -40.5, -6, -43.5, 2, -45, 9.5, -43.5, 15.5, -39.5, 19, -33,
      13.5, -36.5, 7, -38.5, 1, -39, -6, -38.2, -12, -34.2,
    ];
    pen.poly(head, { fill: C.trapMetal, outline: 2.2 });
    pen.line([-9, -40.6, -2, -43, 6, -42.6, 12, -39.8], { width: 1.4, color: C.eyeWhite, alpha: 0.65 });
    // Wood collar binding head to handle, with a rivet.
    pen.roundRect(-3.2, -46.5, 6.4, 11, 2, { fill: C.soil3, outline: 2 });
    pen.dot(0, -41, 1.1, C.pebble);
  },
};

const paw: PartDef = {
  key: 'prop.paw',
  draw(pen) {
    pen.ellipse(0, 0, 4.6, 4, { fill: C.mouseFur, outline: 2 });
    pen.line([-1.5, -2.2, -1.2, 0.6], { width: 0.9, alpha: 0.6 });
    pen.line([1.3, -2.2, 1.5, 0.6], { width: 0.9, alpha: 0.6 });
  },
};

export const pickaxeParts: PartDef[] = [pickaxe, paw];
