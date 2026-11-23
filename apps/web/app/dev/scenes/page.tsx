import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { Face, Headpiece } from '@/ui/scenes/SceneMouse';
import { Hammer, Lantern, Pickaxe, SceneMouse } from '@/ui/scenes/SceneMouse';
import { RaidBackdrop } from '@/ui/raid/RaidBackdrop';
import { MenuBackdrop } from '@/ui/upgrades/MenuBackdrop';

export const metadata: Metadata = { title: 'Scenes' };

const HEADS: Headpiece[] = ['lamp', 'goggles', 'pot', 'bandana', 'welder', 'eyeshade', 'none'];
const FACES: Face[] = ['neutral', 'determined', 'shout', 'happy', 'focus', 'worried'];

/**
 * Backdrop crews, full screen, for tuning (dev only):
 * `?kind=raid|workshop|ledger` shows that backdrop; `&menu=1` lays the menu dim + blur and a
 * panel-sized placeholder over it (what /upgrades and /log really show); `?kind=rig` is the
 * SceneMouse sheet (every headpiece, face and a few arm poses). `data-theme` follows the app.
 */
export default async function ScenesDevPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (process.env.NODE_ENV === 'production') notFound();
  const q = await searchParams;
  const kind = typeof q.kind === 'string' ? q.kind : 'rig';
  const menu = q.menu === '1';
  return (
    <main id="main">
      <div style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'var(--bg, #1a100b)' }}>
        {kind === 'raid' ? <RaidBackdrop /> : null}
        {kind === 'workshop' ? <MenuBackdrop kind="workshop" /> : null}
        {kind === 'ledger' ? <MenuBackdrop kind="ledger" /> : null}
        {kind === 'rig' ? <RigSheet /> : null}
        {menu ? (
          <>
            <span
              style={{
                position: 'absolute',
                inset: 0,
                background: 'var(--dim)',
                backdropFilter: 'blur(7px) saturate(0.85)',
                WebkitBackdropFilter: 'blur(7px) saturate(0.85)',
              }}
            />
            <span
              style={{
                position: 'absolute',
                top: 'calc(var(--hud-top-h, 96px) + 30px)',
                left: '50%',
                width: 'min(1180px, calc(100% - 28px))',
                height: '70%',
                transform: 'translateX(-50%)',
                borderRadius: '6px 28px 6px 28px',
                background: 'var(--ui-paper)',
                boxShadow: '0 0 0 3px var(--shadow-ink), 0 10px 0 var(--shadow-ink)',
                opacity: 0.96,
              }}
            />
          </>
        ) : null}
      </div>
    </main>
  );
}

function RigSheet() {
  return (
    <svg viewBox="0 0 1400 620" style={{ width: '100%', height: '100%', background: 'var(--ui-paper, #fbf4e6)' }}>
      {HEADS.map((h, i) => (
        <SceneMouse key={h} x={110 + i * 190} y={170} scale={1.9} headpiece={h} dark={h === 'bandana'} />
      ))}
      {FACES.map((f, i) => (
        <SceneMouse key={f} x={120 + i * 215} y={390} scale={1.9} face={f} />
      ))}
      <SceneMouse x={150} y={600} scale={1.9} headpiece="lamp" face="shout" frontArm={160} frontProp={<Pickaxe />} backArm={60} stance="wide" lean={10} />
      <SceneMouse x={420} y={600} scale={1.9} headpiece="welder" face="focus" frontArm={120} frontProp={<Hammer />} />
      <SceneMouse x={690} y={600} scale={1.9} headpiece="goggles" face="determined" backArm={90} backProp={<Lantern />} stance="run" lean={14} />
      <SceneMouse x={960} y={600} scale={1.9} flip headpiece="pot" face="worried" frontArm={45} />
      <SceneMouse x={1230} y={600} scale={1.9} headpiece="bandana" dark face="happy" frontArm={175} backArm={170} />
    </svg>
  );
}
