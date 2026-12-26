import assert from "node:assert/strict";
import { test } from "node:test";
import {
  GRID_SIZE,
  PALETTE,
  buildBeadCountExport,
  createGrid,
  formatBeadExportJson,
  paintCell,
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
