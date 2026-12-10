'use client';
// SPEC §8.3: every cell is reachable by keyboard (and taps) through a DOM overlay of transparent
// buttons laid over the canvas, `aria-label="Fork 3, lane 2"`. One tab stop; arrow keys move.
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactElement } from 'react';
import { COLS, GATE_COL, LANES, cellRect, type SceneLayout } from '@/scene/layout';
import type { TunnelScene } from '@/scene/TunnelScene';
import styles from './CellGrid.module.css';

export interface CellGridProps {
  scene: TunnelScene | null;
  /** Called on tap / Enter / Space. */
  onPick(col: number, lane: number): void;
  /** Extra words for the label, e.g. "trap", "vault", "your pick". */
  describe?(col: number, lane: number): string | null;
  /** Highlighted (aria-pressed) cells. */
  isPressed?(col: number, lane: number): boolean;
  disabled?: boolean;
  /** Group label, e.g. "Burrow layout editor". */
  label: string;
}

interface Box {
  col: number;
  lane: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** "Fork 3, lane 2" / "Back door, lane 1" (1-based, SPEC §1.1 terms). */
export function cellLabel(col: number, lane: number): string {
  return `${col === GATE_COL ? 'Back door' : `Fork ${col + 1}`}, lane ${lane + 1}`;
}

function boxes(scene: TunnelScene, layout: SceneLayout): Box[] {
  const rig = scene.cameraRig;
  const k = rig.scale.x;
  const out: Box[] = [];
  for (let col = 0; col < COLS; col++) {
    for (let lane = 0; lane < LANES; lane++) {
      const r = cellRect(layout, col, lane);
      out.push({ col, lane, x: rig.x + r.x * k, y: rig.y + r.y * k, w: r.w * k, h: r.h * k });
    }
  }
  return out;
}

export function CellGrid({ scene, onPick, describe, isPressed, disabled, label }: CellGridProps): ReactElement | null {
  const [cells, setCells] = useState<Box[]>([]);
  const [orientation, setOrientation] = useState<SceneLayout['orientation']>('landscape');
  const [focus, setFocus] = useState({ col: 0, lane: 0 });
  const refs = useRef(new Map<string, HTMLButtonElement>());

  const measure = useCallback(() => {
    if (!scene?.layout) return;
    setCells(boxes(scene, scene.layout));
    setOrientation(scene.layout.orientation);
  }, [scene]);

  useEffect(() => {
    if (!scene) return;
    measure();
    const off = scene.onLayout(() => measure());
    // The camera can move after a layout (cameraFit); re-measure on the next frame too.
    const raf = requestAnimationFrame(measure);
    return () => {
      off();
      cancelAnimationFrame(raf);
    };
  }, [scene, measure]);

  const onKey = (e: KeyboardEvent<HTMLButtonElement>, col: number, lane: number) => {
    // Landscape: columns run left→right, lanes top→bottom. Portrait: lanes left→right, columns down.
    const land = orientation === 'landscape';
    const moves: Record<string, [number, number]> = land
      ? { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
      : { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
    const m = moves[e.key];
    let next: { col: number; lane: number } | null = null;
    if (m) next = { col: Math.max(0, Math.min(COLS - 1, col + m[0])), lane: Math.max(0, Math.min(LANES - 1, lane + m[1])) };
    else if (e.key === 'Home') next = { col: 0, lane };
    else if (e.key === 'End') next = { col: COLS - 1, lane };
    if (!next) return;
    e.preventDefault();
    setFocus(next);
    refs.current.get(`${next.col}:${next.lane}`)?.focus();
  };

  if (!scene || cells.length === 0) return null;
  return (
    <div className={styles.grid} role="group" aria-label={label}>
      {/* Board tags: forks (F1–F6, Door) on each column's first cell, lanes on each lane's first
          cell. Each sits on the cell edge that faces its axis' start: top for whichever axis runs
          across, left for the one that runs down. Decorative: the cells say "Fork 3, lane 2". */}
      {cells
        .filter((c) => c.lane === 0 || c.col === 0)
        .flatMap((c) => {
          const tags: { key: string; text: string; top: boolean }[] = [];
          const land = orientation === 'landscape';
          if (c.lane === 0) tags.push({ key: `f${c.col}`, text: c.col === GATE_COL ? 'Door' : `F${c.col + 1}`, top: land });
          if (c.col === 0) tags.push({ key: `l${c.lane}`, text: `Lane ${c.lane + 1}`, top: !land });
          return tags.map((t) => (
            <span
              key={t.key}
              className={styles.tag}
              data-edge={t.top ? 'top' : 'left'}
              style={t.top ? { left: c.x + c.w / 2, top: c.y } : { left: c.x, top: c.y + c.h / 2 }}
              aria-hidden
            >
              {t.text}
            </span>
          ));
        })}
      {cells.map((c) => {
        const extra = describe?.(c.col, c.lane);
        const pressed = isPressed?.(c.col, c.lane);
        const k = `${c.col}:${c.lane}`;
        return (
          <button
            key={k}
            ref={(el) => {
              if (el) refs.current.set(k, el);
              else refs.current.delete(k);
            }}
            type="button"
            className={styles.cell}
            style={{ left: c.x, top: c.y, width: c.w, height: c.h }}
            aria-label={extra ? `${cellLabel(c.col, c.lane)}: ${extra}` : cellLabel(c.col, c.lane)}
            aria-pressed={pressed === undefined ? undefined : pressed}
            data-col={c.col}
            data-lane={c.lane}
            disabled={disabled}
            tabIndex={focus.col === c.col && focus.lane === c.lane ? 0 : -1}
            onFocus={() => setFocus({ col: c.col, lane: c.lane })}
            onKeyDown={(e) => onKey(e, c.col, c.lane)}
            onClick={() => onPick(c.col, c.lane)}
          />
        );
      })}
    </div>
  );
}
