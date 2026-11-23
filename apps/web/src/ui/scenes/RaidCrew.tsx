// The /raid backdrop scene: the squad crouched on a dirt ridge with their gear out, ready to charge,
// and the bandit camp they are about to hit sitting small and hazy on the far right (SPEC §7.4 cast,
// §7.2 tokens). Two SVGs so each half can be placed and scaled on its own (squad bottom-left,
// camp right, above the "RAID" stamp). Decorative only: aria-hidden, no pointer events, CSS loops
// that stop in low power and under reduced motion (globals.css), first frame composed.
import type { ReactElement, ReactNode } from 'react';
import { css } from '@/art/tokens';
import { O, Pickaxe, SceneMouse } from './SceneMouse';
import shared from './scenes.module.css';
import styles from './raidCrew.module.css';

const P = shared.pivot;
const cx = (...c: (string | undefined)[]): string => c.filter(Boolean).join(' ');

/** Counter-rotates a hand prop so it is drawn in world axes (x forward, y down) with the fist at 0,0. */
function Upright({ arm, lean, children }: { arm: number; lean: number; children: ReactNode }): ReactElement {
  return <g transform={`rotate(${arm - lean})`}>{children}</g>;
}

/* ---------------- props (world axes, fist at 0,0) ---------------- */

/** Pot-lid shield held out front, face toward the camp. */
function PotLid(): ReactElement {
  return (
    <g>
      <ellipse cx={8} cy={0} rx={8.5} ry={19} fill={css('trapMetal')} stroke={O} strokeWidth={2.8} />
      <ellipse cx={9.5} cy={0} rx={5} ry={13.5} fill="none" stroke={O} strokeWidth={1.4} opacity={0.45} />
      <path d="M4 -13 Q2 -6 3 0" fill="none" stroke={css('fog')} strokeWidth={2.2} strokeLinecap="round" opacity={0.85} />
      <rect x={14.5} y={-4} width={7} height={8} rx={3} fill={css('soil3')} stroke={O} strokeWidth={2.2} />
    </g>
  );
}

/** Spyglass held to the eye: eyepiece at the left end, objective forward. */
function Spyglass(): ReactElement {
  return (
    <g transform="rotate(-16 -2 -9)">
      <rect x={-6} y={-12} width={9} height={6} rx={2} fill={css('soil3')} stroke={O} strokeWidth={2} />
      <rect x={2} y={-13.5} width={11} height={9} rx={2} fill={css('root')} stroke={O} strokeWidth={2.2} />
      <rect x={12} y={-15} width={12} height={12} rx={2.5} fill={css('soil3')} stroke={O} strokeWidth={2.4} />
      <path d="M14 -12.5 h8" stroke={css('soil1')} strokeWidth={1.6} strokeLinecap="round" />
      <ellipse cx={24} cy={-9} rx={2.6} ry={6} fill={css('fog')} stroke={O} strokeWidth={2} />
      <path d="M23.6 -12 v3" stroke={css('eyeWhite')} strokeWidth={1.3} strokeLinecap="round" />
    </g>
  );
}

/** Kitchen ladle, the tank's backup weapon (hand space: bowl at the far end). */
function Ladle(): ReactElement {
  return (
    <g>
      <path d="M0 -5 L0 28" stroke={O} strokeWidth={5.5} strokeLinecap="round" />
      <path d="M0 -5 L0 28" stroke={css('trapMetal')} strokeWidth={2.4} strokeLinecap="round" />
      <circle cx={0} cy={33} r={6.5} fill={css('trapMetal')} stroke={O} strokeWidth={2.4} />
      <ellipse cx={-1} cy={32} rx={3.4} ry={3} fill={O} opacity={0.35} />
    </g>
  );
}

/** Hand lantern hanging straight down from the fist, glow animated. */
function SwingLantern(): ReactElement {
  return (
    <g>
      <circle className={styles.glow} cx={0} cy={13} r={13} fill={css('lantern')} opacity={0.3} />
      <path d="M0 0 L0 6" stroke={O} strokeWidth={2} />
      <rect x={-5} y={6} width={10} height={13} rx={3} fill={css('lantern')} stroke={O} strokeWidth={2.4} />
      <path d="M-5 10 h10 M-5 15 h10" stroke={O} strokeWidth={1.4} />
    </g>
  );
}

/** Empty loot sack slung on the hauler's back (body space): limp, flat, cinched. */
function EmptySack(): ReactElement {
  return (
    <g>
      <path
        d="M-6 -22 Q-16 -26 -21 -18 Q-27 -6 -24 6 Q-22 12 -14 10 Q-10 4 -9 -6 Q-8 -14 -6 -22Z"
        fill={css('laneFloor')}
        stroke={O}
        strokeWidth={2.6}
        strokeLinejoin="round"
      />
      <path d="M-18 -12 Q-20 -2 -17 6" fill="none" stroke={css('root')} strokeWidth={1.6} strokeLinecap="round" opacity={0.7} />
      <path d="M-13 -16 Q-14 -8 -12 -2" fill="none" stroke={css('root')} strokeWidth={1.4} strokeLinecap="round" opacity={0.55} />
      {/* cinched neck + tie */}
      <path d="M-9 -24 Q-6 -28 -3 -24" fill={css('laneFloor')} stroke={O} strokeWidth={2.2} strokeLinejoin="round" />
      <path d="M-9.5 -22.5 L-3 -22.5" stroke={css('root')} strokeWidth={2.4} strokeLinecap="round" />
    </g>
  );
}

/** Sack strap across the chest (body space, drawn over the body). */
function Strap(): ReactElement {
  return (
    <g>
      <path d="M-8 -21 Q2 -14 10 -2" fill="none" stroke={O} strokeWidth={5} strokeLinecap="round" />
      <path d="M-8 -21 Q2 -14 10 -2" fill="none" stroke={css('root')} strokeWidth={2.2} strokeLinecap="round" />
    </g>
  );
}

/** A little dust kick at a mouse's heel. */
function Dust({ x, y, delay }: { x: number; y: number; delay: string }): ReactElement {
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className={styles.dust} style={{ animationDelay: delay }}>
        <circle cx={0} cy={-4} r={4.5} fill={css('pebble')} stroke={O} strokeWidth={1.6} />
        <circle cx={-7} cy={-2} r={3.2} fill={css('pebble')} stroke={O} strokeWidth={1.4} />
        <circle cx={-12} cy={-6} r={2} fill={css('pebble')} stroke={O} strokeWidth={1.2} />
      </g>
    </g>
  );
}

/** The "clang!" burst where the tank's ladle hits the pot-lid shield (shown only on the beat). */
function Clang({ x, y }: { x: number; y: number }): ReactElement {
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className={styles.clangFx}>
        {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
          <path key={a} d="M7 0 L14 0" transform={`rotate(${a})`} stroke={css('lantern')} strokeWidth={3} strokeLinecap="round" />
        ))}
        <circle r={5} fill={css('uiPaper')} stroke={O} strokeWidth={1.6} />
      </g>
    </g>
  );
}

/* ---------------- the squad ---------------- */

const LEAD = { arm: 172, lean: 8 };
const SCOUT = { arm: 150, lean: 4 };
const TANK = { arm: 92, lean: 14 };
const HAUL = { arm: 84, lean: 8 };

function Squad(): ReactElement {
  return (
    <svg className={cx(shared.stage, styles.squad)} viewBox="0 0 520 270" aria-hidden focusable={false}>
      {/* dirt ridge they crouch on */}
      <path
        d="M-30 280 L-30 236 Q40 222 140 230 Q240 240 330 236 Q420 232 462 244 Q488 252 500 280Z"
        fill={css('soil3')}
        stroke={O}
        strokeWidth={3.5}
        strokeLinejoin="round"
      />
      <path d="M-30 252 Q100 244 220 254 Q340 262 470 256" fill="none" stroke={css('soil2')} strokeWidth={6} strokeLinecap="round" opacity={0.7} />
      <circle cx={60} cy={258} r={4} fill={css('soil2')} stroke={O} strokeWidth={1.8} />
      <circle cx={262} cy={262} r={3} fill={css('soil2')} stroke={O} strokeWidth={1.6} />
      <circle cx={418} cy={256} r={3.6} fill={css('soil2')} stroke={O} strokeWidth={1.6} />
      {/* scout's lookout boulder (behind the front row) */}
      <path
        d="M248 236 Q244 208 262 196 Q282 186 304 190 Q326 196 330 218 Q332 232 326 238Z"
        fill={css('pebble')}
        stroke={O}
        strokeWidth={3}
        strokeLinejoin="round"
      />
      <path d="M262 204 Q272 196 286 196" fill="none" stroke={css('uiPaper')} strokeWidth={2.4} strokeLinecap="round" opacity={0.45} />

      {/* hauler: rear guard, empty sack + lantern */}
      <g className={cx(P, styles.lunge, styles.lungeRear)}>
      <SceneMouse
        x={84}
        y={236}
        scale={1.48}
        face="determined"
        lean={HAUL.lean}
        frontArm={HAUL.arm}
        backArm={-12}
        frontProp={
          <Upright arm={HAUL.arm} lean={HAUL.lean}>
            <SwingLantern />
          </Upright>
        }
        back={<EmptySack />}
        over={<Strap />}
        className={cx(P, styles.stomp, styles.s3)}
        bodyClass={cx(P, styles.breathe, styles.d3)}
        frontArmClass={cx(P, styles.sway)}
        tailClass={cx(P, styles.tail, styles.d3)}
      />
      </g>

      {/* scout: on the boulder, spyglass on the camp */}
      <SceneMouse
        x={290}
        y={194}
        scale={1.3}
        headpiece="goggles"
        face="focus"
        lean={SCOUT.lean}
        headTilt={-10}
        frontArm={SCOUT.arm}
        backArm={36}
        frontProp={
          <Upright arm={SCOUT.arm} lean={SCOUT.lean}>
            <Spyglass />
          </Upright>
        }
        className={P}
        bodyClass={cx(P, styles.breathe, styles.d2)}
        headClass={cx(P, styles.peer)}
        frontArmClass={cx(P, styles.scope)}
        tailClass={cx(P, styles.tail, styles.d2)}
      />

      <g className={cx(P, styles.lunge)}>
      {/* leader: pickaxe up, rallying the charge */}
      <Dust x={170} y={238} delay="-0.4s" />
      <SceneMouse
        x={196}
        y={240}
        scale={1.72}
        headpiece="lamp"
        face="shout"
        stance="wide"
        lean={LEAD.lean}
        frontArm={96}
        backArm={LEAD.arm}
        backProp={<Pickaxe length={50} />}
        className={cx(P, styles.hop)}
        bodyClass={cx(P, styles.breathe, styles.d1)}
        frontArmClass={cx(P, styles.point)}
        backArmClass={cx(P, styles.rally)}
        tailClass={cx(P, styles.tail, styles.d1)}
      />

      {/* tank: point man, pot-lid shield out front */}
      <Dust x={360} y={240} delay="-1.6s" />
      <SceneMouse
        x={392}
        y={242}
        scale={1.62}
        headpiece="pot"
        face="determined"
        stance="wide"
        lean={TANK.lean}
        frontArm={TANK.arm}
        backArm={206}
        frontProp={
          <Upright arm={TANK.arm} lean={TANK.lean}>
            <PotLid />
          </Upright>
        }
        backProp={<Ladle />}
        className={cx(P, styles.stomp, styles.s4)}
        bodyClass={cx(P, styles.breathe, styles.d4)}
        frontArmClass={cx(P, styles.brace)}
        backArmClass={cx(P, styles.clang)}
        tailClass={cx(P, styles.tail, styles.d4)}
      />
      <Clang x={448} y={176} />
      </g>
    </svg>
  );
}

/* ---------------- the bandit camp (far away) ---------------- */

/** Sharpened palisade logs between x0 and x1, base at y. Heights vary deterministically. */
function Palisade({ x0, x1, y, gapFrom, gapTo }: { x0: number; x1: number; y: number; gapFrom: number; gapTo: number }): ReactElement {
  const logs: ReactElement[] = [];
  const w = 13;
  for (let i = 0, x = x0; x < x1; i++, x += w) {
    if (x >= gapFrom && x < gapTo) continue;
    const h = 44 + ((i * 7) % 5) * 3 + (i % 2) * 4;
    logs.push(
      <path
        key={i}
        d={`M${x} ${y} L${x} ${y - h} L${x + w / 2} ${y - h - 9} L${x + w} ${y - h} L${x + w} ${y}Z`}
        fill={css('root')}
        stroke={O}
        strokeWidth={2.2}
        strokeLinejoin="round"
      />,
    );
  }
  return <g>{logs}</g>;
}

function Camp(): ReactElement {
  const ground = 200;
  return (
    <svg className={cx(shared.stage, styles.camp)} viewBox="0 0 420 240" aria-hidden focusable={false}>
      <g className={styles.far}>
        {/* the hill the camp sits on */}
        <defs>
          <radialGradient id="raidCampGlow" cx="0.5" cy="0.62" r="0.5">
            <stop offset="0" stopColor={css('bandit')} stopOpacity={0.45} />
            <stop offset="1" stopColor={css('bandit')} stopOpacity={0} />
          </radialGradient>
          <linearGradient id="raidCampHill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0.35" stopColor={css('soil2')} stopOpacity={1} />
            <stop offset="1" stopColor={css('soil2')} stopOpacity={0} />
          </linearGradient>
        </defs>
        <ellipse cx={220} cy={140} rx={230} ry={110} fill="url(#raidCampGlow)" />
        <path d="M0 240 Q20 210 80 202 Q160 194 250 196 Q340 192 380 198 Q412 206 420 240Z" fill="url(#raidCampHill)" />
        <path d="M6 224 Q30 208 80 202 Q160 194 250 196 Q340 192 380 198 Q404 204 414 222" fill="none" stroke={O} strokeWidth={2.4} strokeLinecap="round" />

        {/* tent peeking over the wall */}
        <path d="M128 168 L186 96 L244 168Z" fill={css('bandit')} stroke={O} strokeWidth={2.4} strokeLinejoin="round" />
        <path d="M157 168 L186 96 L215 168Z" fill={css('uiPaper')} stroke={O} strokeWidth={2} strokeLinejoin="round" />
        <path d="M174 168 L186 96 L198 168Z" fill={css('bandit')} stroke={O} strokeWidth={1.8} strokeLinejoin="round" />

        {/* flag on the tent pole */}
        <path d="M186 98 L186 46" stroke={O} strokeWidth={4.5} strokeLinecap="round" />
        <path d="M186 98 L186 46" stroke={css('soil3')} strokeWidth={2} strokeLinecap="round" />
        <g transform="translate(187 49)">
          <g className={cx(P, styles.flag)}>
            <path d="M0 0 L38 4 L30 12 L40 21 L0 22Z" fill={css('bandit')} stroke={O} strokeWidth={2.2} strokeLinejoin="round" />
            {/* bandit mask emblem */}
            <path d="M8 8.5 Q15 6 22 8.5 Q22 14 15 13 Q8 14 8 8.5Z" fill={css('uiPaper')} stroke={O} strokeWidth={1.2} />
            <circle cx={12} cy={10} r={1.3} fill={O} />
            <circle cx={18} cy={10} r={1.3} fill={O} />
          </g>
        </g>

        {/* palisade with a gate */}
        <Palisade x0={40} x1={312} y={ground} gapFrom={190} gapTo={230} />
        <path d="M190 200 L190 162 Q210 150 229 162 L229 200Z" fill={O} opacity={0.85} />
        <path d="M188 164 Q210 148 231 164" fill="none" stroke={css('soil3')} strokeWidth={4} strokeLinecap="round" />
        <path d="M44 176 L310 176" stroke={O} strokeWidth={4} strokeLinecap="round" opacity={0.55} />

        {/* watchtower */}
        <g>
          <path d="M326 200 L338 96 M380 200 L368 96" stroke={O} strokeWidth={6} strokeLinecap="round" />
          <path d="M326 200 L338 96 M380 200 L368 96" stroke={css('root')} strokeWidth={3} strokeLinecap="round" />
          <path d="M330 170 L376 130 M376 170 L330 130" stroke={O} strokeWidth={3} strokeLinecap="round" opacity={0.8} />
          {/* roof */}
          <path d="M326 62 L353 40 L380 62Z" fill={css('soil3')} stroke={O} strokeWidth={2.4} strokeLinejoin="round" />
          <path d="M334 62 L334 96 M372 62 L372 96" stroke={O} strokeWidth={3} strokeLinecap="round" />
          {/* lantern under the eave */}
          <circle className={styles.flicker} cx={331} cy={74} r={13} fill={css('lantern')} opacity={0.35} />
          <path d="M331 62 L331 68" stroke={O} strokeWidth={1.4} />
          <rect x={327.5} y={68} width={7} height={9} rx={2} fill={css('lantern')} stroke={O} strokeWidth={1.8} />
          {/* lookout */}
          <SceneMouse
            x={357}
            y={94}
            scale={0.62}
            flip
            dark
            headpiece="bandana"
            face="neutral"
            frontArm={30}
            backArm={-10}
            className={cx(P, styles.glance)}
          />
          {/* platform + railing in front of the lookout */}
          <rect x={326} y={92} width={56} height={8} rx={2} fill={css('soil3')} stroke={O} strokeWidth={2.2} />
          <path d="M330 92 L330 80 L378 80 L378 92 M342 80 L342 92 M354 80 L354 92 M366 80 L366 92" fill="none" stroke={O} strokeWidth={2.4} strokeLinejoin="round" strokeLinecap="round" />
        </g>

      </g>
    </svg>
  );
}

/** The raid squad gearing up to charge a distant bandit camp (decorative backdrop). */
export function RaidCrew(): ReactElement {
  return (
    <div className={styles.crew} aria-hidden>
      <Camp />
      <Squad />
    </div>
  );
}
