export const GRID_SIZE = 16;
export const MAX_HISTORY = 100;

export const PALETTE = [
  { id: "black", name: "Black", hex: "#1b1f23" },
  { id: "white", name: "White", hex: "#f8f9fa" },
  { id: "red", name: "Red", hex: "#e03131" },
  { id: "orange", name: "Orange", hex: "#f76707" },
  { id: "yellow", name: "Yellow", hex: "#fcc419" },
  { id: "green", name: "Green", hex: "#2f9e44" },
  { id: "blue", name: "Blue", hex: "#1971c2" },
  { id: "purple", name: "Purple", hex: "#7048e8" },
] as const;

export type BeadColor = (typeof PALETTE)[number];
export type BeadColorId = BeadColor["id"];
export type BeadCell = BeadColorId | null;

interface Rgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

function parseHexRgb(hex: string): Rgb {
  const clean = hex.startsWith("#") ? hex.slice(1) : hex;
  return {
    r: Number.parseInt(clean.slice(0, 2), 16),
    g: Number.parseInt(clean.slice(2, 4), 16),
    b: Number.parseInt(clean.slice(4, 6), 16),
  };
}

export const PALETTE_BY_ID: Readonly<Record<BeadColorId, BeadColor>> = Object.fromEntries(
  PALETTE.map((color) => [color.id, color]),
) as Record<BeadColorId, BeadColor>;

const PALETTE_RGB: Readonly<Record<BeadColorId, Rgb>> = Object.fromEntries(
  PALETTE.map((color) => [color.id, parseHexRgb(color.hex)]),
) as Record<BeadColorId, Rgb>;

export interface BeadCountExport {
  gridSize: number;
  totalBeads: number;
  counts: Record<BeadColorId, number>;
}

export interface GridHistory {
  readonly past: readonly (readonly BeadCell[])[];
  readonly present: readonly BeadCell[];
  readonly future: readonly (readonly BeadCell[])[];
  readonly strokeStart: readonly BeadCell[] | null;
}

export function createGrid(size: number = GRID_SIZE): BeadCell[] {
  return Array.from({ length: size * size }, () => null);
}

export function gridsEqual(a: readonly BeadCell[], b: readonly BeadCell[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function pushPast(
  past: readonly (readonly BeadCell[])[],
  entry: readonly BeadCell[],
): readonly (readonly BeadCell[])[] {
  const next = [...past, entry];
  return next.length > MAX_HISTORY ? next.slice(next.length - MAX_HISTORY) : next;
}

export function createHistory(initial: readonly BeadCell[] = createGrid()): GridHistory {
  return {
    past: [],
    present: initial,
    future: [],
    strokeStart: null,
  };
}

export function beginStroke(history: GridHistory): GridHistory {
  if (history.strokeStart !== null) {
    return history;
  }
  return {
    ...history,
    strokeStart: history.present,
  };
}

export function paintInStroke(
  history: GridHistory,
  index: number,
  color: BeadCell,
): GridHistory {
  const next = paintCell(history.present, index, color);
  if (next === history.present) {
    return history;
  }
  return {
    ...history,
    present: next,
  };
}

export function endStroke(history: GridHistory): GridHistory {
  if (history.strokeStart === null) {
    return history;
  }
  if (gridsEqual(history.strokeStart, history.present)) {
    return {
      ...history,
      strokeStart: null,
    };
  }
  return {
    past: pushPast(history.past, history.strokeStart),
    present: history.present,
    future: [],
    strokeStart: null,
  };
}

export function commitGrid(history: GridHistory, next: readonly BeadCell[]): GridHistory {
  if (gridsEqual(history.present, next)) {
    return history.strokeStart === null ? history : { ...history, strokeStart: null };
  }
  return {
    past: pushPast(history.past, history.present),
    present: next,
    future: [],
    strokeStart: null,
  };
}

export function undoHistory(history: GridHistory): GridHistory {
  if (history.past.length === 0) {
    return history;
  }
  const previous = history.past[history.past.length - 1];
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
    strokeStart: null,
  };
}

export function redoHistory(history: GridHistory): GridHistory {
  if (history.future.length === 0) {
    return history;
  }
  const next = history.future[0];
  return {
    past: pushPast(history.past, history.present),
    present: next,
    future: history.future.slice(1),
    strokeStart: null,
  };
}

export function nearestPaletteColor(
  r: number,
  g: number,
  b: number,
  palette: readonly BeadColor[] = PALETTE,
): BeadColorId {
  let bestId = palette[0].id;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const color of palette) {
    const rgb = PALETTE_RGB[color.id];
    const dr = r - rgb.r;
    const dg = g - rgb.g;
    const db = b - rgb.b;
    const distance = dr * dr + dg * dg + db * db;
    if (distance < bestDistance) {
      bestDistance = distance;
      bestId = color.id;
    }
  }

  return bestId;
}

export function quantizeRgbaToGrid(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  size: number = GRID_SIZE,
  palette: readonly BeadColor[] = PALETTE,
): BeadCell[] {
  if (palette.length === 0 || width <= 0 || height <= 0) {
    return createGrid(size);
  }

  const grid = createGrid(size);

  for (let row = 0; row < size; row += 1) {
    const y0 = Math.min(height - 1, Math.floor((row * height) / size));
    const y1 = Math.min(height, Math.max(y0 + 1, Math.floor(((row + 1) * height) / size)));

    for (let col = 0; col < size; col += 1) {
      const x0 = Math.min(width - 1, Math.floor((col * width) / size));
      const x1 = Math.min(width, Math.max(x0 + 1, Math.floor(((col + 1) * width) / size)));

      let weightedR = 0;
      let weightedG = 0;
      let weightedB = 0;
      let alphaSum = 0;
      let pixelCount = 0;

      for (let y = y0; y < y1; y += 1) {
        for (let x = x0; x < x1; x += 1) {
          const offset = (y * width + x) * 4;
          const a = rgba[offset + 3];
          alphaSum += a;
          weightedR += rgba[offset] * a;
          weightedG += rgba[offset + 1] * a;
          weightedB += rgba[offset + 2] * a;
          pixelCount += 1;
        }
      }

      const avgAlpha = alphaSum / pixelCount;
      grid[row * size + col] =
        avgAlpha < 128
          ? null
          : nearestPaletteColor(
              weightedR / alphaSum,
              weightedG / alphaSum,
              weightedB / alphaSum,
              palette,
            );
    }
  }

  return grid;
}

export function paintCell(
  grid: readonly BeadCell[],
  index: number,
  color: BeadCell,
): readonly BeadCell[] {
  if (index < 0 || index >= grid.length || grid[index] === color) {
    return grid;
  }
  const next = grid.slice();
  next[index] = color;
  return next;
}

export function countBeads(grid: readonly BeadCell[]): Record<BeadColorId, number> {
  const counts = Object.fromEntries(
    PALETTE.map((color) => [color.id, 0]),
  ) as Record<BeadColorId, number>;

  for (const cell of grid) {
    if (cell !== null) {
      counts[cell] += 1;
    }
  }

  return counts;
}

export function buildBeadCountExport(
  grid: readonly BeadCell[],
  size: number = GRID_SIZE,
): BeadCountExport {
  const counts = countBeads(grid);
  let totalBeads = 0;
  for (const color of PALETTE) {
    totalBeads += counts[color.id];
  }

  return {
    gridSize: size,
    totalBeads,
    counts,
  };
}

export function formatBeadExportJson(
  grid: readonly BeadCell[],
  size: number = GRID_SIZE,
): string {
  return JSON.stringify(buildBeadCountExport(grid, size), null, 2);
}
