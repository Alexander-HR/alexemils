export const GRID_SIZE = 16;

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

export const PALETTE_BY_ID: Readonly<Record<BeadColorId, BeadColor>> = Object.fromEntries(
  PALETTE.map((color) => [color.id, color]),
) as Record<BeadColorId, BeadColor>;

export interface BeadCountExport {
  gridSize: number;
  totalBeads: number;
  counts: Record<BeadColorId, number>;
}

export function createGrid(size: number = GRID_SIZE): BeadCell[] {
  return Array.from({ length: size * size }, () => null);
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
