// The /log backdrop crew: ledger clerks recording and sealing the chain (MenuBackdrop kind="ledger").
// Left corner: a clerk in an eyeshade perched on a tall stool at a slanted desk, scratching the next
// entry into a long ledger scroll that spills off the desk and runs along the floor, with an auditor
// peering at it through a magnifier. Right corner: a sealer standing on the last sealed block,
// slamming a teal padlock stamp onto the next one, the sealed blocks chained in a row behind him.
// Both crews face the screen edges so the action stays in the gutters beside the menu panel; the
// scroll and the block chain run along the floor under it. CSS-only loops (ledgerCrew.module.css);
// the static first frame is the composed pose (reduced motion), low power stops the loops.
import type { ReactElement, ReactNode } from 'react';
import { css } from '@/art/tokens';
import { O, SceneMouse } from './SceneMouse';
import sc from './scenes.module.css';
import s from './ledgerCrew.module.css';

const INK = css('outline');
const PAPER = css('uiPaper');
const PAPER_SHADE = css('sky');
const TEAL = css('cipher');
const FOG = css('fog');
const WOOD = css('soil2');
const WOOD_LIGHT = css('soil1');
const WOOD_DARK = css('soil3');
const METAL = css('trapMetal');

/** Fist position in the mouse's local space (feet at 0,0, facing +x) for an arm angle (SceneMouse rig). */
function fist(angle: number, front = true): { x: number; y: number } {
  const sh = front ? { x: 7, y: -19 } : { x: -5, y: -20 };
  const a = (angle * Math.PI) / 180;
  return { x: sh.x + 15 * Math.sin(a), y: sh.y + 15 * Math.cos(a) };
}

const cx = (n: number) => n.toFixed(2);

/* ---------------- shared bits ---------------- */

/** Small padlock glyph centred on (x, y), ~`size` units tall. */
function Lock({ x, y, size = 8, body = FOG }: { x: number; y: number; size?: number; body?: string }): ReactElement {
  const k = size / 8;
  return (
    <g transform={`translate(${cx(x)} ${cx(y)}) scale(${k})`}>
      <path d="M-2.4 -0.6 V-2.6 a2.4 2.4 0 0 1 4.8 0 V-0.6" fill="none" stroke={INK} strokeWidth={1.7} strokeLinecap="round" />
      <rect x={-3.6} y={-1} width={7.2} height={5.4} rx={1.4} fill={body} stroke={INK} strokeWidth={1.3} />
      <circle cx={0} cy={1.5} r={0.9} fill={INK} />
    </g>
  );
}

/** A round teal seal with a padlock, centred on (x, y). */
function Seal({ x, y, r = 7, className }: { x: number; y: number; r?: number; className?: string }): ReactElement {
  return (
    <g className={className}>
      <circle cx={x} cy={y} r={r} fill={TEAL} stroke={INK} strokeWidth={2.2} />
      <circle cx={x} cy={y} r={r - 2.2} fill="none" stroke={FOG} strokeWidth={1.1} strokeDasharray="1.6 1.4" opacity={0.85} />
      <Lock x={x} y={y + 0.4} size={r * 1.05} />
    </g>
  );
}

const BW = 26; // block width
const BH = 24; // block height
const DX = 5; // 3/4 depth offset
const DY = -6;

/** A chain block: a wooden crate bound in teal cipher bands, 3/4 view (front + right side + top). */
function Block({ x, y = 0, seal = true, sealClass }: { x: number; y?: number; seal?: boolean; sealClass?: string }): ReactElement {
  const t = y - BH;
  return (
    <g>
      <path
        d={`M${x} ${t} L${x + DX} ${t + DY} H${x + BW + DX} V${y + DY} L${x + BW} ${y} H${x}Z`}
        fill={WOOD_DARK}
        stroke={INK}
        strokeWidth={2.6}
        strokeLinejoin="round"
      />
      <path d={`M${x} ${t} L${x + DX} ${t + DY} H${x + BW + DX} L${x + BW} ${t}Z`} fill={WOOD_LIGHT} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
      <rect x={x} y={t} width={BW} height={BH} rx={1.5} fill={WOOD} stroke={INK} strokeWidth={2.6} />
      {/* planks */}
      <path d={`M${x + 2} ${t + 8} H${x + BW - 2} M${x + 2} ${t + 16} H${x + BW - 2}`} stroke={WOOD_DARK} strokeWidth={1.4} strokeLinecap="round" opacity={0.8} />
      {/* cipher bands */}
      <path d={`M${x + 4} ${t} V${y} M${x + BW - 4} ${t} V${y}`} stroke={INK} strokeWidth={4.2} />
      <path d={`M${x + 4} ${t + 1.3} V${y - 1.3} M${x + BW - 4} ${t + 1.3} V${y - 1.3}`} stroke={TEAL} strokeWidth={2} />
      <path d={`M${x + 4} ${t} L${x + 4 + DX} ${t + DY} M${x + BW - 4} ${t} L${x + BW - 4 + DX} ${t + DY}`} stroke={TEAL} strokeWidth={1.6} opacity={0.8} />
      {seal ? <Seal x={x + BW / 2} y={t + BH / 2} r={7} className={sealClass} /> : null}
    </g>
  );
}

/** Chain links strung horizontally from x1 to x2 at height y. */
function Chain({ x1, x2, y, sag = 3 }: { x1: number; x2: number; y: number; sag?: number }): ReactElement {
  const n = Math.max(2, Math.round((x2 - x1) / 6.5));
  const links: ReactNode[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const lx = x1 + (x2 - x1) * t;
    const ly = y + sag * 4 * t * (1 - t);
    const flat = i % 2 === 0;
    links.push(
      <g key={i}>
        <ellipse cx={lx} cy={ly} rx={flat ? 4.4 : 3.6} ry={flat ? 2.7 : 1.3} fill="none" stroke={INK} strokeWidth={3.6} />
        <ellipse cx={lx} cy={ly} rx={flat ? 4.4 : 3.6} ry={flat ? 2.7 : 1.3} fill="none" stroke={METAL} strokeWidth={1.5} />
      </g>,
    );
  }
  return <g>{links}</g>;
}

/* ---------------- left: the clerk's desk ---------------- */

const CLERK = { x: 70, y: -30, arm: 62 };
const SEAT_Y = CLERK.y;
/** Quill nib offset from the clerk's fist (local, facing +x). */
const NIB = { x: -3, y: 6 };
const clerkFist = fist(CLERK.arm);
/** Nib in world space (the clerk is flipped: local +x = world -x). */
const NIB_W = { x: CLERK.x - (clerkFist.x + NIB.x), y: CLERK.y + clerkFist.y + NIB.y };
const DESK_TILT = 18;

/** Map desk-frame coords (x along the slanted top, toward the clerk; y across it) to world. */
function desk(x: number, y: number): string {
  const a = (DESK_TILT * Math.PI) / 180;
  return `${cx(NIB_W.x + x * Math.cos(a) - y * Math.sin(a))} ${cx(NIB_W.y + x * Math.sin(a) + y * Math.cos(a))}`;
}

/** Big goose quill in local orientation (fist at 0,0): nib just below the fist, plume up and forward. */
const QUILL_TILT = (Math.atan2(-NIB.x, NIB.y) * 180) / Math.PI;
function Quill(): ReactElement {
  return (
    <g transform={`rotate(${CLERK.arm})`}>
      <g transform={`translate(${NIB.x} ${NIB.y}) rotate(${cx(QUILL_TILT)})`}>
        {/* drawn upright: nib at 0,0, plume toward -y */}
        <path d="M0.5 -14 C-7 -24 -8 -40 -1 -54 C7 -44 8 -28 1.5 -14 Z" fill={PAPER} stroke={INK} strokeWidth={2.4} strokeLinejoin="round" />
        <path d="M-1 -24 l-4.4 -2.6 M-1 -33 l-5 -2.8 M-0.6 -42 l-4 -3 M1.6 -28 l4 -2.6 M1.6 -38 l3.6 -2.8" stroke={PAPER_SHADE} strokeWidth={1.5} strokeLinecap="round" />
        <path d="M0 0 L0.6 -52" stroke={INK} strokeWidth={3.2} strokeLinecap="round" />
        <path d="M0.1 -3 L0.6 -50" stroke={WOOD_LIGHT} strokeWidth={1.1} strokeLinecap="round" opacity={0.9} />
        <path d="M0 0 L0.2 -4.6" stroke={TEAL} strokeWidth={2.4} strokeLinecap="round" />
      </g>
    </g>
  );
}

/** One row of entries on the page/scroll: ink dashes with teal padlock ticks. */
function Entries({ x, y, len, seed }: { x: number; y: number; len: number; seed: number }): ReactElement {
  const parts: ReactNode[] = [];
  let at = x;
  let i = seed;
  while (at < x + len - 3) {
    const w = 3 + ((i * 7) % 5);
    const end = Math.min(at + w, x + len);
    parts.push(<path key={`d${i}`} d={`M${cx(at)} ${y} H${cx(end)}`} stroke={INK} strokeWidth={1.8} strokeLinecap="round" opacity={0.75} />);
    at = end + 2.4;
    if (i % 3 === 1 && at < x + len - 4) {
      parts.push(<rect key={`l${i}`} x={at} y={y - 1.6} width={3.2} height={3.2} rx={0.8} fill={TEAL} stroke={INK} strokeWidth={0.9} />);
      at += 5.6;
    }
    i += 1;
  }
  return <g>{parts}</g>;
}

function HangingLamp({ x, top, y }: { x: number; top: number; y: number }): ReactElement {
  return (
    <g transform={`translate(${x} ${top})`}>
      <g className={`${sc.pivot} ${s.lamp}`}>
        <circle cx={0} cy={y - top + 12} r={60} fill={css('lantern')} opacity={0.06} />
        <circle cx={0} cy={y - top + 12} r={30} fill={css('lantern')} opacity={0.12} />
        <circle cx={0} cy={y - top + 12} r={17} fill={css('lantern')} opacity={0.2} />
        <path d={`M0 0 V${y - top}`} stroke={INK} strokeWidth={2.2} strokeDasharray="3.2 1.6" />
        <path d={`M-7 ${y - top + 4} Q0 ${y - top - 4} 7 ${y - top + 4}Z`} fill={WOOD_DARK} stroke={INK} strokeWidth={2.2} strokeLinejoin="round" />
        <rect x={-6} y={y - top + 4} width={12} height={15} rx={3.5} fill={css('lantern')} stroke={INK} strokeWidth={2.4} />
        <path d={`M-6 ${y - top + 9.5} h12 M-6 ${y - top + 14} h12`} stroke={INK} strokeWidth={1.3} />
        <rect x={-3.5} y={y - top + 19} width={7} height={3} rx={1.2} fill={WOOD_DARK} stroke={INK} strokeWidth={1.8} />
      </g>
    </g>
  );
}

/** Magnifying glass in local orientation (fist at 0,0), lens forward-down. */
function Magnifier({ angle }: { angle: number }): ReactElement {
  return (
    <g transform={`rotate(${angle})`}>
      <path d="M-1 -3 L6 2" stroke={INK} strokeWidth={5} strokeLinecap="round" />
      <path d="M-1 -3 L6 2" stroke={WOOD_DARK} strokeWidth={2.4} strokeLinecap="round" />
      <circle cx={12} cy={5} r={7.5} fill={FOG} fillOpacity={0.45} stroke={INK} strokeWidth={4.6} />
      <circle cx={12} cy={5} r={7.5} fill="none" stroke={METAL} strokeWidth={1.8} />
      <path d="M8.4 2.6 q2 -2.6 5 -2.4" fill="none" stroke={css('eyeWhite')} strokeWidth={1.6} strokeLinecap="round" className={s.glint} />
    </g>
  );
}

/** Clerk's vest over the body (body space: hips at 0,0). */
const Vest = (
  <g>
    <path d="M-11 -14 Q-12 -2 -8 1 H10 Q13 -4 12 -14 L6 -20 L3 -8 L-2 -20Z" fill={css('bedrock')} stroke={INK} strokeWidth={2.2} strokeLinejoin="round" />
    <circle cx={3.6} cy={-5.5} r={1.3} fill={TEAL} />
    <circle cx={3.6} cy={-1.5} r={1.3} fill={TEAL} />
  </g>
);

const VW_L = { x: -6, y: -170, w: 250, h: 180 };

function LeftScene(): ReactElement {
  const deskFront = [desk(-50, 7), desk(12, 7)];
  const floorRunEnd = 226;
  const insp = { x: 150, y: 2 };
  return (
    <svg
      className={`${sc.stage} ${s.left}`}
      viewBox={`${VW_L.x} ${VW_L.y} ${VW_L.w} ${VW_L.h}`}
      aria-hidden
      focusable={false}
    >
      <HangingLamp x={44} top={VW_L.y - 4} y={-128} />
      {/* floor shadow under the furniture */}
      <ellipse cx={42} cy={1} rx={52} ry={4} fill={INK} opacity={0.3} />

      {/* slanted desk: cabinet, then the top with the page */}
      <path
        d={`M${deskFront[0]} L${deskFront[1]} L${cx(NIB_W.x + 4)} 0 L-4 0Z`}
        fill={WOOD}
        stroke={INK}
        strokeWidth={3}
        strokeLinejoin="round"
      />
      <path d={`M2 -8 L${cx(NIB_W.x - 2)} -8 L${cx(NIB_W.x - 4)} -30 L2 -36Z`} fill={WOOD_DARK} opacity={0.55} />
      <path d={`M${desk(-52, -9)} L${desk(13, -9)} L${desk(13, 7)} L${desk(-52, 7)}Z`} fill={WOOD_LIGHT} stroke={INK} strokeWidth={3} strokeLinejoin="round" />
      <path d={`M${desk(-52, 7)} L${desk(13, 7)} L${desk(13, 10)} L${desk(-52, 10)}Z`} fill={WOOD_DARK} stroke={INK} strokeWidth={2.4} strokeLinejoin="round" />
      {/* page on the desk, in desk frame */}
      <g transform={`translate(${cx(NIB_W.x)} ${cx(NIB_W.y)}) rotate(${DESK_TILT})`}>
        <path d="M-46 -7.5 H9 V5.5 H-46Z" fill={PAPER} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
        <Entries x={-43} y={-5} len={50} seed={1} />
        <Entries x={-43} y={-1.4} len={50} seed={4} />
        <Entries x={-43} y={2.2} len={34} seed={2} />
        {/* the entry being written: grows under the nib */}
        <path className={s.inkLine} d="M-7 2.2 H0" stroke={INK} strokeWidth={1.9} strokeLinecap="round" />
      </g>
      {/* inkpot on the high end */}
      <g transform={`translate(${desk(-40, -7)}) rotate(${DESK_TILT})`}>
        <path d="M-5 0 Q-7 -8 -3 -10 H3 Q7 -8 5 0Z" fill={INK} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
        <rect x={-3.6} y={-13} width={7.2} height={3.4} rx={1} fill={WOOD_DARK} stroke={INK} strokeWidth={1.6} />
        <ellipse cx={0} cy={-9.8} rx={2.4} ry={0.9} fill={TEAL} />
        <path d="M-3 -6 q1 -2 3 -2.4" fill="none" stroke={FOG} strokeWidth={1.2} strokeLinecap="round" opacity={0.6} />
      </g>

      {/* tall stool */}
      <g stroke={INK} strokeLinecap="round">
        <path d={`M${CLERK.x - 9} ${SEAT_Y + 2} L${CLERK.x - 13} 0 M${CLERK.x + 9} ${SEAT_Y + 2} L${CLERK.x + 13} 0`} strokeWidth={6} />
        <path d={`M${CLERK.x - 9} ${SEAT_Y + 2} L${CLERK.x - 13} 0 M${CLERK.x + 9} ${SEAT_Y + 2} L${CLERK.x + 13} 0`} stroke={WOOD_LIGHT} strokeWidth={2.6} />
        <path d={`M${CLERK.x - 11} -11 H${CLERK.x + 11}`} strokeWidth={5} />
        <path d={`M${CLERK.x - 11} -11 H${CLERK.x + 11}`} stroke={WOOD} strokeWidth={2} />
      </g>
      <rect x={CLERK.x - 15} y={SEAT_Y - 1} width={30} height={6} rx={3} fill={WOOD} stroke={INK} strokeWidth={2.6} />

      {/* the clerk */}
      <SceneMouse
        x={CLERK.x}
        y={CLERK.y}
        flip
        headpiece="eyeshade"
        face="focus"
        headTilt={8}
        lean={8}
        frontArm={CLERK.arm}
        backArm={40}
        frontProp={<Quill />}
        over={Vest}
        bodyClass={`${sc.pivot} ${s.clerkBody}`}
        headClass={`${sc.pivot} ${s.clerkHead}`}
        frontArmClass={`${sc.pivot} ${s.clerkArm}`}
        tailClass={`${sc.pivot} ${s.clerkTail}`}
      />

      {/* the ledger scroll spilling off the desk and along the floor */}
      <path
        d={`M${desk(-30, 8)} C14 -24 10 -8 20 -2 C40 6 70 -2 100 1 C130 4 170 -3 ${floorRunEnd} -1
            L${floorRunEnd} 7 C170 5 130 12 100 9 C70 6 40 14 14 6 C2 0 4 -26 ${desk(-46, 8)}Z`}
        fill={PAPER}
        stroke={INK}
        strokeWidth={2.6}
        strokeLinejoin="round"
      />
      <path d={`M${desk(-46, 8)} C4 -26 2 0 14 6`} fill="none" stroke={PAPER_SHADE} strokeWidth={3} opacity={0.9} />
      <Entries x={30} y={4.6} len={44} seed={3} />
      <Entries x={84} y={5} len={56} seed={5} />
      <Entries x={150} y={3.2} len={60} seed={2} />
      <g>
        <circle cx={floorRunEnd + 2} cy={3} r={7.5} fill={PAPER} stroke={INK} strokeWidth={2.6} />
        <path d={`M${floorRunEnd + 2} 3 m-3 0 a3 3 0 1 1 3 3`} fill="none" stroke={PAPER_SHADE} strokeWidth={1.8} strokeLinecap="round" />
      </g>

      {/* the auditor, bent over the scroll with a magnifier */}
      <SceneMouse
        x={insp.x}
        y={insp.y}
        scale={0.78}
        face="neutral"
        lean={18}
        headTilt={22}
        frontArm={58}
        backArm={-25}
        frontProp={<Magnifier angle={58} />}
        className={`${sc.pivot} ${s.auditor}`}
        frontArmClass={`${sc.pivot} ${s.auditorArm}`}
        headClass={`${sc.pivot} ${s.auditorHead}`}
        hat={
          <g>
            <path d="M-16 -9 Q-2 -16 14 -12" fill="none" stroke={O} strokeWidth={4} strokeLinecap="round" />
            <path d="M-6 -18 Q2 -26 10 -18 L12 -13 Q2 -15 -8 -13Z" fill={WOOD_DARK} stroke={O} strokeWidth={2.2} strokeLinejoin="round" />
            <path d="M-8 -13.5 Q2 -16 12.5 -13" fill="none" stroke={TEAL} strokeWidth={1.6} />
          </g>
        }
      />
    </svg>
  );
}

/* ---------------- right: the sealer ---------------- */

const SEAL_ARM = 85;
const sealerFist = fist(SEAL_ARM);
const SEALER = { x: -42, y: -BH };
/** The block being sealed, right of the one the sealer stands on; the stamp lands on its top face. */
const NEW_BLOCK_X = SEALER.x + sealerFist.x - BW / 2 - DX / 2;
/** Stamp length from fist to the rubber face (face meets the middle of the top face). */
const STAMP_L = -(SEALER.y + sealerFist.y) - BH + DY / 2;

function Stamp(): ReactElement {
  return (
    <g transform={`rotate(${SEAL_ARM})`}>
      <g className={`${sc.pivot} ${s.stampTool}`}>
        {/* handle, knob gripped by the fist */}
        <path d={`M0 0 V${cx(STAMP_L - 9)}`} stroke={INK} strokeWidth={7.4} strokeLinecap="round" />
        <path d={`M0 0 V${cx(STAMP_L - 9)}`} stroke={WOOD} strokeWidth={3.8} strokeLinecap="round" />
        <ellipse cx={0} cy={-3} rx={7} ry={5} fill={WOOD_LIGHT} stroke={INK} strokeWidth={2.6} />
        {/* collar + mount + teal rubber face */}
        <rect x={-5} y={STAMP_L - 10.4} width={10} height={3.6} rx={1.2} fill={METAL} stroke={INK} strokeWidth={2} />
        <rect x={-13} y={STAMP_L - 7.4} width={26} height={5} rx={1.6} fill={WOOD_DARK} stroke={INK} strokeWidth={2.4} />
        <rect x={-13.5} y={STAMP_L - 2.8} width={27} height={3.4} rx={1.2} fill={TEAL} stroke={INK} strokeWidth={2.2} />
      </g>
    </g>
  );
}

const VW_R = { x: -196, y: -112, w: 202, h: 122 };

function RightScene(): ReactElement {
  const faceX = SEALER.x + sealerFist.x;
  const faceY = SEALER.y + sealerFist.y + STAMP_L;
  const rowY = 0;
  const standX = SEALER.x - BW + 6;
  const [x0, x1, x2] = [standX - 126, standX - 84, standX - 42];
  return (
    <svg className={`${sc.stage} ${s.right}`} viewBox={`${VW_R.x} ${VW_R.y} ${VW_R.w} ${VW_R.h}`} aria-hidden focusable={false}>
      {/* cipher glow from the sealing spot: lifts the sealer out of the dim, flares on each stamp */}
      <g transform={`translate(${cx(faceX)} ${cx(faceY)})`}>
        <g className={`${sc.pivot} ${s.sealGlow}`}>
          <circle r={62} fill={TEAL} opacity={0.07} />
          <circle r={38} fill={TEAL} opacity={0.1} />
        </g>
      </g>
      <ellipse cx={-60} cy={1.5} rx={70} ry={4} fill={INK} opacity={0.3} />
      {/* the chain so far: sealed blocks linked along the floor */}
      <Chain x1={x0 + BW + 2} x2={x1 - 1} y={rowY - 13} />
      <Chain x1={x1 + BW + 2} x2={x2 - 1} y={rowY - 13} />
      <Chain x1={x2 + BW + 2} x2={standX - 1} y={rowY - 13} />
      {[x0, x1, x2].map((x) => (
        <Block key={x} x={x} y={rowY} />
      ))}
      {/* the sealer stands on the newest sealed block, one foot on the one being sealed */}
      <Block x={standX} y={0} />
      <Block x={NEW_BLOCK_X} y={0} seal sealClass={s.newSeal} />

      <SceneMouse
        x={SEALER.x}
        y={SEALER.y}
        headpiece="none"
        face="determined"
        frontArm={SEAL_ARM}
        backArm={70}
        frontProp={<Stamp />}
        stance="wide"
        hat={
          <g>
            {/* teal seal-keeper's cap */}
            <path d="M-17 -4 Q-15 -19 2 -19 Q16 -19 18 -6 Q0 -11 -17 -4Z" fill={TEAL} stroke={O} strokeWidth={2.4} strokeLinejoin="round" />
            <path d="M-16 -7 L-24 -4 L-21 2Z" fill={TEAL} stroke={O} strokeWidth={2} strokeLinejoin="round" />
            <Lock x={3} y={-13} size={6.5} />
          </g>
        }
        className={`${sc.pivot} ${s.sealer}`}
        bodyClass={`${sc.pivot} ${s.sealerBody}`}
        headClass={`${sc.pivot} ${s.sealerHead}`}
        frontArmClass={`${sc.pivot} ${s.sealerArm}`}
        backArmClass={`${sc.pivot} ${s.sealerBackArm}`}
        tailClass={`${sc.pivot} ${s.clerkTail}`}
      />

      {/* impact flash on the top face */}
      <g transform={`translate(${cx(faceX)} ${cx(faceY)})`}>
        <g className={`${sc.pivot} ${s.flash}`}>
          <ellipse rx={20} ry={7} fill={TEAL} opacity={0.35} />
          <ellipse rx={20} ry={7} fill="none" stroke={INK} strokeWidth={4.4} opacity={0.5} />
          <ellipse rx={20} ry={7} fill="none" stroke={TEAL} strokeWidth={3} />
          <ellipse rx={20} ry={7} fill="none" stroke={FOG} strokeWidth={1.2} />
          {[0, 1].map((k) => (
            <g key={k} stroke={k === 0 ? INK : TEAL} strokeWidth={k === 0 ? 4.6 : 2.6} strokeLinecap="round">
              <path d="M-26 -2 l-8 -3" />
              <path d="M26 -2 l8 -3" />
              <path d="M-17 -10 l-5 -8" />
              <path d="M17 -10 l5 -8" />
              <path d="M0 -12 v-9" />
            </g>
          ))}
        </g>
      </g>
    </svg>
  );
}

/** Mounted inside MenuBackdrop's ledger branch (after the conveyors, before the vignette). */
export function LedgerCrew(): ReactElement {
  return (
    <>
      <LeftScene />
      <RightScene />
    </>
  );
}
