import { css } from '@/art/tokens';

/** Mascot mark: round mouse head peeking over a cipher padlock (SPEC §1.1). */
export function MascotMark({ size = 32, title }: { size?: number; title?: string }) {
  const o = css('outline');
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <g stroke={o} strokeWidth={3} strokeLinejoin="round">
        <circle cx={17} cy={14} r={9} fill={css('mouseFur')} />
        <circle cx={47} cy={14} r={9} fill={css('mouseFur')} />
        <circle cx={17} cy={14} r={4.5} fill={css('mouseEar')} strokeWidth={0} />
        <circle cx={47} cy={14} r={4.5} fill={css('mouseEar')} strokeWidth={0} />
        <circle cx={32} cy={28} r={16} fill={css('mouseFur')} />
      </g>
      <ellipse cx={26} cy={28} rx={3.2} ry={4} fill={css('eyeWhite')} />
      <ellipse cx={38} cy={28} rx={3.2} ry={4} fill={css('eyeWhite')} />
      <circle cx={26} cy={29} r={2} fill={css('pupil')} />
      <circle cx={38} cy={29} r={2} fill={css('pupil')} />
      <circle cx={26.8} cy={28} r={0.7} fill={css('eyeWhite')} />
      <circle cx={38.8} cy={28} r={0.7} fill={css('eyeWhite')} />
      <circle cx={32} cy={34} r={1.8} fill={css('mouseNose')} />
      {/* padlock */}
      <path d="M24 44 v-5 a8 8 0 0 1 16 0 v5" fill="none" stroke={o} strokeWidth={5} />
      <path d="M24 44 v-5 a8 8 0 0 1 16 0 v5" fill="none" stroke={css('cipher')} strokeWidth={2} />
      <rect x={17} y={42} width={30} height={20} rx={5} fill={css('cipher')} stroke={o} strokeWidth={3} />
      <circle cx={32} cy={50} r={2.6} fill={o} />
      <rect x={31} y={51} width={2} height={6} rx={1} fill={o} />
    </svg>
  );
}

export function Wordmark({ size = 28 }: { size?: number }) {
  return (
    <span className="wordmark" style={{ fontSize: size * 0.8 }}>
      <MascotMark size={size} />
      <span>Squeakeasy</span>
    </span>
  );
}
