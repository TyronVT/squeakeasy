// The DOM twin of the Pixi raider rig (SPEC §7.4) for the screen backdrops: one inline-SVG mouse in
// 3/4 view facing right, with posable arms, a hand prop slot, swappable faces and headpieces.
// Built from the §7.2 tokens and the §7.3 rules (primitives, one ink outline, eyes set low, stubby
// limbs). Scenes compose several of these and animate them with CSS (see scenes.module.css).
//
// Coordinates: origin = between the feet on the ground, +x = the way the mouse faces, mouse is
// ~64 units tall to the ear tips (UNIT). Arms hang straight down at angle 0; positive angles swing
// the hand forward/up (clockwise when facing left, i.e. "raise toward the facing side"). A prop
// passed as `frontProp`/`backProp` is drawn in hand space: the fist sits at (0, 0), the arm points
// along -y from it, so a tool handle drawn through the origin is gripped by the fist.
import type { ReactElement, ReactNode } from 'react';
import { css } from '@/art/tokens';

export const O = css('outline');
const FUR = css('mouseFur');
const SHADE = css('mouseFurShade');
/** Bandit camp crew: "same rig, darker fur tint" (SPEC §7.4). */
const DARK_FUR = '#bfa992';
const DARK_SHADE = '#9c8670';

export type Headpiece = 'lamp' | 'goggles' | 'pot' | 'bandana' | 'welder' | 'eyeshade' | 'none';
export type Face = 'neutral' | 'determined' | 'shout' | 'happy' | 'focus' | 'worried';

export interface SceneMouseProps {
  /** Feet position in the parent's units. */
  x: number;
  y: number;
  /** 1 = 64 units tall. */
  scale?: number;
  /** Face left instead of right. */
  flip?: boolean;
  headpiece?: Headpiece;
  face?: Face;
  /** Darker bandit tint. */
  dark?: boolean;
  /** Arm angles in degrees (0 = hanging down, 90 = straight forward, 180 = straight up). */
  frontArm?: number;
  backArm?: number;
  /** Drawn in hand space of each arm (fist at 0,0). */
  frontProp?: ReactNode;
  backProp?: ReactNode;
  /** Drawn behind the body in body space (loot sack, cape, quiver...). */
  back?: ReactNode;
  /** Drawn over the body in body space (apron, belt, sash...). */
  over?: ReactNode;
  /** Drawn on top of the head in head space (head centre at 0,0, r 18). Replaces `headpiece`. */
  hat?: ReactNode;
  /** Head tilt in degrees (positive = nod forward). */
  headTilt?: number;
  /** Lean of the whole upper body in degrees (positive = lean forward). */
  lean?: number;
  /** Stance: feet apart for a ready/charging pose. */
  stance?: 'stand' | 'wide' | 'run';
  /** CSS hooks for animation. Each wraps a group whose transform origin (0 0) is its pivot:
   *  root = feet, body = hips, head = neck, arms = shoulders. Set `transform-box: view-box;
   *  transform-origin: 0 0` in CSS (the `pivot` class in scenes.module.css does this). */
  className?: string;
  bodyClass?: string;
  headClass?: string;
  frontArmClass?: string;
  backArmClass?: string;
  tailClass?: string;
}

/** Shoulder positions in body space (body pivot = hips at 0,-8). */
const BACK_SHOULDER = { x: -5, y: -12 };
const FRONT_SHOULDER = { x: 7, y: -11 };
const HEAD = { x: 3, y: -33 };

function Arm({ angle, prop, cls, fur, front }: { angle: number; prop?: ReactNode; cls?: string; fur: string; front: boolean }): ReactElement {
  const s = front ? FRONT_SHOULDER : BACK_SHOULDER;
  return (
    <g transform={`translate(${s.x} ${s.y})`}>
      <g className={cls}>
        <g transform={`rotate(${-angle})`}>
          <path d="M0 0 L0 13" stroke={O} strokeWidth={8} strokeLinecap="round" />
          <path d="M0 0 L0 13" stroke={front ? fur : SHADE} strokeWidth={4} strokeLinecap="round" />
          <g transform="translate(0 15)">
            {prop}
            <circle r={4.2} fill={front ? fur : SHADE} stroke={O} strokeWidth={2.5} />
          </g>
        </g>
      </g>
    </g>
  );
}

function Eye({ x, face }: { x: number; face: Face }): ReactElement {
  if (face === 'happy') {
    return <path d={`M${x - 3.5} 2 q3.5 -5 7 0`} fill="none" stroke={O} strokeWidth={2.4} strokeLinecap="round" />;
  }
  const squint = face === 'focus' || face === 'determined';
  return (
    <g>
      <ellipse cx={x} cy={1} rx={3.5} ry={face === 'shout' || face === 'worried' ? 5 : 4.5} fill={css('eyeWhite')} stroke={O} strokeWidth={1.4} />
      <circle cx={x + 0.9} cy={1.8} r={2.6} fill={css('pupil')} />
      <circle cx={x + 1.7} cy={0.6} r={1} fill={css('eyeWhite')} />
      {squint ? <path d={`M${x - 4.4} ${face === 'focus' ? 0.4 : -1.6} h8.8 v-5.6 h-8.8Z`} fill={FUR} stroke="none" /> : null}
      {squint ? <path d={`M${x - 4} ${face === 'focus' ? 0.4 : -1.6} h8`} stroke={O} strokeWidth={1.6} strokeLinecap="round" /> : null}
    </g>
  );
}

function FaceArt({ face }: { face: Face }): ReactElement {
  return (
    <g>
      {/* cheek blush */}
      <ellipse cx={4} cy={8} rx={3.4} ry={2} fill={css('mouseEar')} opacity={0.55} />
      <Eye x={1} face={face} />
      <Eye x={10.5} face={face} />
      {face === 'determined' || face === 'shout' ? (
        <g stroke={O} strokeWidth={2.2} strokeLinecap="round">
          <path d="M-3 -6.5 L4 -4.5" />
          <path d="M7.5 -4.5 L14 -6.8" />
        </g>
      ) : null}
      {face === 'worried' ? (
        <g stroke={O} strokeWidth={2} strokeLinecap="round">
          <path d="M-2.5 -5 L4 -7" />
          <path d="M7.5 -7 L14 -5" />
        </g>
      ) : null}
      {/* nose + whiskers */}
      <g stroke={O} strokeWidth={0.9} strokeLinecap="round" opacity={0.8}>
        <path d="M17 6 L24 4.5" />
        <path d="M17 7.5 L24 8.5" />
      </g>
      <ellipse cx={17.2} cy={5.6} rx={2.8} ry={2.4} fill={css('mouseNose')} stroke={O} strokeWidth={1.4} />
      {face === 'shout' ? (
        <g>
          <path d="M8.5 9.5 q4 0 7 -1 q0 6 -4 6.5 q-3 0.2 -3 -5.5Z" fill={O} />
          <path d="M10 13.6 q2 -2 4 0" fill={css('mouseNose')} />
        </g>
      ) : face === 'happy' ? (
        <path d="M9 9.5 q3.5 4.5 7 0Z" fill={O} stroke={O} strokeWidth={1.2} strokeLinejoin="round" />
      ) : face === 'worried' ? (
        <path d="M10 12 q2.6 -2 5.2 0" fill="none" stroke={O} strokeWidth={1.6} strokeLinecap="round" />
      ) : face === 'focus' ? (
        <g>
          <path d="M10 10.5 q3 1.2 5.5 -0.4" fill="none" stroke={O} strokeWidth={1.6} strokeLinecap="round" />
          <ellipse cx={14.6} cy={11.6} rx={1.6} ry={1.3} fill={css('mouseNose')} stroke={O} strokeWidth={1} />
        </g>
      ) : (
        <path d="M10 10 q2.8 2 5.6 0" fill="none" stroke={O} strokeWidth={1.6} strokeLinecap="round" />
      )}
    </g>
  );
}

/** Headpieces in head space (head circle r 18 at 0,0, facing right). */
export function HeadpieceArt({ kind }: { kind: Headpiece }): ReactElement | null {
  switch (kind) {
    case 'lamp':
      // Miner dome + lantern disc (leader).
      return (
        <g>
          <path d="M-17 -5 A17.5 15 0 0 1 17.5 -6.5 L20 -4.5 L-19 -3Z" fill={css('soil3')} stroke={O} strokeWidth={2.6} strokeLinejoin="round" />
          <path d="M-12 -11 Q-4 -18 6 -17" fill="none" stroke={css('soil1')} strokeWidth={2.2} strokeLinecap="round" opacity={0.8} />
          <circle cx={8} cy={-14} r={5} fill={css('lantern')} stroke={O} strokeWidth={2.2} />
          <circle cx={9.2} cy={-15.2} r={1.6} fill="#fff" opacity={0.85} />
        </g>
      );
    case 'goggles':
      // Round goggles pushed up on the forehead (scout).
      return (
        <g>
          <path d="M-17 -6 Q0 -13 17 -9" fill="none" stroke={O} strokeWidth={4.5} strokeLinecap="round" />
          <path d="M-17 -6 Q0 -13 17 -9" fill="none" stroke={css('root')} strokeWidth={2} strokeLinecap="round" />
          <circle cx={2} cy={-11} r={5.2} fill={css('trapMetal')} stroke={O} strokeWidth={2.4} />
          <circle cx={12.5} cy={-10} r={5.2} fill={css('trapMetal')} stroke={O} strokeWidth={2.4} />
          <circle cx={2} cy={-11} r={2.8} fill={css('fog')} />
          <circle cx={12.5} cy={-10} r={2.8} fill={css('fog')} />
        </g>
      );
    case 'pot':
      // Cooking-pot helmet, handle sticking out sideways (tank).
      return (
        <g>
          <path d="M14 -10 L28 -13" stroke={O} strokeWidth={6} strokeLinecap="round" />
          <path d="M14 -10 L28 -13" stroke={css('soil3')} strokeWidth={2.6} strokeLinecap="round" />
          <path d="M-16 -3 L-14 -19 Q0 -25 14 -20 L17 -5Z" fill={css('trapMetal')} stroke={O} strokeWidth={2.6} strokeLinejoin="round" />
          <path d="M-18 -4 L19 -5.5" stroke={O} strokeWidth={4.5} strokeLinecap="round" />
          <path d="M-18 -4 L19 -5.5" stroke="#c4cbd2" strokeWidth={1.8} strokeLinecap="round" />
          <path d="M-9 -18 L-8 -9" stroke="#c4cbd2" strokeWidth={2} strokeLinecap="round" opacity={0.8} />
        </g>
      );
    case 'bandana':
      // Bandit-blue bandana knotted at the back.
      return (
        <g>
          <path d="M-18 -2 Q-16 -18 2 -18 Q16 -18 18 -4 Q0 -9 -18 -2Z" fill={css('bandit')} stroke={O} strokeWidth={2.4} strokeLinejoin="round" />
          <path d="M-17 -5 L-25 -1 L-22 4 Z M-17 -5 L-24 -10 L-27 -5Z" fill={css('bandit')} stroke={O} strokeWidth={2} strokeLinejoin="round" />
          <circle cx={-2} cy={-12} r={1.3} fill={css('uiPaper')} />
          <circle cx={7} cy={-13} r={1.3} fill={css('uiPaper')} />
        </g>
      );
    case 'welder':
      // Leather headband + flip-up welding goggles (workshop smith).
      return (
        <g>
          <path d="M-17 -7 Q0 -14 17 -10" fill="none" stroke={O} strokeWidth={5} strokeLinecap="round" />
          <path d="M-17 -7 Q0 -14 17 -10" fill="none" stroke={css('root')} strokeWidth={2.4} strokeLinecap="round" />
          <rect x={-1} y={-20} width={8} height={8} rx={2.5} fill={css('outline')} stroke={O} strokeWidth={2} transform="rotate(-8)" />
          <rect x={9} y={-20} width={8} height={8} rx={2.5} fill={css('outline')} stroke={O} strokeWidth={2} transform="rotate(-8)" />
          <path d="M1 -17 l3 -1" stroke={css('lantern')} strokeWidth={1.4} strokeLinecap="round" opacity={0.9} />
          <path d="M11 -18.5 l3 -1" stroke={css('lantern')} strokeWidth={1.4} strokeLinecap="round" opacity={0.9} />
        </g>
      );
    case 'eyeshade':
      // Clerk's visor with a strap (ledger).
      return (
        <g>
          <path d="M-17 -7 Q-2 -14 14 -11" fill="none" stroke={O} strokeWidth={4} strokeLinecap="round" />
          <path d="M-17 -7 Q-2 -14 14 -11" fill="none" stroke={css('soil3')} strokeWidth={1.8} strokeLinecap="round" />
          <path d="M4 -14 Q16 -15 26 -9 Q16 -6.5 6 -8Z" fill={css('cipher')} fillOpacity={0.75} stroke={O} strokeWidth={2.2} strokeLinejoin="round" />
        </g>
      );
    default:
      return null;
  }
}

function Tail({ cls }: { cls?: string }): ReactElement {
  const d = 'M-12 -8 C-24 -6 -30 -16 -26 -24 S-14 -28 -16 -20';
  return (
    <g className={cls}>
      <path d={d} fill="none" stroke={O} strokeWidth={4.5} strokeLinecap="round" />
      <path d={d} fill="none" stroke={css('mouseEar')} strokeWidth={2} strokeLinecap="round" />
    </g>
  );
}

function Feet({ stance, shade }: { stance: 'stand' | 'wide' | 'run'; shade: string }): ReactElement {
  const [b, f] = stance === 'wide' ? [-11, 12] : stance === 'run' ? [-13, 13] : [-6, 8];
  return (
    <g>
      <ellipse cx={b} cy={-3} rx={6} ry={3.5} fill={shade} stroke={O} strokeWidth={2.5} transform={stance === 'run' ? `rotate(-18 ${b} -3)` : undefined} />
      <ellipse cx={f} cy={-3} rx={6} ry={3.5} fill={shade} stroke={O} strokeWidth={2.5} transform={stance === 'run' ? `rotate(10 ${f} -3)` : undefined} />
    </g>
  );
}

/** One posable mouse. See the file header for coordinates and animation hooks. */
export function SceneMouse({
  x,
  y,
  scale = 1,
  flip = false,
  headpiece = 'none',
  face = 'neutral',
  dark = false,
  frontArm = 10,
  backArm = -10,
  frontProp,
  backProp,
  back,
  over,
  hat,
  headTilt = 0,
  lean = 0,
  stance = 'stand',
  className,
  bodyClass,
  headClass,
  frontArmClass,
  backArmClass,
  tailClass,
}: SceneMouseProps): ReactElement {
  const fur = dark ? DARK_FUR : FUR;
  const shade = dark ? DARK_SHADE : SHADE;
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -scale : scale} ${scale})`}>
      <g className={className}>
        {/* ground shadow */}
        <ellipse cx={1} cy={0} rx={20} ry={3.6} fill={O} opacity={0.28} />
        <Feet stance={stance} shade={shade} />
        <g transform="translate(0 -8)">
          <g className={bodyClass}>
            <g transform={`rotate(${lean})`}>
              <Tail cls={tailClass} />
              {back}
              <Arm angle={backArm} prop={backProp} cls={backArmClass} fur={fur} front={false} />
              {/* body capsule (26 x 24) + belly */}
              <rect x={-12} y={-24} width={25} height={26} rx={12} fill={fur} stroke={O} strokeWidth={3} />
              <ellipse cx={3} cy={-9} rx={7} ry={7.5} fill={shade} />
              {over}
              <g transform={`translate(${HEAD.x} ${HEAD.y})`}>
                <g className={headClass}>
                  <g transform={`rotate(${headTilt})`}>
                    {/* ears (back ear first) */}
                    <circle cx={-11} cy={-12} r={9} fill={fur} stroke={O} strokeWidth={3} />
                    <circle cx={-11} cy={-12} r={5} fill={css('mouseEar')} />
                    <circle cx={8} cy={-15} r={9} fill={fur} stroke={O} strokeWidth={3} />
                    <circle cx={8} cy={-15} r={5} fill={css('mouseEar')} />
                    <circle r={18} fill={fur} stroke={O} strokeWidth={3} />
                    {/* snout bump toward the facing side */}
                    <ellipse cx={12} cy={6} rx={8} ry={6.5} fill={fur} />
                    <path d="M17.4 0.5 Q21 6 15 12" fill="none" stroke={O} strokeWidth={3} strokeLinecap="round" />
                    <FaceArt face={face} />
                    {hat ?? <HeadpieceArt kind={headpiece} />}
                  </g>
                </g>
              </g>
              <Arm angle={frontArm} prop={frontProp} cls={frontArmClass} fur={fur} front />
            </g>
          </g>
        </g>
      </g>
    </g>
  );
}

/* ---------- shared props (hand space: fist at 0,0, arm runs toward -y) ---------- */

/** Pickaxe held by the haft; head at the far end (+y). */
export function Pickaxe({ length = 30 }: { length?: number }): ReactElement {
  return (
    <g>
      <path d={`M0 -6 L0 ${length}`} stroke={O} strokeWidth={6} strokeLinecap="round" />
      <path d={`M0 -6 L0 ${length}`} stroke={css('root')} strokeWidth={2.8} strokeLinecap="round" />
      <path d={`M-13 ${length - 6} Q0 ${length + 4} 13 ${length - 6}`} fill="none" stroke={O} strokeWidth={7} strokeLinecap="round" />
      <path d={`M-13 ${length - 6} Q0 ${length + 4} 13 ${length - 6}`} fill="none" stroke={css('trapMetal')} strokeWidth={3.4} strokeLinecap="round" />
    </g>
  );
}

/** Mallet / smith's hammer, head at the far end. */
export function Hammer({ length = 24 }: { length?: number }): ReactElement {
  return (
    <g>
      <path d={`M0 -5 L0 ${length}`} stroke={O} strokeWidth={6} strokeLinecap="round" />
      <path d={`M0 -5 L0 ${length}`} stroke={css('root')} strokeWidth={2.8} strokeLinecap="round" />
      <rect x={-9} y={length - 4} width={18} height={11} rx={2.5} fill={css('trapMetal')} stroke={O} strokeWidth={2.6} />
      <path d={`M-6 ${length - 1} h12`} stroke="#c4cbd2" strokeWidth={1.8} strokeLinecap="round" />
    </g>
  );
}

/** A hand lantern hanging from the fist. */
export function Lantern(): ReactElement {
  return (
    <g>
      <path d="M0 0 L0 6" stroke={O} strokeWidth={2} />
      <circle cx={0} cy={13} r={9} fill={css('lantern')} opacity={0.35} />
      <rect x={-5} y={6} width={10} height={13} rx={3} fill={css('lantern')} stroke={O} strokeWidth={2.4} />
      <path d="M-5 10 h10 M-5 15 h10" stroke={O} strokeWidth={1.4} />
    </g>
  );
}
