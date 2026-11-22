// Replay and route parts (SPEC §9.3): the "safe" mark a walked empty cell shows once revealed,
// and the ghost paw print the route picker lays on picked cells.
// Runtime-pure: only type imports from Pixi.
import type { PartDef } from '../ArtKit';
import type { Pen } from '../pen';
import { C } from '../tokens';

/** Safe mark geometry at UNIT 64. Origin = the mark's centre (park it above a lane floor). */
export const SAFE_MARK = { r: 15, stroke: 5.2 } as const;

/** Check-mark polyline inside the safe disc. */
export const SAFE_CHECK: readonly number[] = [-7, 0.5, -2.2, 5.6, 7.4, -5.6];

/** Paper disc with a `good` green check: "this cell was clear" (SPEC §9.3 true icon). */
function drawSafe(pen: Pen): void {
  const { r, stroke } = SAFE_MARK;
  pen.circle(0, 0, r, { fill: C.uiPaper, outline: 2.6 });
  pen.circle(0, 0, r - 3.6, { outline: 1.6, outlineColor: C.good });
  // Dark under-stroke so the check reads on the paper and on the soil alike.
  pen.line([...SAFE_CHECK], { width: stroke + 2.6, color: C.outline });
  pen.line([...SAFE_CHECK], { width: stroke, color: C.good });
  pen.dot(-6.5, -7, 1.6, C.eyeWhite, 0.9);
}

/**
 * Route-mode ghost paw print (SPEC §8.3), toes up (−y), about 20 × 22 units, full ink: the board
 * fades the whole trail. Sized for a sealed cell; `decal.footprint` is the tiny soil decal.
 */
function drawRoutePaw(pen: Pen): void {
  const ink = { color: C.outline, alpha: 1 };
  pen.ellipse(0, 4, 7.2, 6.2, { fill: ink, outline: 0, rigid: true });
  for (const [x, y] of [
    [-7.4, -4.6],
    [-2.6, -9],
    [2.6, -9],
    [7.4, -4.6],
  ] as const) {
    pen.ellipse(x, y, 2.5, 3.1, { fill: ink, outline: 0, rigid: true });
  }
}

export const replayParts: PartDef[] = [
  { key: 'replay.safe', draw: drawSafe },
  { key: 'route.paw', boil: false, pad: 2, draw: drawRoutePaw },
];
