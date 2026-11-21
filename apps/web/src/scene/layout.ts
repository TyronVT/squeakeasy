// Scene layout (SPEC §8.2). Pure geometry, no Pixi: maps (column, lane) to world rects.
//
// Columns 0..5 are forks, column 6 is the gate (GATE_SCALE wider). Lanes 0..3.
// Landscape: columns left→right, lanes top→bottom. Portrait: the grid is rotated,
// lanes left→right and columns top→bottom (the squad "digs down").

export const FORK_COLS = 6;
export const GATE_COL = 6;
export const COLS = 7;
export const LANES = 4;
/** The gate column is this much wider (landscape) or taller (portrait) than a fork column. */
export const GATE_SCALE = 1.15;
/** Landscape needs at least this width (and width > height). */
export const LANDSCAPE_MIN_W = 720;

export type Orientation = 'landscape' | 'portrait';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Point {
  x: number;
  y: number;
}

/** A junction: the shaft (landscape) or band (portrait) linking every lane between two columns. */
export interface Junction extends Rect {
  /** Column after the junction (0 for the entry, i + 1 between columns i and i + 1). */
  before: number;
  /** Centre of the junction; on the column boundary along the column axis. */
  cx: number;
  cy: number;
}

export interface SceneLayout {
  orientation: Orientation;
  viewport: { width: number; height: number };
  /** World size; in portrait the world can be taller than the viewport (camera in M6). */
  world: { width: number; height: number };
  /** Side margin around the grid. */
  margin: number;
  /** Surface band at the top of the world. */
  surface: { skyBottom: number; grassBottom: number };
  /** Strata boundaries: soil1→soil2, soil2→soil3, soil3→bedrock (top of the bedrock band). */
  strata: [number, number, number];
  /** Bounding box of every cell. */
  grid: Rect;
  /** Start and size of each column along the column axis (x in landscape, y in portrait). */
  colStart: number[];
  colSize: number[];
  /** Start of each lane along the lane axis (y in landscape, x in portrait). */
  laneStart: number[];
  laneSize: number;
  /** Junctions between column i and i + 1 (length 6). */
  junctions: Junction[];
  /** Junction in front of column 0, linked to the surface hole. */
  entry: Junction;
  /** Burrow entrance on the grass line. */
  hole: Point;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Landscape iff width ≥ 720 and width > height (SPEC §8.2). */
export function orientationFor(width: number, height: number): Orientation {
  return width >= LANDSCAPE_MIN_W && width > height ? 'landscape' : 'portrait';
}

function columnRuns(start: number, fork: number): { colStart: number[]; colSize: number[] } {
  const colStart: number[] = [];
  const colSize: number[] = [];
  let at = start;
  for (let c = 0; c < COLS; c++) {
    const size = c === GATE_COL ? fork * GATE_SCALE : fork;
    colStart.push(at);
    colSize.push(size);
    at += size;
  }
  return { colStart, colSize };
}

/** Total grid length along the column axis, in fork-column units. */
const COL_UNITS = FORK_COLS + GATE_SCALE;

export function computeLayout(width: number, height: number): SceneLayout {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const orientation = orientationFor(w, h);
  const layout = orientation === 'landscape' ? landscape(w, h) : portrait(w, h);
  layout.junctions = [];
  for (let c = 0; c < COLS - 1; c++) layout.junctions.push(junction(layout, c + 1));
  layout.entry = junction(layout, 0);
  return layout;
}

const NO_JUNCTION: Junction = { before: 0, x: 0, y: 0, w: 0, h: 0, cx: 0, cy: 0 };

function landscape(w: number, h: number): SceneLayout {
  const margin = 24;
  const skyBottom = Math.round(clamp(h * 0.07, 24, 56));
  const grassBottom = skyBottom + Math.round(clamp(h * 0.026, 12, 20));
  const minTop = 18;
  const minBottom = 28;

  const fork = Math.min((w - 2 * margin) / COL_UNITS, 260);
  const avail = h - grassBottom - minTop - minBottom;
  const laneSize = Math.max(48, Math.min((fork * 125) / 170, avail / LANES));
  const extra = Math.max(0, avail - laneSize * LANES);
  const gridY = grassBottom + minTop + extra * 0.4;
  const gridW = fork * COL_UNITS;
  const gridX = (w - gridW) / 2;
  const gridH = laneSize * LANES;
  const worldH = Math.max(h, gridY + gridH + minBottom);
  const gridBottom = gridY + gridH;

  const { colStart, colSize } = columnRuns(gridX, fork);
  const laneStart = Array.from({ length: LANES }, (_, l) => gridY + l * laneSize);

  return {
    orientation: 'landscape',
    viewport: { width: w, height: h },
    world: { width: w, height: worldH },
    margin,
    surface: { skyBottom, grassBottom },
    // Strata edges sit in the soil walls between lanes; bedrock starts just under the grid.
    strata: [gridY + laneSize, gridY + laneSize * 3, gridBottom + (worldH - gridBottom) * 0.3],
    grid: { x: gridX, y: gridY, w: gridW, h: gridH },
    colStart,
    colSize,
    laneStart,
    laneSize,
    junctions: [],
    entry: NO_JUNCTION,
    hole: { x: gridX, y: grassBottom },
  };
}

function portrait(w: number, h: number): SceneLayout {
  const margin = 12;
  const skyBottom = Math.round(clamp(h * 0.05, 28, 48));
  const grassBottom = skyBottom + Math.round(clamp(h * 0.018, 12, 16));
  const top = 26;
  const bottom = 32;

  const laneSize = Math.max(40, Math.min((w - 2 * margin) / LANES, 140));
  const fork = clamp(laneSize * 1.25, 96, 160);
  const gridW = laneSize * LANES;
  const gridX = (w - gridW) / 2;
  const gridY = grassBottom + top;
  const gridH = fork * COL_UNITS;
  const gridBottom = gridY + gridH;
  const worldH = Math.max(h, gridBottom + bottom);

  const { colStart, colSize } = columnRuns(gridY, fork);
  const laneStart = Array.from({ length: LANES }, (_, l) => gridX + l * laneSize);

  return {
    orientation: 'portrait',
    viewport: { width: w, height: h },
    world: { width: w, height: worldH },
    margin,
    surface: { skyBottom, grassBottom },
    strata: [colStart[2]!, colStart[4]!, gridBottom + (worldH - gridBottom) * 0.3],
    grid: { x: gridX, y: gridY, w: gridW, h: gridH },
    colStart,
    colSize,
    laneStart,
    laneSize,
    junctions: [],
    entry: NO_JUNCTION,
    // Entrance above lane 0, so the squad's first step is straight down.
    hole: { x: gridX + laneSize * 0.5, y: grassBottom },
  };
}

function checkCell(col: number, lane: number): void {
  if (!Number.isInteger(col) || col < 0 || col >= COLS) throw new RangeError(`column ${col} out of range`);
  if (!Number.isInteger(lane) || lane < 0 || lane >= LANES) throw new RangeError(`lane ${lane} out of range`);
}

/** World rect of a cell. Cells tile the grid with no gaps or overlaps. */
export function cellRect(layout: SceneLayout, col: number, lane: number): Rect {
  checkCell(col, lane);
  const a = layout.colStart[col]!;
  const s = layout.colSize[col]!;
  const l = layout.laneStart[lane]!;
  return layout.orientation === 'landscape'
    ? { x: a, y: l, w: s, h: layout.laneSize }
    : { x: l, y: a, w: layout.laneSize, h: s };
}

/** Insets (fractions of the cell) of the tunnel hollow inside each cell. */
const HOLLOW = {
  landscape: { side: 0.12, top: 0.17, bottom: 0.11 },
  portrait: { side: 0.16, top: 0.22, bottom: 0.19 },
} as const;

/** The carved tunnel hollow inside a cell. Floors are always at the bottom: mice stand upright. */
export function hollowRect(layout: SceneLayout, col: number, lane: number): Rect {
  const c = cellRect(layout, col, lane);
  const k = HOLLOW[layout.orientation];
  const x = c.x + c.w * k.side;
  const y = c.y + c.h * k.top;
  return { x, y, w: c.w * (1 - 2 * k.side), h: c.h * (1 - k.top - k.bottom) };
}

/** Floor centre of a cell's hollow: where traps, the vault and mice stand. */
export function floorPoint(layout: SceneLayout, col: number, lane: number): Point {
  const r = hollowRect(layout, col, lane);
  return { x: r.x + r.w / 2, y: r.y + r.h };
}

/** Size of the smaller side of a fork cell; a handy scale reference for art. */
export function cellMin(layout: SceneLayout): number {
  return Math.min(layout.colSize[0]!, layout.laneSize);
}

function junction(layout: SceneLayout, before: number): Junction {
  const first = hollowRect(layout, Math.min(before, COLS - 1), 0);
  const last = hollowRect(layout, Math.min(before, COLS - 1), LANES - 1);
  const fork = layout.colSize[0]!;
  const boundary = before === 0 ? layout.colStart[0]! : layout.colStart[before]!;
  if (layout.orientation === 'landscape') {
    const jw = fork * 0.15;
    // Entry shaft runs up to the grass; the others link lane 0 (from mid-height) to lane 3's floor.
    const y0 = before === 0 ? layout.surface.grassBottom : first.y + first.h * 0.3;
    const y1 = last.y + last.h;
    return { before, x: boundary - jw / 2, y: y0, w: jw, h: y1 - y0, cx: boundary, cy: (y0 + y1) / 2 };
  }
  const jh = fork * 0.13;
  const x0 = first.x + first.w * 0.25;
  const x1 = last.x + last.w * 0.75;
  return { before, x: x0, y: boundary - jh / 2, w: x1 - x0, h: jh, cx: (x0 + x1) / 2, cy: boundary };
}
