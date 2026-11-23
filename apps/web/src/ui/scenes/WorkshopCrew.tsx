// Workshop crew (the /upgrades backdrop): the mice forging the upgrades. Bottom-left, a smith in a
// welder headband and leather apron hammers a red-hot cog blank on an anvil (sparks on every
// strike) under a tool rack; on the right a hauler hauls a rope over a pulley, lifting a finished
// cog with a cheering apprentice riding it. Lives in the screen gutters and bottom corners because the menu panel
// covers the middle (and a dim + blur scrim covers everything).
//
// Each side is one SVG, 240 units tall = the full backdrop height, so the mice scale with the
// viewport height (mice ~30vh tall). Motion is CSS only (workshopCrew.module.css); the
// un-animated pose is the moment of impact, so reduced motion still shows a composed frame.
import type { ReactElement } from 'react';
import { css } from '@/art/tokens';
import { Hammer, O, SceneMouse } from './SceneMouse';
import scenes from './scenes.module.css';
import styles from './workshopCrew.module.css';

const p = scenes.pivot;
/** Every animated group also carries `a`, so low power can stop them all in one rule. */
const a = styles.a;
/** Crew scale: 1 = 64 of the stage's 240 units (~27vh); a bit larger so they read through the blur. */
const K = 1.12;
const cx = (...c: (string | undefined | false)[]) => c.filter(Boolean).join(' ');

/** Leather smith's apron over the body capsule (body space: hips at 0,0, body -24..2). */
function Apron(): ReactElement {
  return (
    <g>
      {/* neck strap */}
      <path d="M-3 -23 Q3 -28 9 -22" fill="none" stroke={O} strokeWidth={3.4} strokeLinecap="round" />
      <path d="M-3 -23 Q3 -28 9 -22" fill="none" stroke={css('soil3')} strokeWidth={1.4} strokeLinecap="round" />
      <path d="M-4 -21 L11 -21 L14 3 Q4 6 -6 3Z" fill={css('soil3')} stroke={O} strokeWidth={2.6} strokeLinejoin="round" />
      {/* waist tie + pocket + scorch */}
      <path d="M-11 -9 L13 -9" stroke={O} strokeWidth={2.4} strokeLinecap="round" />
      <rect x={0} y={-6} width={9} height={6} rx={1.5} fill="none" stroke={css('soil2')} strokeWidth={1.4} />
      <path d="M-1 -18 L8 -18" stroke={css('soil2')} strokeWidth={1.4} strokeLinecap="round" />
    </g>
  );
}

/** Tongs in hand space: two long jaws ending in a small grip. */
function Tongs({ length }: { length: number }): ReactElement {
  return (
    <g>
      <path d={`M-1 -3 L-1.5 ${length} M1 -3 L1.6 ${length}`} stroke={O} strokeWidth={3.4} strokeLinecap="round" />
      <path d={`M-1 -3 L-1.5 ${length} M1 -3 L1.6 ${length}`} stroke={css('trapMetal')} strokeWidth={1.2} strokeLinecap="round" />
    </g>
  );
}

/** Cog outline (same construction as the backdrop cogs; local copy to avoid an import cycle). */
function gearPath(teeth: number, r1: number, r2: number, r0: number): string {
  const step = (Math.PI * 2) / teeth;
  const at = (r: number, t: number) => `${(Math.cos(t) * r).toFixed(2)} ${(Math.sin(t) * r).toFixed(2)}`;
  const pts: string[] = [];
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    pts.push(at(r1, a), at(r2, a + step * 0.18), at(r2, a + step * 0.48), at(r1, a + step * 0.66));
  }
  return `M${pts.join(' L')} Z M${r0} 0 A${r0} ${r0} 0 1 0 ${-r0} 0 A${r0} ${r0} 0 1 0 ${r0} 0 Z`;
}

/** A small cog shape (no hub dots) for the hot blank and the hoisted part. */
function SmallCog({ r, teeth, fill, hub }: { r: number; teeth: number; fill: string; hub?: string }): ReactElement {
  return (
    <g>
      <path d={gearPath(teeth, r * 0.8, r, r * 0.3)} fill={fill} fillRule="evenodd" stroke={O} strokeWidth={2.4} strokeLinejoin="round" />
      {hub ? <circle r={r * 0.55} fill="none" stroke={hub} strokeWidth={1.4} opacity={0.8} /> : null}
    </g>
  );
}

/** Anvil, feet-centre at (0,0): face 32 wide, horn to the right. */
function Anvil(): ReactElement {
  return (
    <g>
      <ellipse cx={2} cy={0} rx={24} ry={3.4} fill={O} opacity={0.3} />
      <path
        d="M-14 0 L-10 -5 L-6 -6 L-6 -9 L-15 -12 L-16 -16 L10 -16 Q22 -16 28 -13 Q18 -11 12 -10 L8 -9 L8 -6 L12 -5 L16 0Z"
        fill={css('bedrock')}
        stroke={O}
        strokeWidth={2.6}
        strokeLinejoin="round"
      />
      <path d="M-14 -15 L10 -15 Q19 -15 24 -13.4" fill="none" stroke={css('trapMetal')} strokeWidth={1.6} strokeLinecap="round" />
    </g>
  );
}

/** Spanner in hand space: handle through the fist, open jaw at the far end. */
function Spanner({ length = 17 }: { length?: number }): ReactElement {
  const metal = css('trapMetal');
  const L = length;
  return (
    <g>
      <path d={`M0 -4 L0 ${L}`} stroke={O} strokeWidth={5.4} strokeLinecap="round" />
      <path d={`M0 -4 L0 ${L}`} stroke={metal} strokeWidth={2.4} strokeLinecap="round" />
      <path d={`M-5 ${L} a5.5 5.5 0 1 0 10 0 l-2.6 2.6 h-4.8Z`} fill={metal} stroke={O} strokeWidth={2.2} strokeLinejoin="round" />
    </g>
  );
}

/** Apprentice's knit cap (head space, head r 18). */
function Cap(): ReactElement {
  return (
    <g>
      <path d="M-17 -6 Q-15 -22 2 -22 Q17 -22 18 -7 Z" fill={css('soil1')} stroke={O} strokeWidth={2.6} strokeLinejoin="round" />
      <path d="M-18 -6 Q0 -11 19 -7" fill="none" stroke={O} strokeWidth={5} strokeLinecap="round" />
      <path d="M-18 -6 Q0 -11 19 -7" fill="none" stroke={css('root')} strokeWidth={2.4} strokeLinecap="round" />
      <circle cx={-2} cy={-23} r={4} fill={css('uiPaper')} stroke={O} strokeWidth={2.2} />
    </g>
  );
}

/** Quench bucket with a lip of water. */
function Bucket(): ReactElement {
  return (
    <g>
      <ellipse cx={0} cy={0} rx={10} ry={2.4} fill={O} opacity={0.3} />
      <path d="M-8 -13 L8 -13 L6.5 0 L-6.5 0Z" fill={css('root')} stroke={O} strokeWidth={2.4} strokeLinejoin="round" />
      <path d="M-7.6 -9 L7.6 -9 M-6.8 -4 L6.8 -4" stroke={O} strokeWidth={1.6} />
      <ellipse cx={0} cy={-13} rx={8} ry={2} fill={css('fog')} stroke={O} strokeWidth={2} />
    </g>
  );
}

/** Pegboard with hanging tools (top-left at 0,0, 40 x 30). */
function ToolRack(): ReactElement {
  const metal = css('trapMetal');
  const wood = css('root');
  return (
    <g>
      <rect x={0} y={0} width={42} height={30} rx={3} fill={css('soil2')} stroke={O} strokeWidth={2.4} />
      {[0, 1, 2, 3].map((i) => (
        <circle key={i} cx={7 + i * 9.5} cy={4.5} r={1.1} fill={O} />
      ))}
      {/* wrench */}
      <path d="M7 5 L7 24" stroke={O} strokeWidth={4.4} strokeLinecap="round" />
      <path d="M7 5 L7 24" stroke={metal} strokeWidth={2} strokeLinecap="round" />
      <path d="M3.6 24 a3.6 3.6 0 1 0 6.8 0 l-2 1.8 h-2.8Z" fill={metal} stroke={O} strokeWidth={1.6} strokeLinejoin="round" />
      {/* saw */}
      <path d="M14 7 L24 7 L24 22 Q19 25 14 22Z" fill={metal} stroke={O} strokeWidth={1.8} strokeLinejoin="round" />
      <rect x={14.5} y={3.5} width={9} height={5} rx={2} fill={wood} stroke={O} strokeWidth={1.6} />
      {/* mallet */}
      <path d="M35.5 6 L35.5 25" stroke={O} strokeWidth={4} strokeLinecap="round" />
      <path d="M35.5 6 L35.5 25" stroke={wood} strokeWidth={1.8} strokeLinecap="round" />
      <rect x={29.5} y={4} width={12} height={7} rx={2} fill={css('soil1')} stroke={O} strokeWidth={1.8} />
      {/* pliers */}
      <path d="M27 6 L25.5 22 M29 6 L30.5 22" stroke={O} strokeWidth={2.6} strokeLinecap="round" />
    </g>
  );
}

/** Sparks around the strike point (origin). Base = mid-burst so the frozen frame reads. */
function Sparks(): ReactElement {
  const rays: [number, number, number][] = [
    [-150, 13, 1.6],
    [-120, 16, 1.3],
    [-95, 14, 1.8],
    [-70, 17, 1.4],
    [-45, 14, 1.7],
    [-20, 11, 1.3],
    [-165, 9, 1.2],
  ];
  return (
    <g>
      <g className={cx(styles.flash, a, p)}>
        <circle r={7} fill={css('lantern')} opacity={0.55} />
        <circle r={3.2} fill="#fff" opacity={0.9} />
      </g>
      <g className={cx(styles.sparks, a, p)}>
        {rays.map(([deg, d, w], i) => {
          const a = (deg * Math.PI) / 180;
          const x = Math.cos(a) * d;
          const y = Math.sin(a) * d;
          return (
            <path
              key={i}
              d={`M${(x * 0.6).toFixed(2)} ${(y * 0.6).toFixed(2)} L${x.toFixed(2)} ${y.toFixed(2)}`}
              stroke={i % 2 ? css('trapOrange') : css('lantern')}
              strokeWidth={w}
              strokeLinecap="round"
            />
          );
        })}
      </g>
    </g>
  );
}

/** Bottom-left: smith at the anvil, tool rack on the wall behind. */
function Smith(): ReactElement {
  return (
    <svg className={cx(scenes.stage, styles.left)} viewBox="0 0 120 240" aria-hidden focusable={false}>
      <g transform={`matrix(${K} 0 0 ${K} 0 ${236 * (1 - K)})`}>
        <g transform="translate(4 126)">
          <ToolRack />
        </g>
        {/* forge light pooled on the floor */}
        <ellipse className={cx(styles.pool, a)} cx={62} cy={236} rx={46} ry={6} fill={css('trapOrange')} opacity={0.22} />
        <g transform="translate(96 236)">
          <Bucket />
        </g>
        <g transform="translate(62 236)">
          <Anvil />
        </g>
        {/* the red-hot cog blank on the anvil face */}
        <g transform="translate(60 217)">
          <g className={cx(styles.glow, a, p)}>
            <ellipse rx={18} ry={9} fill={css('trapOrange')} opacity={0.35} />
            <ellipse rx={11} ry={5} fill={css('lantern')} opacity={0.45} />
          </g>
          <g transform="scale(1 0.5)">
            <SmallCog r={8} teeth={8} fill={css('trapOrange')} hub={css('lantern')} />
          </g>
        </g>
        <SceneMouse
          x={18}
          y={236}
          headpiece="welder"
          face="focus"
          lean={10}
          stance="wide"
          frontArm={109}
          frontProp={<Hammer length={23} />}
          backArm={93}
          backProp={<Tongs length={25} />}
          over={<Apron />}
          bodyClass={cx(styles.smithBody, a, p)}
          headClass={cx(styles.smithHead, a, p)}
          frontArmClass={cx(styles.hammerArm, a, p)}
          tailClass={cx(styles.tail, a, p)}
        />
        <g transform="translate(64 213)">
          <Sparks />
        </g>
      </g>
    </svg>
  );
}

/** A rope line (ink + hemp), any path. */
function Rope({ d }: { d: string }): ReactElement {
  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} stroke={O} strokeWidth={3.2} />
      <path d={d} stroke={css('pebble')} strokeWidth={1.3} />
    </g>
  );
}

/** Right: a hauler pulling a rope over a pulley, hoisting a finished cog out of the forge. The haul
 *  rope is static and vertical; the front fist slides along it (its arc stays within ~1 unit). */
function Hauler(): ReactElement {
  const ropeX = 47; // haul rope; pulley centre is ropeX + 7, the load hangs at ropeX + 14
  return (
    <svg className={cx(scenes.stage, styles.right)} viewBox="0 0 90 240" aria-hidden focusable={false}>
      {/* beam out of the right wall, bracket and pulley */}
      <path d="M36 12 L96 12" stroke={O} strokeWidth={9} strokeLinecap="round" />
      <path d="M36 12 L96 12" stroke={css('root')} strokeWidth={5} strokeLinecap="round" />
      <path d="M38.5 10.5 L46 10.5" stroke={css('soil1')} strokeWidth={1.4} strokeLinecap="round" />
      <path d={`M${ropeX + 7} 15 L${ropeX + 7} 24`} stroke={O} strokeWidth={3} />
      {/* load rope + hoisted cog */}
      <g className={cx(styles.load, a, p)}>
        <Rope d={`M${ropeX + 14} 26 L${ropeX + 14} 96`} />
        <g transform={`translate(${ropeX + 14} 96)`}>
          <g className={cx(styles.loadSwing, a, p)}>
            <circle r={2.8} fill="none" stroke={O} strokeWidth={2.2} />
            <path d="M0 2.5 L0 5" stroke={O} strokeWidth={2.4} />
            <g transform="translate(0 18)">
              <SmallCog r={14} teeth={10} fill={css('trapMetal')} hub={css('fog')} />
            </g>
            {/* apprentice riding the part up, one fist on the hook, waving a spanner */}
            <SceneMouse
              x={12.5}
              y={11.5}
              scale={0.55}
              flip
              face="happy"
              hat={<Cap />}
              frontArm={98}
              backArm={116}
              backProp={<Spanner length={26} />}
              backArmClass={cx(styles.wave, a, p)}
              headClass={cx(styles.riderHead, a, p)}
              tailClass={cx(styles.tail, a, p)}
            />
          </g>
        </g>
      </g>
      {/* haul rope down to a coil on the floor */}
      <Rope d={`M${ropeX} 26 L${ropeX} 228 Q${ropeX} 234 ${ropeX - 6} 234`} />
      <g transform={`translate(${ropeX - 8} 233)`}>
        <ellipse cx={0} cy={1.5} rx={11} ry={2.6} fill={O} opacity={0.3} />
        <ellipse cx={0} cy={0} rx={9} ry={3.2} fill="none" stroke={O} strokeWidth={3.2} />
        <ellipse cx={0} cy={0} rx={9} ry={3.2} fill="none" stroke={css('pebble')} strokeWidth={1.3} />
        <ellipse cx={0.5} cy={-2.4} rx={7} ry={2.6} fill="none" stroke={O} strokeWidth={3.2} />
        <ellipse cx={0.5} cy={-2.4} rx={7} ry={2.6} fill="none" stroke={css('pebble')} strokeWidth={1.3} />
      </g>
      <circle cx={ropeX + 7} cy={26} r={7.5} fill={css('root')} stroke={O} strokeWidth={2.4} />
      <circle cx={ropeX + 7} cy={26} r={4.2} fill="none" stroke={css('soil3')} strokeWidth={1.2} />
      <circle cx={ropeX + 7} cy={26} r={1.8} fill={O} />
      <SceneMouse
        x={ropeX + 19 * K}
        y={236}
        scale={K}
        flip
        headpiece="goggles"
        face="determined"
        lean={-12}
        stance="wide"
        frontArm={90}
        backArm={95}
        bodyClass={cx(styles.haulerBody, a, p)}
        headClass={cx(styles.haulerHead, a, p)}
        frontArmClass={cx(styles.pullFront, a, p)}
        backArmClass={cx(styles.pullBack, a, p)}
        tailClass={cx(styles.tail, a, p)}
      />
    </svg>
  );
}

export function WorkshopCrew(): ReactElement {
  return (
    <>
      <Smith />
      <Hauler />
    </>
  );
}
