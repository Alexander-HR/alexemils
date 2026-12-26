import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import {
  DEFAULT_ACTIVE_PANELS,
  DEFAULT_PRESET_PALETTE,
  MAX_PALETTE_COLORS,
  computeBoardLayout,
  createPanels,
  getCellAtViewCoord,
  isHexColor,
  nearestPaletteColor,
  paintPanelCell,
  parseHexColor,
  quantizeRgbaToPanels,
} from "./beading.ts";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      specifier === "./beading" &&
      (context.parentURL?.endsWith("/pngImport.ts") ||
        context.parentURL?.endsWith("/paletteData.ts"))
    ) {
      return nextResolve("./beading.ts", context);
    }
    if (
      specifier === "./paletteData" &&
      context.parentURL?.endsWith("/pngImport.ts")
    ) {
      return nextResolve("./paletteData.ts", context);
    }
    return nextResolve(specifier, context);
  },
});

const {
  NEAR_IDENTICAL_OKLAB_DIST_SQ,
  applyImportOverrides,
  buildImportedPalette,
  hexToRgb,
  nearestPaletteColorOklab,
  oklabDistanceSq,
  quantizeSampledGrid,
  rgbToHex,
  sampleRgbaToGrid,
  srgbToOklab,
} = await import("./pngImport.ts");

const CLASSIC = DEFAULT_PRESET_PALETTE.colors;

function mustHex(raw) {
  const parsed = parseHexColor(raw);
  assert.notEqual(parsed, null);
  return parsed;
}

const RED = mustHex("#e03131");
const BLUE = mustHex("#1971c2");
const YELLOW = mustHex("#fcc419");
const GREEN = mustHex("#2f9e44");
const PURPLE = mustHex("#7048e8");
const BLACK = mustHex("#1b1f23");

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

function paintRect(rgba, width, x0, y0, w, h, r, g, b, a = 255) {
  for (let y = y0; y < y0 + h; y += 1) {
    for (let x = x0; x < x0 + w; x += 1) {
      setPixel(rgba, width, x, y, r, g, b, a);
    }
  }
}

test("OKLab color utilities convert cleanly and match perceptually closer colors", () => {
  const blackLab = srgbToOklab({ r: 0, g: 0, b: 0 });
  const whiteLab = srgbToOklab({ r: 255, g: 255, b: 255 });
  assert.ok(Math.abs(blackLab.L) < 1e-6);
  assert.ok(Math.abs(whiteLab.L - 1) < 1e-5);
  assert.equal(oklabDistanceSq(blackLab, blackLab), 0);
  assert.ok(oklabDistanceSq(blackLab, whiteLab) > 0.9);

  const hex = rgbToHex({ r: 25, g: 113, b: 194 });
  assert.equal(hex, BLUE);
  assert.equal(isHexColor(hex), true);
  assert.deepEqual(hexToRgb(hex), { r: 25, g: 113, b: 194 });
  assert.equal(rgbToHex({ r: -10, g: 300, b: 127.6 }), mustHex("#00ff80"));

  assert.equal(nearestPaletteColorOklab({ r: 255, g: 0, b: 0 }, []), null);
  assert.equal(nearestPaletteColorOklab({ r: 230, g: 40, b: 40 }, CLASSIC), RED);
  assert.equal(nearestPaletteColorOklab({ r: 30, g: 115, b: 200 }, CLASSIC), BLUE);

  const perceptualPalette = [
    { id: "light-green", name: "Light Green", hex: mustHex("#80c680") },
    { id: "periwinkle", name: "Periwinkle", hex: mustHex("#8080d0") },
  ];
  assert.equal(nearestPaletteColor(128, 128, 128, perceptualPalette), mustHex("#80c680"));
  assert.equal(
    nearestPaletteColorOklab({ r: 128, g: 128, b: 128 }, perceptualPalette),
    mustHex("#8080d0"),
  );
});

test("crisp sampling picks dominant cluster without blending edges while photo averages qualifying pixels", () => {
  const rgba = fillRgba(60, 60, 240, 20, 20, 255);
  setPixel(rgba, 60, 0, 0, 240, 20, 20, 255);
  setPixel(rgba, 60, 1, 0, 242, 21, 20, 255);
  setPixel(rgba, 60, 0, 1, 240, 20, 20, 255);
  setPixel(rgba, 60, 1, 1, 20, 20, 240, 255);

  const crisp = sampleRgbaToGrid({
    rgba,
    width: 60,
    height: 60,
    arrangement: "2x2",
    activePanels: DEFAULT_ACTIVE_PANELS,
    target: { kind: "panel", panel: 0 },
    sizing: { scaling: "fill", scalePercent: 100 },
    samplingMode: "crisp",
    backgroundRemoval: { kind: "none" },
  });

  const photo = sampleRgbaToGrid({
    rgba,
    width: 60,
    height: 60,
    arrangement: "2x2",
    activePanels: DEFAULT_ACTIVE_PANELS,
    target: { kind: "panel", panel: 0 },
    sizing: { scaling: "fill", scalePercent: 100 },
    samplingMode: "photo",
    backgroundRemoval: { kind: "none" },
  });

  assert.deepEqual(crisp.cells[0], { r: 240, g: 20, b: 20 });
  assert.deepEqual(photo.cells[0], { r: 186, g: 20, b: 75 });
});

test("fringe-free sampling ignores semi-transparent anti-aliased pixels below alpha threshold", () => {
  const rgba = fillRgba(60, 60, 0, 0, 0, 0);
  setPixel(rgba, 60, 0, 0, 255, 220, 0, 255);
  setPixel(rgba, 60, 1, 0, 255, 220, 0, 255);
  setPixel(rgba, 60, 0, 1, 255, 220, 0, 255);
  setPixel(rgba, 60, 1, 1, 0, 0, 0, 90);

  setPixel(rgba, 60, 2, 0, 255, 220, 0, 255);
  setPixel(rgba, 60, 3, 0, 0, 0, 0, 0);
  setPixel(rgba, 60, 2, 1, 0, 0, 0, 0);
  setPixel(rgba, 60, 3, 1, 0, 0, 0, 0);

  for (const samplingMode of ["crisp", "photo"]) {
    const sampled = sampleRgbaToGrid({
      rgba,
      width: 60,
      height: 60,
      arrangement: "2x2",
      activePanels: DEFAULT_ACTIVE_PANELS,
      target: { kind: "panel", panel: 0 },
      sizing: { scaling: "fill", scalePercent: 100 },
      samplingMode,
      backgroundRemoval: { kind: "none" },
      alphaThreshold: 128,
    });

    assert.deepEqual(sampled.cells[0], { r: 255, g: 220, b: 0 });
    assert.equal(sampled.cells[1], null);
  }
});

test("corner flood-fill removes exterior background while preserving enclosed interior of the same color", () => {
  const rgba = fillRgba(30, 30, 255, 255, 255, 255);
  paintRect(rgba, 30, 6, 6, 18, 18, 20, 20, 20, 255);
  paintRect(rgba, 30, 10, 10, 10, 10, 255, 255, 255, 255);
  setPixel(rgba, 30, 29, 29, 220, 30, 30, 255);
  const originalSnapshot = rgba.slice();

  const sampled = sampleRgbaToGrid({
    rgba,
    width: 30,
    height: 30,
    arrangement: "2x2",
    activePanels: DEFAULT_ACTIVE_PANELS,
    target: { kind: "panel", panel: 0 },
    sizing: { scaling: "fill", scalePercent: 100 },
    samplingMode: "crisp",
    backgroundRemoval: { kind: "corner-flood", tolerance: 15 },
  });

  assert.deepEqual(rgba, originalSnapshot);
  assert.equal(sampled.cells[0], null);
  assert.equal(sampled.cells[2 * 30 + 2], null);
  assert.deepEqual(sampled.cells[6 * 30 + 6], { r: 20, g: 20, b: 20 });
  assert.deepEqual(sampled.cells[15 * 30 + 15], { r: 255, g: 255, b: 255 });
  assert.deepEqual(sampled.cells[29 * 30 + 29], { r: 220, g: 30, b: 30 });

  const transparentCorners = fillRgba(30, 30, 0, 0, 0, 0);
  paintRect(transparentCorners, 30, 10, 10, 10, 10, 255, 255, 255, 255);
  const preservedWhite = sampleRgbaToGrid({
    rgba: transparentCorners,
    width: 30,
    height: 30,
    arrangement: "2x2",
    activePanels: DEFAULT_ACTIVE_PANELS,
    target: { kind: "panel", panel: 0 },
    sizing: { scaling: "fill", scalePercent: 100 },
    samplingMode: "crisp",
    backgroundRemoval: { kind: "corner-flood", tolerance: 30 },
  });
  assert.equal(preservedWhite.cells[0], null);
  assert.deepEqual(preservedWhite.cells[15 * 30 + 15], {
    r: 255,
    g: 255,
    b: 255,
  });
});

test("extract quantization is deterministic, preserves small high-contrast accents, and respects unique color shortcuts", () => {
  const rgba = fillRgba(30, 30, 250, 215, 30, 255);
  paintRect(rgba, 30, 0, 15, 30, 15, 240, 200, 25, 255);
  paintRect(rgba, 30, 0, 24, 30, 6, 232, 190, 20, 255);
  setPixel(rgba, 30, 10, 10, 10, 10, 10, 255);
  setPixel(rgba, 30, 19, 10, 10, 10, 10, 255);
  setPixel(rgba, 30, 8, 16, 230, 30, 30, 255);
  setPixel(rgba, 30, 21, 16, 230, 30, 30, 255);

  const sampled = sampleRgbaToGrid({
    rgba,
    width: 30,
    height: 30,
    arrangement: "2x2",
    activePanels: DEFAULT_ACTIVE_PANELS,
    target: { kind: "panel", panel: 0 },
    sizing: { scaling: "fill", scalePercent: 100 },
    samplingMode: "crisp",
    backgroundRemoval: { kind: "none" },
  });

  const firstRun = quantizeSampledGrid({
    sampled,
    colorMode: { kind: "extract", maxColors: 3 },
    samplingMode: "crisp",
    dithering: "none",
    palette: CLASSIC,
  });

  const secondRun = quantizeSampledGrid({
    sampled,
    colorMode: { kind: "extract", maxColors: 3 },
    samplingMode: "crisp",
    dithering: "none",
    palette: CLASSIC,
  });

  assert.deepEqual(firstRun, secondRun);
  assert.equal(firstRun.extractedHexes.length, 3);
  assert.equal(firstRun.baseCells[10 * 30 + 10], mustHex("#0a0a0a"));
  assert.equal(firstRun.baseCells[16 * 30 + 8], mustHex("#e61e1e"));
  assert.equal(firstRun.extractedHexes[0], mustHex("#fad71e"));

  const preservedAll = quantizeSampledGrid({
    sampled,
    colorMode: { kind: "extract", maxColors: 8 },
    samplingMode: "crisp",
    dithering: "none",
    palette: CLASSIC,
  });
  assert.equal(preservedAll.extractedHexes.length, 5);
  assert.ok(preservedAll.extractedHexes.includes(mustHex("#fad71e")));
  assert.ok(preservedAll.extractedHexes.includes(mustHex("#f0c819")));
  assert.ok(preservedAll.extractedHexes.includes(mustHex("#e8be14")));
  assert.ok(preservedAll.extractedHexes.includes(mustHex("#0a0a0a")));
  assert.ok(preservedAll.extractedHexes.includes(mustHex("#e61e1e")));
});

test("snap-palette mode matches active palette and enforces maxColors when smaller than palette length", () => {
  const rgba = fillRgba(30, 30, 224, 49, 49, 255);
  paintRect(rgba, 30, 0, 10, 30, 10, 25, 113, 194, 255);
  paintRect(rgba, 30, 0, 20, 30, 5, 47, 158, 68, 255);
  paintRect(rgba, 30, 0, 25, 30, 5, 252, 196, 25, 255);
  setPixel(rgba, 30, 0, 0, 112, 72, 232, 255);

  const sampled = sampleRgbaToGrid({
    rgba,
    width: 30,
    height: 30,
    arrangement: "2x2",
    activePanels: DEFAULT_ACTIVE_PANELS,
    target: { kind: "panel", panel: 0 },
    sizing: { scaling: "fill", scalePercent: 100 },
    samplingMode: "crisp",
    backgroundRemoval: { kind: "none" },
  });

  const fullSnap = quantizeSampledGrid({
    sampled,
    colorMode: { kind: "snap-palette", maxColors: CLASSIC.length },
    samplingMode: "crisp",
    dithering: "none",
    palette: CLASSIC,
  });
  const paletteSet = new Set(CLASSIC.map((swatch) => swatch.hex));
  assert.equal(fullSnap.extractedHexes.length, 5);
  for (const hex of fullSnap.extractedHexes) {
    assert.equal(paletteSet.has(hex), true);
  }

  const cappedSnap = quantizeSampledGrid({
    sampled,
    colorMode: { kind: "snap-palette", maxColors: 3 },
    samplingMode: "crisp",
    dithering: "none",
    palette: CLASSIC,
  });
  assert.equal(cappedSnap.extractedHexes.length, 3);
  for (const hex of cappedSnap.extractedHexes) {
    assert.equal(paletteSet.has(hex), true);
  }

  const emptyPaletteResult = quantizeSampledGrid({
    sampled,
    colorMode: { kind: "snap-palette", maxColors: 4 },
    samplingMode: "crisp",
    dithering: "none",
    palette: [],
  });
  assert.deepEqual(emptyPaletteResult.extractedHexes, []);
  assert.equal(
    emptyPaletteResult.baseCells.every((cell) => cell === null),
    true,
  );
});

test("floyd-steinberg and atkinson dithering differ from none and never propagate across null gaps", () => {
  const bwPalette = [
    { id: "black", name: "Black", hex: mustHex("#000000") },
    { id: "white", name: "White", hex: mustHex("#ffffff") },
  ];
  const rgba = fillRgba(30, 30, 140, 140, 140, 255);
  paintRect(rgba, 30, 0, 0, 30, 2, 0, 0, 0, 0);
  paintRect(rgba, 30, 14, 0, 2, 30, 0, 0, 0, 0);

  const sampled = sampleRgbaToGrid({
    rgba,
    width: 30,
    height: 30,
    arrangement: "2x2",
    activePanels: DEFAULT_ACTIVE_PANELS,
    target: { kind: "panel", panel: 0 },
    sizing: { scaling: "fill", scalePercent: 100 },
    samplingMode: "photo",
    backgroundRemoval: { kind: "none" },
  });

  const none = quantizeSampledGrid({
    sampled,
    colorMode: { kind: "snap-palette", maxColors: 2 },
    samplingMode: "photo",
    dithering: "none",
    palette: bwPalette,
  });
  const floyd = quantizeSampledGrid({
    sampled,
    colorMode: { kind: "snap-palette", maxColors: 2 },
    samplingMode: "photo",
    dithering: "floyd-steinberg",
    palette: bwPalette,
  });
  const atkinson = quantizeSampledGrid({
    sampled,
    colorMode: { kind: "snap-palette", maxColors: 2 },
    samplingMode: "photo",
    dithering: "atkinson",
    palette: bwPalette,
  });

  assert.equal(none.extractedHexes.length, 1);
  assert.equal(floyd.extractedHexes.length, 2);
  assert.equal(atkinson.extractedHexes.length, 2);
  assert.notDeepEqual(floyd.baseCells, atkinson.baseCells);

  for (let i = 0; i < sampled.cells.length; i += 1) {
    if (sampled.cells[i] === null) {
      assert.equal(floyd.baseCells[i], null);
      assert.equal(atkinson.baseCells[i], null);
    }
  }

  const rightHalfFloyd = floyd.baseCells.filter(
    (_, idx) => idx % 30 >= 16 && Math.floor(idx / 30) >= 2,
  );
  const leftHalfFloyd = floyd.baseCells.filter(
    (_, idx) => idx % 30 < 14 && Math.floor(idx / 30) >= 2,
  );
  assert.equal(rightHalfFloyd.length, 14 * 28);
  assert.equal(leftHalfFloyd.length, 14 * 28);
  assert.deepEqual(rightHalfFloyd, leftHalfFloyd);
});

test("fit, fill, scalePercent, and multi-panel arrangements match board geometry and leave inactive gaps null", () => {
  const wideRed = fillRgba(60, 30, 224, 49, 49, 255);
  const fit100 = sampleRgbaToGrid({
    rgba: wideRed,
    width: 60,
    height: 30,
    arrangement: "2x2",
    activePanels: DEFAULT_ACTIVE_PANELS,
    target: { kind: "board" },
    sizing: { scaling: "fit", scalePercent: 100 },
    samplingMode: "photo",
    backgroundRemoval: { kind: "none" },
  });
  assert.deepEqual(fit100.destRect, { x: 0, y: 15, width: 60, height: 30 });

  const quantizedFit = quantizeSampledGrid({
    sampled: fit100,
    colorMode: { kind: "snap-palette", maxColors: CLASSIC.length },
    samplingMode: "photo",
    dithering: "none",
    palette: CLASSIC,
  });
  const resolvedFit = applyImportOverrides({
    quantized: quantizedFit,
    basePanels: createPanels(),
    placementMode: "replace",
    overrides: {},
    palette: CLASSIC,
  });
  const legacyFit = quantizeRgbaToPanels({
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
  assert.deepEqual(resolvedFit.previewPanels, legacyFit);

  const fit50 = sampleRgbaToGrid({
    rgba: wideRed,
    width: 60,
    height: 30,
    arrangement: "2x2",
    activePanels: DEFAULT_ACTIVE_PANELS,
    target: { kind: "board" },
    sizing: { scaling: "fit", scalePercent: 50 },
    samplingMode: "crisp",
    backgroundRemoval: { kind: "none" },
  });
  assert.deepEqual(fit50.destRect, { x: 15, y: 22, width: 30, height: 15 });
  assert.equal(fit50.cells[21 * 60 + 15], null);
  assert.notEqual(fit50.cells[22 * 60 + 15], null);
  assert.notEqual(fit50.cells[36 * 60 + 44], null);
  assert.equal(fit50.cells[37 * 60 + 44], null);

  const clampedLow = sampleRgbaToGrid({
    rgba: wideRed,
    width: 60,
    height: 30,
    arrangement: "2x2",
    activePanels: DEFAULT_ACTIVE_PANELS,
    target: { kind: "board" },
    sizing: { scaling: "fill", scalePercent: 2 },
    samplingMode: "crisp",
    backgroundRemoval: { kind: "none" },
  });
  assert.deepEqual(clampedLow.destRect, { x: 27, y: 27, width: 6, height: 6 });

  const gapped4x1 = sampleRgbaToGrid({
    rgba: fillRgba(90, 30, 25, 113, 194, 255),
    width: 90,
    height: 30,
    arrangement: "4x1",
    activePanels: [true, false, true, false],
    target: { kind: "board" },
    sizing: { scaling: "fill", scalePercent: 100 },
    samplingMode: "crisp",
    backgroundRemoval: { kind: "none" },
  });
  assert.equal(gapped4x1.layout.viewCols, 90);
  assert.equal(gapped4x1.layout.viewRows, 30);
  assert.notEqual(gapped4x1.cells[5 * 90 + 10], null);
  assert.equal(gapped4x1.cells[5 * 90 + 45], null);
  assert.notEqual(gapped4x1.cells[5 * 90 + 75], null);

  const tall1x4 = sampleRgbaToGrid({
    rgba: fillRgba(30, 120, 47, 158, 68, 255),
    width: 30,
    height: 120,
    arrangement: "1x4",
    activePanels: DEFAULT_ACTIVE_PANELS,
    target: { kind: "board" },
    sizing: { scaling: "fit", scalePercent: 100 },
    samplingMode: "crisp",
    backgroundRemoval: { kind: "none" },
  });
  assert.deepEqual(tall1x4.destRect, { x: 0, y: 0, width: 30, height: 120 });
  assert.notEqual(tall1x4.cells[119 * 30 + 29], null);

  const singlePanel = sampleRgbaToGrid({
    rgba: fillRgba(30, 30, 112, 72, 232, 255),
    width: 30,
    height: 30,
    arrangement: "4x1",
    activePanels: [true, false, false, false],
    target: { kind: "panel", panel: 2 },
    sizing: { scaling: "fill", scalePercent: 100 },
    samplingMode: "crisp",
    backgroundRemoval: { kind: "none" },
  });
  assert.deepEqual(singlePanel.layout.slots, [
    { panel: 2, colOffset: 0, rowOffset: 0 },
  ]);
  assert.notEqual(singlePanel.cells[0], null);
});

test("replace vs overlay placement preserves existing beads under transparent cells in overlay and never touches untargeted panels", () => {
  let seed = createPanels();
  seed = paintPanelCell(seed, 0, 0, PURPLE);
  seed = paintPanelCell(seed, 0, 5, GREEN);
  seed = paintPanelCell(seed, 1, 10, YELLOW);

  const rgba = fillRgba(30, 30, 0, 0, 0, 0);
  paintRect(rgba, 30, 0, 0, 4, 1, 224, 49, 49, 255);

  const sampled = sampleRgbaToGrid({
    rgba,
    width: 30,
    height: 30,
    arrangement: "2x2",
    activePanels: [true, false, false, false],
    target: { kind: "board" },
    sizing: { scaling: "fill", scalePercent: 100 },
    samplingMode: "crisp",
    backgroundRemoval: { kind: "none" },
  });
  const quantized = quantizeSampledGrid({
    sampled,
    colorMode: { kind: "extract", maxColors: 4 },
    samplingMode: "crisp",
    dithering: "none",
    palette: CLASSIC,
  });

  const replaced = applyImportOverrides({
    quantized,
    basePanels: seed,
    placementMode: "replace",
    overrides: {},
    palette: CLASSIC,
  });
  assert.equal(replaced.previewPanels[0][0], RED);
  assert.equal(replaced.previewPanels[0][3], RED);
  assert.equal(replaced.previewPanels[0][5], null);
  assert.equal(replaced.previewPanels[1], seed[1]);
  assert.equal(replaced.previewPanels[1][10], YELLOW);
  assert.equal(replaced.targetBeads, 4);
  assert.equal(replaced.totalBeads, 5);
  assert.deepEqual(replaced.usedHexes, [RED]);

  const overlaid = applyImportOverrides({
    quantized,
    basePanels: seed,
    placementMode: "overlay",
    overrides: {},
    palette: CLASSIC,
  });
  assert.equal(overlaid.previewPanels[0][0], RED);
  assert.equal(overlaid.previewPanels[0][3], RED);
  assert.equal(overlaid.previewPanels[0][5], GREEN);
  assert.equal(overlaid.previewPanels[1], seed[1]);
  assert.equal(overlaid.previewPanels[1][10], YELLOW);
  assert.equal(overlaid.targetBeads, 5);
  assert.equal(overlaid.totalBeads, 6);
  assert.deepEqual(overlaid.usedHexes, [RED]);
});

test("swatch overrides handle remap, chained merges, cycle safety, and exclude accurately", () => {
  const hexA = mustHex("#aa1111");
  const hexB = mustHex("#11aa11");
  const hexC = mustHex("#1111aa");
  const hexD = mustHex("#aaaa11");

  const rgba = fillRgba(30, 30, 0, 0, 0, 0);
  paintRect(rgba, 30, 0, 0, 10, 1, 0xaa, 0x11, 0x11, 255);
  paintRect(rgba, 30, 0, 1, 8, 1, 0x11, 0xaa, 0x11, 255);
  paintRect(rgba, 30, 0, 2, 6, 1, 0x11, 0x11, 0xaa, 255);
  paintRect(rgba, 30, 0, 3, 4, 1, 0xaa, 0xaa, 0x11, 255);

  const sampled = sampleRgbaToGrid({
    rgba,
    width: 30,
    height: 30,
    arrangement: "2x2",
    activePanels: DEFAULT_ACTIVE_PANELS,
    target: { kind: "panel", panel: 0 },
    sizing: { scaling: "fill", scalePercent: 100 },
    samplingMode: "crisp",
    backgroundRemoval: { kind: "none" },
  });
  const quantized = quantizeSampledGrid({
    sampled,
    colorMode: { kind: "extract", maxColors: 8 },
    samplingMode: "crisp",
    dithering: "none",
    palette: CLASSIC,
  });

  const chained = applyImportOverrides({
    quantized,
    basePanels: createPanels(),
    placementMode: "replace",
    overrides: {
      [hexA]: { kind: "merge", targetSourceHex: hexB },
      [hexB]: { kind: "merge", targetSourceHex: hexC },
      [hexC]: { kind: "remap", toHex: BLUE },
      [hexD]: { kind: "exclude" },
    },
    palette: CLASSIC,
  });

  const layout = computeBoardLayout("2x2", DEFAULT_ACTIVE_PANELS, {
    kind: "panel",
    panel: 0,
  });
  assert.equal(getCellAtViewCoord(chained.previewPanels, layout, 0, 0), BLUE);
  assert.equal(getCellAtViewCoord(chained.previewPanels, layout, 0, 1), BLUE);
  assert.equal(getCellAtViewCoord(chained.previewPanels, layout, 0, 2), BLUE);
  assert.equal(getCellAtViewCoord(chained.previewPanels, layout, 0, 3), null);
  assert.equal(chained.targetBeads, 24);
  assert.deepEqual(chained.usedHexes, [BLUE]);

  const bySource = new Map(
    chained.swatches.map((swatch) => [swatch.sourceHex, swatch]),
  );
  assert.deepEqual(bySource.get(hexA), {
    sourceHex: hexA,
    effectiveHex: BLUE,
    count: 0,
    baseCount: 10,
    paletteName: "Blue",
    override: { kind: "merge", targetSourceHex: hexB },
  });
  assert.deepEqual(bySource.get(hexC), {
    sourceHex: hexC,
    effectiveHex: BLUE,
    count: 24,
    baseCount: 6,
    paletteName: "Blue",
    override: { kind: "remap", toHex: BLUE },
  });
  assert.deepEqual(bySource.get(hexD), {
    sourceHex: hexD,
    effectiveHex: null,
    count: 0,
    baseCount: 4,
    paletteName: null,
    override: { kind: "exclude" },
  });

  const cyclic = applyImportOverrides({
    quantized,
    basePanels: createPanels(),
    placementMode: "replace",
    overrides: {
      [hexA]: { kind: "merge", targetSourceHex: hexB },
      [hexB]: { kind: "merge", targetSourceHex: hexA },
      [hexC]: { kind: "merge", targetSourceHex: hexC },
      [hexD]: { kind: "merge", targetSourceHex: hexA },
    },
    palette: CLASSIC,
  });
  assert.equal(getCellAtViewCoord(cyclic.previewPanels, layout, 0, 0), hexA);
  assert.equal(getCellAtViewCoord(cyclic.previewPanels, layout, 0, 1), hexB);
  assert.equal(getCellAtViewCoord(cyclic.previewPanels, layout, 0, 2), hexC);
  assert.equal(getCellAtViewCoord(cyclic.previewPanels, layout, 0, 3), hexD);
  assert.equal(cyclic.targetBeads, 28);
});

test("buildImportedPalette append deduplicates near-identical swatches in target slots and caps at MAX_PALETTE_COLORS", () => {
  const nearRed = mustHex("#e13231");
  const distinctTeal = mustHex("#00a896");
  assert.ok(
    oklabDistanceSq(srgbToOklab(hexToRgb(nearRed)), srgbToOklab(hexToRgb(RED))) <
      NEAR_IDENTICAL_OKLAB_DIST_SQ,
  );

  let panels = createPanels();
  panels = paintPanelCell(panels, 0, 0, nearRed);
  panels = paintPanelCell(panels, 0, 1, distinctTeal);
  panels = paintPanelCell(panels, 1, 0, nearRed);

  const panel0Layout = computeBoardLayout("2x2", DEFAULT_ACTIVE_PANELS, {
    kind: "panel",
    panel: 0,
  });

  const appended = buildImportedPalette({
    previewPanels: panels,
    usedHexes: [nearRed, distinctTeal],
    palette: CLASSIC,
    integrationMode: "append",
    targetLayout: panel0Layout,
  });

  assert.equal(appended.addedCount, 1);
  assert.equal(appended.nextPalette.length, CLASSIC.length + 1);
  assert.equal(appended.nextPalette[CLASSIC.length].hex, distinctTeal);
  assert.equal(appended.nextPalette[CLASSIC.length].id, "c-00a896");
  assert.equal(appended.nextPalette[CLASSIC.length].name, "#00A896");
  assert.equal(appended.nextPanels[0][0], RED);
  assert.equal(appended.nextPanels[0][1], distinctTeal);
  assert.equal(appended.nextPanels[1], panels[1]);
  assert.equal(appended.nextPanels[1][0], nearRed);
  assert.equal(appended.nextSelectedColor, RED);

  const almostFull = Array.from({ length: MAX_PALETTE_COLORS - 1 }, (_, i) => ({
    id: `p-${i}`,
    name: `Color ${i}`,
    hex: mustHex(`#${((i + 1) * 1973).toString(16).padStart(6, "0").slice(-6)}`),
  }));
  const newA = mustHex("#ff00aa");
  const newB = mustHex("#00ff55");
  const capped = buildImportedPalette({
    previewPanels: createPanels(),
    usedHexes: [newA, newB],
    palette: almostFull,
    integrationMode: "append",
    targetLayout: panel0Layout,
  });
  assert.equal(capped.nextPalette.length, MAX_PALETTE_COLORS);
  assert.equal(capped.addedCount, 1);
  assert.equal(capped.nextPalette[MAX_PALETTE_COLORS - 1].hex, newA);
});

test("buildImportedPalette replace reuses matching swatch metadata, caps at MAX_PALETTE_COLORS, and never empties palette", () => {
  const customMagenta = mustHex("#d63384");
  const layout = computeBoardLayout("2x2", DEFAULT_ACTIVE_PANELS, {
    kind: "full",
  });
  const panels = paintPanelCell(createPanels(), 0, 0, RED);

  const replaced = buildImportedPalette({
    previewPanels: panels,
    usedHexes: [RED, customMagenta, BLUE],
    palette: CLASSIC,
    integrationMode: "replace",
    targetLayout: layout,
  });
  assert.equal(replaced.nextPanels, panels);
  assert.equal(replaced.addedCount, 1);
  assert.equal(replaced.nextSelectedColor, RED);
  assert.deepEqual(replaced.nextPalette, [
    { id: "red", name: "Red", hex: RED },
    { id: "c-d63384", name: "#D63384", hex: customMagenta },
    { id: "blue", name: "Blue", hex: BLUE },
  ]);

  const emptyReplace = buildImportedPalette({
    previewPanels: panels,
    usedHexes: [],
    palette: CLASSIC,
    integrationMode: "replace",
    targetLayout: layout,
  });
  assert.equal(emptyReplace.nextPalette, CLASSIC);
  assert.equal(emptyReplace.addedCount, 0);
  assert.equal(emptyReplace.nextSelectedColor, BLACK);

  const overCapHexes = Array.from(
    { length: MAX_PALETTE_COLORS + 10 },
    (_, i) => mustHex(`#${(i + 1).toString(16).padStart(6, "0")}`),
  );
  const cappedReplace = buildImportedPalette({
    previewPanels: panels,
    usedHexes: overCapHexes,
    palette: CLASSIC,
    integrationMode: "replace",
    targetLayout: layout,
  });
  assert.equal(cappedReplace.nextPalette.length, MAX_PALETTE_COLORS);
  assert.equal(cappedReplace.nextSelectedColor, overCapHexes[0]);
});
