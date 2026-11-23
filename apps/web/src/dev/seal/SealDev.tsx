'use client';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import gsap from 'gsap';
import { COLUMNS, LANES, packColumns, type Lane, type Layout } from '@squeakeasy/rules';
import { TRAP_TYPES, trapTypeFor, type TrapType } from '@/art/Trap';
import { sfx } from '@/audio/sfx';
import { EditBoard } from '@/scene/editBoard';
import PixiStageLazy from '@/scene/PixiStageLazy';
import type { TunnelScene } from '@/scene/TunnelScene';
import { PadlockIcon } from '@/ui/icons';
import { fakeHandle } from '@/client/handles';
import { PackedBitsPanel, type ChipState } from '@/ui/seal/PackedBitsPanel';
import styles from './SealDev.module.css';

declare global {
  interface Window {
    __squeakeasySeal?: {
      /** The board is drawn with the current layout. */
      ready: boolean;
      /** The seal animation has finished (or was cut to its end) and the board is sealed. */
      sealed: boolean;
      observer: boolean;
      /** The layout packed as the contract's euint16. */
      packed: number;
      /** The handle chip has landed in the packed-bits panel. */
      chipLanded: boolean;
    };
  }
}

type Status = 'open' | 'sealing' | 'sealed';

const SAMPLE: Layout = [1, 3, 0, 2, 2, 0, 1];
const OWNER = 'seal-dev';
const SAMPLE_TYPES: TrapType[] = Array.from({ length: COLUMNS - 1 }, (_, j) => trapTypeFor(OWNER, j));

function randomLayout(): Layout {
  return Array.from({ length: COLUMNS }, () => Math.floor(Math.random() * LANES) as Lane);
}

function randomTypes(): TrapType[] {
  return Array.from({ length: COLUMNS - 1 }, () => TRAP_TYPES[Math.floor(Math.random() * TRAP_TYPES.length)]!);
}

/** /dev/seal: the editor's "Encrypt & seal" (SPEC §9.3), the packed euint16 and its handle chip. */
export default function SealDev(): ReactElement {
  const [layout, setLayout] = useState<Layout>(SAMPLE);
  const [trapTypes, setTrapTypes] = useState<TrapType[]>(SAMPLE_TYPES);
  const [status, setStatus] = useState<Status>('open');
  const [observer, setObserver] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [chip, setChip] = useState<ChipState>({ phase: 'none' });
  const [board, setBoard] = useState<EditBoard | null>(null);
  const [drawn, setDrawn] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  /** Bumped per seal, so a stale seal's callbacks are ignored. */
  const sealGen = useRef(0);

  const packed = useMemo(() => packColumns(layout), [layout]);
  const handle = useMemo(() => fakeHandle(packed), [packed]);

  /** `?speed=0.25` slows every animation down for reviewing motion (dev only). */
  const speed = useRef(1);
  useEffect(() => {
    sfx.init();
    setReducedMotion(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const s = Number(new URLSearchParams(window.location.search).get('speed'));
    if (s > 0 && s <= 4) {
      speed.current = s;
      gsap.globalTimeline.timeScale(s);
    }
    return () => {
      gsap.globalTimeline.timeScale(1);
    };
  }, []);

  const onScene = useCallback((s: TunnelScene) => {
    // Fit the whole burrow on screen (portrait boards are taller than a phone).
    s.cameraFit = true;
    const b = new EditBoard(s);
    setBoard(b);
    return () => {
      sealGen.current++;
      b.destroy();
      setBoard((cur) => (cur === b ? null : cur));
      setDrawn(false);
    };
  }, []);

  // Draw the owner's layout.
  useEffect(() => {
    if (!board) return;
    board.setLayout(layout, trapTypes);
    setDrawn(true);
  }, [board, layout, trapTypes]);

  useEffect(() => {
    if (board) board.reducedMotion = reducedMotion;
  }, [board, reducedMotion]);

  useEffect(() => {
    if (!board) return;
    board.observer = observer;
    // Turning the observer view on cuts a running seal to its end.
    if (board.sealed && !board.sealing) setStatus((s) => (s === 'sealing' ? 'sealed' : s));
  }, [board, observer]);

  const seal = () => {
    if (!board || status !== 'open') return;
    sfx.play('uiClick');
    const gen = ++sealGen.current;
    setStatus('sealing');
    setChip({ phase: 'none' });
    const tl = board.seal({
      reducedMotion,
      onChip: (from) => {
        if (gen !== sealGen.current) return;
        const canvas = stageRef.current?.querySelector('canvas');
        const r = canvas?.getBoundingClientRect();
        setChip({ phase: 'flying', from: { x: (r?.left ?? 0) + from.x, y: (r?.top ?? 0) + from.y } });
      },
    });
    void tl.then(() => {
      if (gen === sealGen.current) setStatus('sealed');
    });
  };

  const editAgain = () => {
    if (!board) return;
    sfx.play('uiClick');
    sealGen.current++;
    board.unseal();
    setStatus('open');
    setChip({ phase: 'none' });
  };

  const randomize = () => {
    sfx.play('uiClick');
    setLayout(randomLayout());
    setTrapTypes(randomTypes());
  };

  const chipLanded = chip.phase === 'landed';
  const sealedView = status === 'sealed' || status === 'sealing';
  const ready = board !== null && drawn;

  // Dev hook for e2e tests.
  useEffect(() => {
    window.__squeakeasySeal = { ready, sealed: status === 'sealed', observer, packed, chipLanded };
  }, [ready, status, observer, packed, chipLanded]);
  useEffect(
    () => () => {
      delete window.__squeakeasySeal;
    },
    [],
  );

  const heading = observer ? 'What the chain sees' : chipLanded || status === 'sealed' ? 'Sealed as euint16' : 'Your layout, packed';

  return (
    <div className={styles.app}>
      <div className={styles.toolbar}>
        <h1 className={styles.title}>Seal</h1>
        <div className={styles.actions}>
          <button type="button" className={styles.primary} onClick={seal} disabled={!ready || status !== 'open'}>
            <PadlockIcon size={22} /> Encrypt &amp; seal
          </button>
          <button type="button" className={styles.button} onClick={editAgain} disabled={!ready || status === 'open'}>
            Edit again
          </button>
          <button type="button" className={styles.button} onClick={randomize} disabled={!ready || status !== 'open'}>
            Randomize
          </button>
        </div>
        <div className={styles.toggles}>
          <label className={styles.toggle}>
            <input type="checkbox" checked={observer} onChange={(e) => setObserver(e.target.checked)} /> Chain observer view
          </label>
          <label className={styles.toggle}>
            <input type="checkbox" checked={reducedMotion} onChange={(e) => setReducedMotion(e.target.checked)} /> Reduced
            motion
          </label>
        </div>
      </div>

      <p className={styles.lede}>
        {observer
          ? 'Observer view: every cell is sealed and nothing is drawn underneath. The chain only holds the handle.'
          : status === 'open'
            ? 'Your burrow, as only you see it: traps on six forks and the vault behind the back door. Seal it to encrypt the layout so only your wallet can decrypt it.'
            : 'Sealed. Raiders see fog and padlocks; you still see your traps under the fog.'}
      </p>

      <div className={styles.stage} ref={stageRef} data-testid="seal-stage">
        <PixiStageLazy
          seed={11}
          className={styles.canvasHost}
          label={observer ? 'Burrow, observer view: every cell sealed' : status === 'open' ? 'Your burrow layout' : 'Your burrow, sealed'}
          onScene={onScene}
        />
      </div>

      <PackedBitsPanel
        packed={packed}
        handle={handle}
        heading={heading}
        observer={observer}
        chip={chip}
        onChipLanded={() => setChip((c) => (c.phase === 'flying' ? { phase: 'landed' } : c))}
        emptyText={status === 'open' ? 'not sealed yet' : 'sealing…'}
        note={sealedView ? 'Only you can read this; the chain stores the handle.' : null}
        reducedMotion={reducedMotion}
        speed={speed.current}
      />
    </div>
  );
}
