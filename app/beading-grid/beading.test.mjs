import assert from "node:assert/strict";
import { test } from "node:test";
import {
  GRID_SIZE,
  PALETTE,
  beginStroke,
  buildBeadCountExport,
  commitGrid,
  createGrid,
  createHistory,
  endStroke,
  formatBeadExportJson,
  nearestPaletteColor,
  paintCell,
  paintInStroke,
  quantizeRgbaToGrid,
  redoHistory,
  undoHistory,
} from "./beading.ts";

test("createGrid returns a blank 16x16 grid with zero bead counts", () => {
  const grid = createGrid();
  assert.equal(grid.length, GRID_SIZE * GRID_SIZE);
  assert.equal(grid.every((cell) => cell === null), true);

  const exported = buildBeadCountExport(grid);
  assert.equal(exported.gridSize, 16);
  assert.equal(exported.totalBeads, 0);
  for (const color of PALETTE) {
    assert.equal(exported.counts[color.id], 0);
  }
});

test("painting cells updates counts accurately and overwrites previous colors", () => {
  let grid = createGrid();
  grid = paintCell(grid, 0, "red");
  grid = paintCell(grid, 1, "red");
  grid = paintCell(grid, 15, "blue");
  grid = paintCell(grid, 255, "yellow");
  // Overwrite an existing bead.
  grid = paintCell(grid, 1, "green");

  const exported = buildBeadCountExport(grid);
  assert.equal(exported.totalBeads, 4);
  assert.equal(exported.counts.red, 1);
  assert.equal(exported.counts.green, 1);
  assert.equal(exported.counts.blue, 1);
  assert.equal(exported.counts.yellow, 1);
  assert.equal(exported.counts.black, 0);
});

test("erasing a painted bead decrements that color count and total", () => {
  let grid = createGrid();
  grid = paintCell(grid, 10, "purple");
  grid = paintCell(grid, 11, "purple");
  grid = paintCell(grid, 10, null);

  const exported = buildBeadCountExport(grid);
  assert.equal(exported.totalBeads, 1);
  assert.equal(exported.counts.purple, 1);
});

test("paintCell ignores out-of-bounds indices and redundant paints", () => {
  const empty = createGrid();
  assert.equal(paintCell(empty, -1, "red"), empty);
  assert.equal(paintCell(empty, 256, "red"), empty);

  const painted = paintCell(empty, 5, "orange");
  assert.equal(paintCell(painted, 5, "orange"), painted);
});

test("formatBeadExportJson serializes counts whose sum matches totalBeads", () => {
  let grid = createGrid();
  for (let col = 0; col < 16; col += 1) {
    grid = paintCell(grid, col, "white");
  }
  grid = paintCell(grid, 16, "black");
  grid = paintCell(grid, 17, "black");
  grid = paintCell(grid, 18, "red");

  const parsed = JSON.parse(formatBeadExportJson(grid));
  assert.equal(parsed.gridSize, 16);
  assert.equal(parsed.totalBeads, 19);
  assert.equal(parsed.counts.white, 16);
  assert.equal(parsed.counts.black, 2);
  assert.equal(parsed.counts.red, 1);

  const sum = Object.values(parsed.counts).reduce((acc, n) => acc + n, 0);
  assert.equal(sum, parsed.totalBeads);
});

function setPixel(rgba, width, x, y, r, g, b, a = 255) {
  const offset = (y * width + x) * 4;
  rgba[offset] = r;
  rgba[offset + 1] = g;
  rgba[offset + 2] = b;
  rgba[offset + 3] = a;
}

function parseHex(hex) {
  const clean = hex.slice(1);
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ];
}

test("nearestPaletteColor maps exact palette hexes and off-palette RGB values", () => {
  for (const color of PALETTE) {
    const [r, g, b] = parseHex(color.hex);
    assert.equal(nearestPaletteColor(r, g, b), color.id);
  }

  assert.equal(nearestPaletteColor(235, 35, 40), "red");
  assert.equal(nearestPaletteColor(20, 105, 210), "blue");
  assert.equal(nearestPaletteColor(250, 200, 30), "yellow");
  assert.equal(nearestPaletteColor(40, 165, 70), "green");
});

test("quantizeRgbaToGrid converts a 16x16 RGBA buffer with off-palette colors and transparency", () => {
  const size = GRID_SIZE;
  const rgba = new Uint8ClampedArray(size * size * 4);
  const expected = createGrid(size);

  // Off-red top-left quadrant, off-blue top-right, off-yellow bottom-left, off-green bottom-right,
  // with transparent and semi-transparent cells (< 128 alpha) staying null.
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      const index = row * size + col;
      if (row === 0 && col === 0) {
        setPixel(rgba, size, col, row, 255, 0, 0, 0);
        expected[index] = null;
      } else if (row === 0 && col === 1) {
        setPixel(rgba, size, col, row, 255, 0, 0, 127);
        expected[index] = null;
      } else if (row === 0 && col === 2) {
        setPixel(rgba, size, col, row, 235, 35, 40, 128);
        expected[index] = "red";
      } else if (row < 8 && col < 8) {
        setPixel(rgba, size, col, row, 230, 40, 45, 255);
        expected[index] = "red";
      } else if (row < 8 && col >= 8) {
        setPixel(rgba, size, col, row, 20, 105, 210, 255);
        expected[index] = "blue";
      } else if (row >= 8 && col < 8) {
        setPixel(rgba, size, col, row, 250, 200, 30, 255);
        expected[index] = "yellow";
      } else {
        setPixel(rgba, size, col, row, 40, 165, 70, 255);
        expected[index] = "green";
      }
    }
  }

  const paletteIds = new Set(PALETTE.map((c) => c.id));
  const actual = quantizeRgbaToGrid(rgba, size, size);
  assert.deepEqual(actual, expected);
  assert.equal(actual.every((cell) => cell === null || paletteIds.has(cell)), true);
});

test("quantizeRgbaToGrid downsamples 32x32 buffers via block averaging and respects custom palette", () => {
  const width = 32;
  const height = 32;
  const rgba = new Uint8ClampedArray(width * height * 4);

  // Fill entire image with off-orange by default.
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      setPixel(rgba, width, x, y, 240, 100, 10, 255);
    }
  }

  // Top-left 2x2 block: 3 opaque blue pixels + 1 transparent red pixel -> alpha-weighted average is blue.
  setPixel(rgba, width, 0, 0, 25, 113, 194, 255);
  setPixel(rgba, width, 1, 0, 25, 113, 194, 255);
  setPixel(rgba, width, 0, 1, 25, 113, 194, 255);
  setPixel(rgba, width, 1, 1, 255, 0, 0, 0);

  // Block (row 0, col 1): 3 transparent pixels + 1 opaque pixel -> avgAlpha = 63.75 < 128 -> null.
  setPixel(rgba, width, 2, 0, 255, 0, 0, 255);
  setPixel(rgba, width, 3, 0, 0, 0, 0, 0);
  setPixel(rgba, width, 2, 1, 0, 0, 0, 0);
  setPixel(rgba, width, 3, 1, 0, 0, 0, 0);

  const fullResult = quantizeRgbaToGrid(rgba, width, height);
  assert.equal(fullResult[0], "blue");
  assert.equal(fullResult[1], null);
  assert.equal(fullResult[2], "orange");

  const subset = PALETTE.filter((c) => c.id === "black" || c.id === "white");
  const subsetResult = quantizeRgbaToGrid(rgba, width, height, GRID_SIZE, subset);
  assert.equal(subsetResult[1], null);
  assert.equal(subsetResult.every((cell) => cell === null || cell === "black" || cell === "white"), true);

  // Empty palette or zero dimensions return blank grid.
  assert.deepEqual(quantizeRgbaToGrid(rgba, width, height, GRID_SIZE, []), createGrid());
  assert.deepEqual(quantizeRgbaToGrid(rgba, 0, height), createGrid());
  assert.deepEqual(quantizeRgbaToGrid(rgba, width, 0), createGrid());

  // Upsampling a 1x1 red pixel covers every cell in the 16x16 grid.
  const onePixel = new Uint8ClampedArray([224, 49, 49, 255]);
  const upsampled = quantizeRgbaToGrid(onePixel, 1, 1);
  assert.equal(upsampled.every((cell) => cell === "red"), true);
});

test("multi-cell brush stroke records one undo step and no-op stroke records zero steps", () => {
  let history = createHistory();

  // No-op stroke (painting null onto empty cells).
  history = beginStroke(history);
  const unchanged = paintInStroke(history, 0, null);
  assert.equal(unchanged, history);
  history = endStroke(unchanged);
  assert.equal(history.past.length, 0);
  assert.equal(history.strokeStart, null);

  // Multi-cell stroke paints 3 cells in one undo step.
  history = beginStroke(history);
  history = paintInStroke(history, 0, "red");
  history = paintInStroke(history, 1, "red");
  history = paintInStroke(history, 2, "red");
  history = endStroke(history);

  assert.equal(history.past.length, 1);
  assert.equal(history.strokeStart, null);
  assert.equal(buildBeadCountExport(history.present).counts.red, 3);

  const undone = undoHistory(history);
  assert.equal(undone.past.length, 0);
  assert.deepEqual(undone.present, createGrid());
});

test("five sequential strokes undo and redo back to exact grid states", () => {
  let history = createHistory();
  const snapshots = [history.present];

  const strokes = [
    { color: "red", indices: [0, 1] },
    { color: "blue", indices: [16, 17, 18] },
    { color: "yellow", indices: [32] },
    { color: "green", indices: [48, 49] },
    { color: null, indices: [1] },
  ];

  for (const stroke of strokes) {
    history = beginStroke(history);
    for (const index of stroke.indices) {
      history = paintInStroke(history, index, stroke.color);
    }
    history = endStroke(history);
    snapshots.push(history.present);
  }

  assert.equal(history.past.length, 5);
  assert.equal(history.future.length, 0);

  for (let i = 4; i >= 0; i -= 1) {
    history = undoHistory(history);
    assert.deepEqual(history.present, snapshots[i]);
  }
  assert.equal(history.past.length, 0);
  assert.equal(history.future.length, 5);
  assert.equal(undoHistory(history), history);

  for (let i = 1; i <= 5; i += 1) {
    history = redoHistory(history);
    assert.deepEqual(history.present, snapshots[i]);
  }
  assert.equal(history.past.length, 5);
  assert.equal(history.future.length, 0);
  assert.equal(redoHistory(history), history);
});

test("committing a new grid after undoing clears redo future", () => {
  let history = createHistory();
  history = commitGrid(history, paintCell(history.present, 0, "red"));
  history = commitGrid(history, paintCell(history.present, 1, "blue"));
  history = undoHistory(history);

  assert.equal(history.future.length, 1);

  const branchGrid = paintCell(history.present, 2, "green");
  history = commitGrid(history, branchGrid);

  assert.equal(history.future.length, 0);
  assert.deepEqual(history.present, branchGrid);
  assert.equal(history.past.length, 2);
});

test("quantized PNG import via commitGrid is undoable in one step", () => {
  let history = createHistory();
  history = commitGrid(history, paintCell(history.present, 5, "purple"));
  const beforeImport = history.present;

  const rgba = new Uint8ClampedArray(GRID_SIZE * GRID_SIZE * 4);
  for (let i = 0; i < GRID_SIZE * GRID_SIZE; i += 1) {
    setPixel(rgba, GRID_SIZE, i % GRID_SIZE, Math.floor(i / GRID_SIZE), 25, 113, 194, 255);
  }
  const imported = quantizeRgbaToGrid(rgba, GRID_SIZE, GRID_SIZE);

  history = commitGrid(history, imported);
  assert.equal(buildBeadCountExport(history.present).counts.blue, GRID_SIZE * GRID_SIZE);

  history = undoHistory(history);
  assert.deepEqual(history.present, beforeImport);
  assert.equal(buildBeadCountExport(history.present).counts.purple, 1);
});
