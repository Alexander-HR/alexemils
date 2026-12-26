import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_ACTIVE_PANELS,
  DEFAULT_PRESET_PALETTE,
  MAX_HISTORY,
  MAX_PALETTE_COLORS,
  PANEL_CELLS,
  PANEL_COUNT,
  PANEL_INDICES,
  PANEL_SIZE,
  PRESET_PALETTES,
  beginStroke,
  buildBeadSummary,
  buildPanelColorEntries,
  clearActivePanels,
  clearAllPanels,
  clearPanel,
  commitPanels,
  computeBoardLayout,
  createBoardHistory,
  createEmptyPanel,
  createPanels,
  endStroke,
  floodFill,
  formatBeadExportJson,
  formatHexLabel,
  getCellAtViewCoord,
  isHexColor,
  nearestPaletteColor,
  paintInStroke,
  paintPanelCell,
  paintViewCoords,
  panelsEqual,
  parseHexColor,
  quantizeRgbaToPanels,
  recolorHex,
  redoHistory,
  remapPanelsToPalette,
  undoHistory,
  viewCoordToPanelCell,
} from "./beading.ts";

const CLASSIC = DEFAULT_PRESET_PALETTE.colors;
const RED = parseHexColor("#e03131");
const BLUE = parseHexColor("#1971c2");
const YELLOW = parseHexColor("#fcc419");
const GREEN = parseHexColor("#2f9e44");
const PURPLE = parseHexColor("#7048e8");
const BLACK = parseHexColor("#1b1f23");
const WHITE = parseHexColor("#f8f9fa");
const ORANGE = parseHexColor("#f76707");

assert.ok(RED && BLUE && YELLOW && GREEN && PURPLE && BLACK && WHITE && ORANGE);

function setPixel(rgba, width, x, y, r, g, b, a = 255) {
  const offset = (y * width + x) * 4;
  rgba[offset] = r;
  rgba[offset + 1] = g;
  rgba[offset + 2] = b;
  rgba[offset + 3] = a;
}

function fillRgba(width, height, r, g, b, a = 255) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      setPixel(rgba, width, x, y, r, g, b, a);
    }
  }
  return rgba;
}

test("hex color parsing, validation, and formatting", () => {
  assert.equal(parseHexColor("#AbC"), "#aabbcc");
  assert.equal(parseHexColor("f08"), "#ff0088");
  assert.equal(parseHexColor("  #1B1F23  "), "#1b1f23");
  assert.equal(parseHexColor("2f9e44"), "#2f9e44");

  assert.equal(parseHexColor(""), null);
  assert.equal(parseHexColor("#12"), null);
  assert.equal(parseHexColor("#1234"), null);
  assert.equal(parseHexColor("#12345"), null);
  assert.equal(parseHexColor("#1234567"), null);
  assert.equal(parseHexColor("#gggggg"), null);
  assert.equal(parseHexColor("rgb(0, 0, 0)"), null);

  assert.equal(isHexColor("#1b1f23"), true);
  assert.equal(isHexColor("#1B1F23"), false);
  assert.equal(isHexColor("#abc"), false);
  assert.equal(isHexColor("1b1f23"), false);
  assert.equal(isHexColor(null), false);
  assert.equal(isHexColor(123), false);

  assert.equal(formatHexLabel(RED), "#E03131");
});

test("constants and preset palettes are well-formed", () => {
  assert.equal(PANEL_SIZE, 30);
  assert.equal(PANEL_COUNT, 4);
  assert.equal(PANEL_CELLS, 900);
  assert.equal(MAX_HISTORY, 100);
  assert.equal(MAX_PALETTE_COLORS, 64);
  assert.deepEqual(PANEL_INDICES, [0, 1, 2, 3]);
  assert.deepEqual(DEFAULT_ACTIVE_PANELS, [true, true, true, true]);

  assert.deepEqual(
    PRESET_PALETTES.map((p) => p.id),
    ["classic", "pastel", "earth", "grayscale"],
  );
  assert.equal(PRESET_PALETTES[0].colors.length, 8);
  assert.equal(PRESET_PALETTES[1].colors.length, 8);
  assert.equal(PRESET_PALETTES[2].colors.length, 8);
  assert.equal(PRESET_PALETTES[3].colors.length, 6);

  for (const palette of PRESET_PALETTES) {
    for (const swatch of palette.colors) {
      assert.equal(isHexColor(swatch.hex), true);
    }
  }
});

test("computeBoardLayout builds tight bounding boxes for 2x2, 4x1, 1x4, toggled panels, and single-panel focus", () => {
  assert.deepEqual(
    computeBoardLayout("2x2", DEFAULT_ACTIVE_PANELS, { kind: "full" }),
    {
      viewCols: 60,
      viewRows: 60,
      slots: [
        { panel: 0, colOffset: 0, rowOffset: 0 },
        { panel: 1, colOffset: 30, rowOffset: 0 },
        { panel: 2, colOffset: 0, rowOffset: 30 },
        { panel: 3, colOffset: 30, rowOffset: 30 },
      ],
    },
  );

  assert.deepEqual(
    computeBoardLayout("4x1", DEFAULT_ACTIVE_PANELS, { kind: "full" }),
    {
      viewCols: 120,
      viewRows: 30,
      slots: [
        { panel: 0, colOffset: 0, rowOffset: 0 },
        { panel: 1, colOffset: 30, rowOffset: 0 },
        { panel: 2, colOffset: 60, rowOffset: 0 },
        { panel: 3, colOffset: 90, rowOffset: 0 },
      ],
    },
  );

  assert.deepEqual(
    computeBoardLayout("1x4", DEFAULT_ACTIVE_PANELS, { kind: "full" }),
    {
      viewCols: 30,
      viewRows: 120,
      slots: [
        { panel: 0, colOffset: 0, rowOffset: 0 },
        { panel: 1, colOffset: 0, rowOffset: 30 },
        { panel: 2, colOffset: 0, rowOffset: 60 },
        { panel: 3, colOffset: 0, rowOffset: 90 },
      ],
    },
  );

  // Toggled subsets collapse leading empty rows/cols while keeping gaps between active panels.
  assert.deepEqual(
    computeBoardLayout("2x2", [false, false, false, true], { kind: "full" }),
    {
      viewCols: 30,
      viewRows: 30,
      slots: [{ panel: 3, colOffset: 0, rowOffset: 0 }],
    },
  );

  assert.deepEqual(
    computeBoardLayout("4x1", [false, true, false, true], { kind: "full" }),
    {
      viewCols: 90,
      viewRows: 30,
      slots: [
        { panel: 1, colOffset: 0, rowOffset: 0 },
        { panel: 3, colOffset: 60, rowOffset: 0 },
      ],
    },
  );

  assert.deepEqual(
    computeBoardLayout("1x4", [false, true, true, false], { kind: "full" }),
    {
      viewCols: 30,
      viewRows: 60,
      slots: [
        { panel: 1, colOffset: 0, rowOffset: 0 },
        { panel: 2, colOffset: 0, rowOffset: 30 },
      ],
    },
  );

  // No active panels produces an empty 0x0 layout.
  assert.deepEqual(
    computeBoardLayout("2x2", [false, false, false, false], { kind: "full" }),
    { viewCols: 0, viewRows: 0, slots: [] },
  );

  // Single-panel focus always yields a 30x30 layout for that panel, regardless of activePanels.
  assert.deepEqual(
    computeBoardLayout("4x1", [true, false, false, false], {
      kind: "panel",
      panel: 2,
    }),
    {
      viewCols: 30,
      viewRows: 30,
      slots: [{ panel: 2, colOffset: 0, rowOffset: 0 }],
    },
  );
});

test("viewCoordToPanelCell and getCellAtViewCoord map coords and reject gaps/out-of-bounds", () => {
  const layout = computeBoardLayout("2x2", [true, false, false, true], {
    kind: "full",
  });
  let panels = createPanels();
  panels = paintPanelCell(panels, 0, 29, RED);
  panels = paintPanelCell(panels, 3, 0, BLUE);

  assert.deepEqual(viewCoordToPanelCell(layout, 29, 0), {
    panel: 0,
    cellIndex: 29,
  });
  assert.deepEqual(viewCoordToPanelCell(layout, 30, 30), {
    panel: 3,
    cellIndex: 0,
  });
  assert.equal(getCellAtViewCoord(panels, layout, 29, 0), RED);
  assert.equal(getCellAtViewCoord(panels, layout, 30, 30), BLUE);
  assert.equal(getCellAtViewCoord(panels, layout, 0, 0), null);

  // Inactive gap (top-right and bottom-left quadrants) and out-of-bounds.
  assert.equal(viewCoordToPanelCell(layout, 30, 0), null);
  assert.equal(viewCoordToPanelCell(layout, 0, 30), null);
  assert.equal(getCellAtViewCoord(panels, layout, 30, 0), undefined);
  assert.equal(viewCoordToPanelCell(layout, -1, 0), null);
  assert.equal(viewCoordToPanelCell(layout, 60, 0), null);
  assert.equal(viewCoordToPanelCell(layout, 1.5, 0), null);
});

test("paintPanelCell, paintViewCoords, and clear helpers preserve references on no-op", () => {
  const empty = createPanels();
  assert.equal(empty.length, 4);
  assert.equal(empty[0].length, PANEL_CELLS);
  assert.equal(panelsEqual(empty, createPanels()), true);
  assert.equal(paintPanelCell(empty, 0, -1, RED), empty);
  assert.equal(paintPanelCell(empty, 0, PANEL_CELLS, RED), empty);
  assert.equal(paintPanelCell(empty, 0, 0, null), empty);

  const layout = computeBoardLayout("2x2", DEFAULT_ACTIVE_PANELS, {
    kind: "full",
  });
  const painted = paintViewCoords(
    empty,
    layout,
    [
      { col: 0, row: 0 },
      { col: 30, row: 0 },
      { col: 60, row: 0 },
    ],
    GREEN,
  );
  assert.equal(painted[0][0], GREEN);
  assert.equal(painted[1][0], GREEN);
  assert.equal(painted[2], empty[2]);
  assert.equal(painted[3], empty[3]);
  assert.equal(
    paintViewCoords(painted, layout, [{ col: 0, row: 0 }], GREEN),
    painted,
  );

  // clearPanel clears only the target panel; no-op on empty panel.
  const clearedOne = clearPanel(painted, 0);
  assert.equal(clearedOne[0][0], null);
  assert.equal(clearedOne[1][0], GREEN);
  assert.equal(clearPanel(clearedOne, 0), clearedOne);

  // clearActivePanels leaves inactive panels untouched.
  const withTwo = paintPanelCell(clearedOne, 2, 10, PURPLE);
  const afterClearActive = clearActivePanels(withTwo, [
    false,
    false,
    true,
    false,
  ]);
  assert.equal(afterClearActive[1][0], GREEN);
  assert.equal(afterClearActive[2][10], null);
  assert.equal(
    clearActivePanels(afterClearActive, [false, false, true, false]),
    afterClearActive,
  );

  // clearAllPanels returns fresh blank panels.
  const allCleared = clearAllPanels();
  assert.equal(panelsEqual(allCleared, createPanels()), true);
  assert.deepEqual(allCleared[0], createEmptyPanel());
});

test("stroke batching, commitPanels, undo/redo, and MAX_HISTORY cap", () => {
  const layout = computeBoardLayout("2x2", DEFAULT_ACTIVE_PANELS, {
    kind: "full",
  });
  let history = createBoardHistory();

  // No-op stroke records zero history entries.
  history = beginStroke(history);
  const unchanged = paintInStroke(history, layout, [{ col: 0, row: 0 }], null);
  assert.equal(unchanged, history);
  history = endStroke(unchanged);
  assert.equal(history.past.length, 0);
  assert.equal(history.strokeStart, null);

  // Multi-panel stroke records a single undo step.
  history = beginStroke(history);
  history = paintInStroke(
    history,
    layout,
    [
      { col: 29, row: 0 },
      { col: 30, row: 0 },
    ],
    RED,
  );
  history = paintInStroke(history, layout, [{ col: 31, row: 0 }], RED);
  history = endStroke(history);

  assert.equal(history.past.length, 1);
  assert.equal(getCellAtViewCoord(history.present, layout, 29, 0), RED);
  assert.equal(getCellAtViewCoord(history.present, layout, 30, 0), RED);
  assert.equal(getCellAtViewCoord(history.present, layout, 31, 0), RED);

  // Undo restores blank board; redo restores all 3 beads.
  const undone = undoHistory(history);
  assert.equal(panelsEqual(undone.present, createPanels()), true);
  assert.equal(undoHistory(undone), undone);

  const redone = redoHistory(undone);
  assert.equal(panelsEqual(redone.present, history.present), true);
  assert.equal(redoHistory(redone), redone);

  // Branching commit after undo clears redo future.
  const branched = commitPanels(
    undone,
    paintPanelCell(undone.present, 0, 5, BLUE),
  );
  assert.equal(branched.future.length, 0);
  assert.equal(branched.present[0][5], BLUE);

  // History past stack caps at MAX_HISTORY.
  let capped = createBoardHistory();
  for (let i = 0; i < MAX_HISTORY + 15; i += 1) {
    capped = commitPanels(capped, paintPanelCell(capped.present, 0, i, YELLOW));
  }
  assert.equal(capped.past.length, MAX_HISTORY);
});

test("floodFill flows across active panel seams, stops at barriers and inactive gaps, and stays bounded in single-panel focus", () => {
  // 1. Cross-seam fill in 2x2 full view, enclosed by a vertical barrier at col=32.
  const full2x2 = computeBoardLayout("2x2", DEFAULT_ACTIVE_PANELS, {
    kind: "full",
  });
  let panels = createPanels();
  for (let row = 0; row < 60; row += 1) {
    panels = paintViewCoords(panels, full2x2, [{ col: 32, row }], BLACK);
  }
  const filledAcrossSeam = floodFill(panels, full2x2, 29, 10, RED);
  assert.equal(getCellAtViewCoord(filledAcrossSeam, full2x2, 0, 0), RED);
  assert.equal(getCellAtViewCoord(filledAcrossSeam, full2x2, 29, 10), RED);
  assert.equal(getCellAtViewCoord(filledAcrossSeam, full2x2, 30, 10), RED);
  assert.equal(getCellAtViewCoord(filledAcrossSeam, full2x2, 31, 59), RED);
  // Barrier and right side stay untouched.
  assert.equal(getCellAtViewCoord(filledAcrossSeam, full2x2, 32, 10), BLACK);
  assert.equal(getCellAtViewCoord(filledAcrossSeam, full2x2, 33, 10), null);

  // 2. No-op when filling with same color or out-of-bounds.
  assert.equal(floodFill(filledAcrossSeam, full2x2, 29, 10, RED), filledAcrossSeam);
  assert.equal(floodFill(filledAcrossSeam, full2x2, -1, 0, BLUE), filledAcrossSeam);

  // 3. Inactive gap blocks flood fill in 4x1 ([true, false, true, false]).
  const gapped4x1 = computeBoardLayout("4x1", [true, false, true, false], {
    kind: "full",
  });
  const filledWithGap = floodFill(createPanels(), gapped4x1, 5, 5, GREEN);
  assert.equal(filledWithGap[0].every((c) => c === GREEN), true);
  assert.equal(filledWithGap[1].every((c) => c === null), true);
  assert.equal(filledWithGap[2].every((c) => c === null), true);
  // Starting inside the inactive gap is a no-op.
  assert.equal(floodFill(filledWithGap, gapped4x1, 35, 5, BLUE), filledWithGap);

  // 4. Single-panel focus keeps fill strictly within the focused panel.
  const panel0View = computeBoardLayout("2x2", DEFAULT_ACTIVE_PANELS, {
    kind: "panel",
    panel: 0,
  });
  const focusedFill = floodFill(createPanels(), panel0View, 29, 15, PURPLE);
  assert.equal(focusedFill[0].every((c) => c === PURPLE), true);
  assert.equal(focusedFill[1].every((c) => c === null), true);
  assert.equal(focusedFill[2].every((c) => c === null), true);
  assert.equal(focusedFill[3].every((c) => c === null), true);

  // 5. Flood-erasing (color = null) clears only the connected colored region.
  const erased = floodFill(focusedFill, panel0View, 0, 0, null);
  assert.equal(erased[0].every((c) => c === null), true);
});

test("recolorHex live-updates matching beads across all four panels and no-ops when unchanged", () => {
  const custom = parseHexColor("#123456");
  const replacement = parseHexColor("#abcdef");
  assert.ok(custom && replacement);

  let panels = createPanels();
  panels = paintPanelCell(panels, 0, 0, custom);
  panels = paintPanelCell(panels, 0, 1, RED);
  panels = paintPanelCell(panels, 3, 899, custom);

  const recolored = recolorHex(panels, custom, replacement);
  assert.equal(recolored[0][0], replacement);
  assert.equal(recolored[0][1], RED);
  assert.equal(recolored[3][899], replacement);
  // Untouched panels keep their references.
  assert.equal(recolored[1], panels[1]);
  assert.equal(recolored[2], panels[2]);

  // No-op when fromHex === toHex or no cells match.
  assert.equal(recolorHex(recolored, replacement, replacement), recolored);
  assert.equal(recolorHex(recolored, custom, BLUE), recolored);
});

test("nearestPaletteColor and remapPanelsToPalette snap beads to nearest palette swatches", () => {
  assert.equal(nearestPaletteColor(235, 35, 40, CLASSIC), RED);
  assert.equal(nearestPaletteColor(20, 105, 210, CLASSIC), BLUE);
  assert.equal(nearestPaletteColor(250, 200, 30, CLASSIC), YELLOW);
  assert.equal(nearestPaletteColor(0, 0, 0, []), null);

  const offRed = parseHexColor("#e82828");
  const offBlue = parseHexColor("#1464d2");
  assert.ok(offRed && offBlue);

  let panels = createPanels();
  panels = paintPanelCell(panels, 0, 0, offRed);
  panels = paintPanelCell(panels, 0, 1, GREEN);
  panels = paintPanelCell(panels, 1, 0, offBlue);

  // Scoped to active panels: panel 1 is inactive so its off-palette bead stays intact.
  const remappedActiveOnly = remapPanelsToPalette(panels, CLASSIC, [
    true,
    false,
    false,
    false,
  ]);
  assert.equal(remappedActiveOnly[0][0], RED);
  assert.equal(remappedActiveOnly[0][1], GREEN);
  assert.equal(remappedActiveOnly[1][0], offBlue);
  assert.equal(remappedActiveOnly[1], panels[1]);

  // Without activePanels filter, all 4 panels remap.
  const remappedAll = remapPanelsToPalette(panels, CLASSIC);
  assert.equal(remappedAll[0][0], RED);
  assert.equal(remappedAll[1][0], BLUE);

  // Already-remapped panels or empty palette return same reference.
  assert.equal(remapPanelsToPalette(remappedAll, CLASSIC), remappedAll);
  assert.equal(remapPanelsToPalette(panels, []), panels);
});

test("quantizeRgbaToPanels supports board vs panel targets, fit vs fill scaling, alpha threshold, and untouched inactive panels", () => {
  // 1. Board target with "fit" scaling: 60x30 red image into 60x60 2x2 board centers vertically at rows 15..44.
  const wideRed = fillRgba(60, 30, 235, 35, 40, 255);
  const fittedBoard = quantizeRgbaToPanels({
    rgba: wideRed,
    width: 60,
    height: 30,
    panels: createPanels(),
    arrangement: "2x2",
    activePanels: DEFAULT_ACTIVE_PANELS,
    target: { kind: "board" },
    scaling: "fit",
    palette: CLASSIC,
  });
  const full2x2 = computeBoardLayout("2x2", DEFAULT_ACTIVE_PANELS, {
    kind: "full",
  });
  assert.equal(getCellAtViewCoord(fittedBoard, full2x2, 0, 14), null);
  assert.equal(getCellAtViewCoord(fittedBoard, full2x2, 0, 15), RED);
  assert.equal(getCellAtViewCoord(fittedBoard, full2x2, 59, 44), RED);
  assert.equal(getCellAtViewCoord(fittedBoard, full2x2, 59, 45), null);

  // 2. Board target with "fill" scaling stretches the same 60x30 image over all 60x60 cells.
  const filledBoard = quantizeRgbaToPanels({
    rgba: wideRed,
    width: 60,
    height: 30,
    panels: createPanels(),
    arrangement: "2x2",
    activePanels: DEFAULT_ACTIVE_PANELS,
    target: { kind: "board" },
    scaling: "fill",
    palette: CLASSIC,
  });
  assert.equal(getCellAtViewCoord(filledBoard, full2x2, 0, 0), RED);
  assert.equal(getCellAtViewCoord(filledBoard, full2x2, 59, 59), RED);

  // 3. Inactive panels stay untouched during board import.
  let seed = createPanels();
  seed = paintPanelCell(seed, 1, 42, PURPLE);
  const partialBoard = quantizeRgbaToPanels({
    rgba: fillRgba(30, 30, 25, 113, 194, 255),
    width: 30,
    height: 30,
    panels: seed,
    arrangement: "2x2",
    activePanels: [true, false, false, false],
    target: { kind: "board" },
    scaling: "fill",
    palette: CLASSIC,
  });
  assert.equal(partialBoard[0].every((c) => c === BLUE), true);
  assert.equal(partialBoard[1], seed[1]);
  assert.equal(partialBoard[1][42], PURPLE);

  // 4. Single-panel target modifies only the targeted panel and respects alpha < 128 threshold.
  const panelRgba = fillRgba(60, 60, 40, 165, 70, 255);
  // Top-left 2x2 block: 3 opaque blue + 1 transparent red -> alpha-weighted blue.
  setPixel(panelRgba, 60, 0, 0, 25, 113, 194, 255);
  setPixel(panelRgba, 60, 1, 0, 25, 113, 194, 255);
  setPixel(panelRgba, 60, 0, 1, 25, 113, 194, 255);
  setPixel(panelRgba, 60, 1, 1, 255, 0, 0, 0);
  // Block (col 1, row 0): 1 opaque + 3 transparent -> avgAlpha = 63.75 < 128 -> null.
  setPixel(panelRgba, 60, 2, 0, 255, 0, 0, 255);
  setPixel(panelRgba, 60, 3, 0, 0, 0, 0, 0);
  setPixel(panelRgba, 60, 2, 1, 0, 0, 0, 0);
  setPixel(panelRgba, 60, 3, 1, 0, 0, 0, 0);

  const singlePanelImport = quantizeRgbaToPanels({
    rgba: panelRgba,
    width: 60,
    height: 60,
    panels: seed,
    arrangement: "2x2",
    activePanels: DEFAULT_ACTIVE_PANELS,
    target: { kind: "panel", panel: 2 },
    scaling: "fill",
    palette: CLASSIC,
  });
  assert.equal(singlePanelImport[2][0], BLUE);
  assert.equal(singlePanelImport[2][1], null);
  assert.equal(singlePanelImport[2][2], GREEN);
  assert.equal(singlePanelImport[0], seed[0]);
  assert.equal(singlePanelImport[1], seed[1]);
  assert.equal(singlePanelImport[3], seed[3]);

  // 5. Degenerate inputs (no active panels, empty palette, zero dimensions) return panels unchanged.
  assert.equal(
    quantizeRgbaToPanels({
      rgba: wideRed,
      width: 60,
      height: 30,
      panels: seed,
      arrangement: "2x2",
      activePanels: [false, false, false, false],
      target: { kind: "board" },
      scaling: "fit",
      palette: CLASSIC,
    }),
    seed,
  );
  assert.equal(
    quantizeRgbaToPanels({
      rgba: wideRed,
      width: 60,
      height: 30,
      panels: seed,
      arrangement: "2x2",
      activePanels: DEFAULT_ACTIVE_PANELS,
      target: { kind: "board" },
      scaling: "fit",
      palette: [],
    }),
    seed,
  );
  assert.equal(
    quantizeRgbaToPanels({
      rgba: wideRed,
      width: 0,
      height: 30,
      panels: seed,
      arrangement: "2x2",
      activePanels: DEFAULT_ACTIVE_PANELS,
      target: { kind: "board" },
      scaling: "fit",
      palette: CLASSIC,
    }),
    seed,
  );
});

test("buildBeadSummary, buildPanelColorEntries, and formatBeadExportJson track active/inactive panels and off-palette colors", () => {
  const customA = parseHexColor("#aa00ff");
  const customB = parseHexColor("#00ffaa");
  const customC = parseHexColor("#112233");
  assert.ok(customA && customB && customC);

  let panels = createPanels();
  // Panel 0 (active): 2 red, 2 customA, 1 customB.
  panels = paintPanelCell(panels, 0, 0, RED);
  panels = paintPanelCell(panels, 0, 1, RED);
  panels = paintPanelCell(panels, 0, 2, customA);
  panels = paintPanelCell(panels, 0, 3, customA);
  panels = paintPanelCell(panels, 0, 4, customB);
  // Panel 1 (inactive): 1 blue, 1 customC — excluded from board totals, preserved in per-panel summary.
  panels = paintPanelCell(panels, 1, 0, BLUE);
  panels = paintPanelCell(panels, 1, 1, customC);
  // Panel 2 (active): 1 customB (so customB ties customA at 2, sorted by hex ascending: #00ffaa before #aa00ff).
  panels = paintPanelCell(panels, 2, 0, customB);
  panels = paintPanelCell(panels, 2, 1, ORANGE);

  const activePanels = [true, false, true, false];
  const summary = buildBeadSummary(panels, activePanels, CLASSIC);

  assert.equal(summary.totalBeads, 7);
  assert.equal(summary.activeCapacity, 2 * PANEL_CELLS);
  assert.equal(summary.countsByHex[RED], 2);
  assert.equal(summary.countsByHex[ORANGE], 1);
  assert.equal(summary.countsByHex[BLUE], undefined);
  assert.equal(summary.countsByHex[customA], 2);
  assert.equal(summary.countsByHex[customB], 2);
  assert.equal(summary.countsByHex[customC], undefined);

  // Palette swatches come first in palette order (including 0-count swatches), followed by off-palette sorted by count desc then hex asc.
  assert.equal(summary.colors.length, CLASSIC.length + 2);
  for (let i = 0; i < CLASSIC.length; i += 1) {
    assert.equal(summary.colors[i].hex, CLASSIC[i].hex);
    assert.equal(summary.colors[i].name, CLASSIC[i].name);
    assert.equal(summary.colors[i].inPalette, true);
  }
  assert.deepEqual(summary.colors.slice(CLASSIC.length), [
    { hex: customB, name: "#00FFAA", count: 2, inPalette: false },
    { hex: customA, name: "#AA00FF", count: 2, inPalette: false },
  ]);

  // Inactive panel 1 still reports its own counts and panel-scoped entries.
  assert.equal(summary.panels[1].panel, 1);
  assert.equal(summary.panels[1].active, false);
  assert.equal(summary.panels[1].totalBeads, 2);
  const panel1Entries = buildPanelColorEntries(summary.panels[1], CLASSIC);
  assert.equal(panel1Entries.length, CLASSIC.length + 1);
  assert.deepEqual(panel1Entries[CLASSIC.length], {
    hex: customC,
    name: "#112233",
    count: 1,
    inPalette: false,
  });

  // Export JSON structure and 1-based panel numbering.
  const exported = JSON.parse(
    formatBeadExportJson(panels, activePanels, "4x1", CLASSIC),
  );
  assert.equal(exported.panelSize, 30);
  assert.equal(exported.arrangement, "4x1");
  assert.deepEqual(exported.activePanels, [true, false, true, false]);
  assert.equal(exported.totalBeads, 7);
  assert.equal(exported.colors.length, CLASSIC.length + 2);
  assert.equal(
    exported.colors.reduce((acc, entry) => acc + entry.count, 0),
    exported.totalBeads,
  );
  assert.equal(exported.panels.length, 4);
  assert.deepEqual(
    exported.panels.map((p) => p.panel),
    [1, 2, 3, 4],
  );
  assert.equal(exported.panels[0].active, true);
  assert.equal(exported.panels[0].totalBeads, 5);
  assert.equal(exported.panels[1].active, false);
  assert.equal(exported.panels[1].totalBeads, 2);
  assert.equal(exported.panels[1].counts[customC], 1);
});
