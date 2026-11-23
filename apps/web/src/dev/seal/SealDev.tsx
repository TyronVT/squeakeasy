'use client';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import gsap from 'gsap';
import { packLayout, type Layout } from '@squeakeasy/rules/v2';
import { sfx } from '@/audio/sfx';
import { randomRig } from '@/client/layouts';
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
      /** The layout packed as the contract's euint32 (rules v2 `packLayout`). */
      packed: number;
      /** The handle chip has landed in the packed-bits panel. */
      chipLanded: boolean;
    };
  }
}

type Status = 'open' | 'sealing' | 'sealed';

/** Every kind of fork once: two hazards, a bare fork, a guard between lanes 2–3 and one wrapping from lane 4. */
const SAMPLE: Layout = {
  forks: [
    { kind: 'spike', lane: 1 },
    { kind: 'grate', lane: 3 },
    { kind: 'empty', lane: 0 },
    { kind: 'guardIron', lane: 1 },
    { kind: 'vent', lane: 2 },
    { kind: 'guardFrost', lane: 3 },
  ],
  vault: 1,
};

/** Every piece unlocked, base budget: the editor's biggest palette. */
const DEV_LEVELS = { kinds: 3, budget: 0 } as const;

/** /dev/seal: the editor's "Encrypt & seal" (SPEC §9.3), the packed v2 euint32 and its handle chip. */
export default function SealDev(): ReactElement {
  const [layout, setLayout] = useState<Layout>(SAMPLE);
  const [status, setStatus] = useState<Status>('open');
  const [observer, setObserver] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [chip, setChip] = useState<ChipState>({ phase: 'none' });
  const [board, setBoard] = useState<EditBoard | null>(null);
  const [drawn, setDrawn] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  /** Bumped per seal, so a stale seal's callbacks are ignored. */
  const sealGen = useRef(0);

  const packed = useMemo(() => packLayout(layout), [layout]);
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

  // Draw the owner's layout: hazards and guard mice (P4).
  useEffect(() => {
    if (!board) return;
    board.setPieces(layout);
    setDrawn(true);
  }, [board, layout]);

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
    setLayout(randomRig(Math.random, DEV_LEVELS).layout);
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

  const heading = observer ? 'What the chain sees' : chipLanded || status === 'sealed' ? 'Sealed as euint32' : 'Your layout, packed';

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
            ? 'Your burrow, as only you see it: a piece (or nothing) on each of six forks and the vault behind the back door. Seal it to encrypt the layout so only your wallet can decrypt it.'
            : 'Sealed. Raiders see fog and padlocks; you still see your pieces under the fog.'}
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
