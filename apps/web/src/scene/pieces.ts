'use client';
// Shared contract (P4): v2 pieces on the tunnel scene. The /burrow editor and the replay stage both
// place hazards (pack A) and guard mice (pack B) through this file, so neither edits the other's
// scene code. Owned by the P4 lead: pieces read it and ask for a change instead of editing it.
import type { ArtKit } from '@/art/ArtKit';
import { GUARD_KINDS, type GuardKind, type GuardView, type HazardKind, type HazardView } from '@/art/v2/contracts';
import { createGuard } from '@/art/v2/guards/Guard';
import { createHazard } from '@/art/v2/hazards/Hazard';
import { LANES, type ForkPiece, type Lane, type PlacedKind } from '@squeakeasy/rules/v2';
import { floorPoint, type Point, type SceneLayout } from './layout';

export type PieceView = { guard: false; kind: HazardKind; view: HazardView } | { guard: true; kind: GuardKind; view: GuardView };

export function isGuardKind(kind: PlacedKind): kind is GuardKind {
  return (GUARD_KINDS as readonly string[]).includes(kind);
}

/** A hazard (armed) or a guard mouse (idle) for a placed piece. The caller adds `view` to a layer. */
export function createPiece(kit: ArtKit, kind: PlacedKind): PieceView {
  if (isGuardKind(kind)) return { guard: true, kind, view: createGuard(kit, kind) };
  const view = createHazard(kit, kind);
  view.setState('armed');
  return { guard: false, kind, view };
}

/** The two lanes a guard standing on `lane` patrols (rules v2 `covers`): its own and the next, wrapping 3 → 0. */
export function guardLanes(lane: Lane): [Lane, Lane] {
  return [lane, ((lane + 1) % LANES) as Lane];
}

export interface PieceAnchor extends Point {
  /**
   * A guard on the last lane also covers lane 0 (it wraps): it stands on its own lane and the
   * scene should hint at the far lane. Always false for hazards and for guards on lanes 0..2.
   */
  wraps: boolean;
}

/**
 * Where a piece stands in fork column `col` (pixi world space): a hazard on its lane's floor; a guard
 * halfway between the floors of its two lanes (on its own lane when it wraps).
 */
export function pieceAnchor(layout: SceneLayout, col: number, piece: ForkPiece): PieceAnchor {
  const own = floorPoint(layout, col, piece.lane);
  if (piece.kind === 'empty' || !isGuardKind(piece.kind)) return { ...own, wraps: false };
  const [, next] = guardLanes(piece.lane);
  if (next < piece.lane) return { ...own, wraps: true };
  const far = floorPoint(layout, col, next);
  return { x: (own.x + far.x) / 2, y: (own.y + far.y) / 2, wraps: false };
}
