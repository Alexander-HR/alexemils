import {
  MAX_PALETTE_COLORS,
  PANEL_CELLS,
  PANEL_INDICES,
  PANEL_SIZE,
  computeBoardLayout,
  createEmptyPanel,
  formatHexLabel,
  isHexColor,
  panelsEqual,
  viewCoordToPanelCell,
  type ActivePanels,
  type BeadCell,
  type BoardLayout,
  type BoardView,
  type HexColor,
  type PaletteSwatch,
  type PanelArrangement,
  type PanelCells,
  type PanelTuple,
  type PngImportScaling,
  type PngImportTarget,
} from "./beading";
import { createSwatchId } from "./paletteData";

export const DEFAULT_ALPHA_THRESHOLD = 128;
export const MIN_IMPORT_SCALE_PERCENT = 10;
export const MAX_IMPORT_SCALE_PERCENT = 100;
export const MIN_IMPORT_COLORS = 1;
export const MAX_IMPORT_COLORS = MAX_PALETTE_COLORS;
export const NEAR_IDENTICAL_OKLAB_DIST_SQ = 0.0005;

export interface RgbColor {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

export interface OklabColor {
  readonly L: number;
  readonly a: number;
  readonly b: number;
}

export type SamplingMode = "crisp" | "photo";
export type PlacementMode = "replace" | "overlay";
export type DitherMode = "none" | "floyd-steinberg" | "atkinson";

export type BackgroundRemoval =
  | { readonly kind: "none" }
  | { readonly kind: "corner-flood"; readonly tolerance: number };

export type PaletteColorMode =
  | { readonly kind: "extract"; readonly maxColors: number }
  | { readonly kind: "snap-palette"; readonly maxColors: number };

export type PaletteIntegrationMode = "append" | "replace";

export interface ImportSizing {
  readonly scaling: PngImportScaling;
  readonly scalePercent: number;
}

export type SwatchOverride =
  | { readonly kind: "remap"; readonly toHex: HexColor }
  | { readonly kind: "merge"; readonly targetSourceHex: HexColor }
  | { readonly kind: "exclude" };

export interface ImportRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface SampledImportGrid {
  readonly layout: BoardLayout;
  readonly destRect: ImportRect;
  readonly cells: readonly (RgbColor | null)[];
}

export interface QuantizedImportResult {
  readonly layout: BoardLayout;
  readonly baseCells: readonly (HexColor | null)[];
  readonly extractedHexes: readonly HexColor[];
  readonly colorMode: PaletteColorMode;
}

export interface ImportedSwatch {
  readonly sourceHex: HexColor;
  readonly effectiveHex: HexColor | null;
  readonly count: number;
  readonly baseCount: number;
  readonly paletteName: string | null;
  readonly override: SwatchOverride | null;
}

export interface ResolvedImportPreview {
  readonly previewPanels: PanelTuple;
  readonly swatches: readonly ImportedSwatch[];
  readonly totalBeads: number;
  readonly targetBeads: number;
  readonly usedHexes: readonly HexColor[];
}

export interface SampleRgbaOptions {
  readonly rgba: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
  readonly arrangement: PanelArrangement;
  readonly activePanels: ActivePanels;
  readonly target: PngImportTarget;
  readonly sizing: ImportSizing;
  readonly samplingMode: SamplingMode;
  readonly backgroundRemoval: BackgroundRemoval;
  readonly alphaThreshold?: number;
}

export interface QuantizeSampledGridOptions {
  readonly sampled: SampledImportGrid;
  readonly colorMode: PaletteColorMode;
  readonly samplingMode: SamplingMode;
  readonly dithering: DitherMode;
  readonly palette: readonly PaletteSwatch[];
}

export interface ApplyImportOverridesOptions {
  readonly quantized: QuantizedImportResult;
  readonly basePanels: PanelTuple;
  readonly placementMode: PlacementMode;
  readonly overrides: Readonly<Partial<Record<HexColor, SwatchOverride>>>;
  readonly palette: readonly PaletteSwatch[];
}

export interface BuildImportedPaletteOptions {
  readonly previewPanels: PanelTuple;
  readonly usedHexes: readonly HexColor[];
  readonly palette: readonly PaletteSwatch[];
  readonly integrationMode: PaletteIntegrationMode;
  readonly targetLayout: BoardLayout;
}

export interface BuiltImportedPalette {
  readonly nextPanels: PanelTuple;
  readonly nextPalette: readonly PaletteSwatch[];
  readonly nextSelectedColor: HexColor | null;
  readonly addedCount: number;
}

const SRGB_TO_LINEAR_LUT = (() => {
  const table = new Float64Array(256);
  for (let i = 0; i < 256; i += 1) {
    const normalized = i / 255;
    table[i] =
      normalized <= 0.04045
        ? normalized / 12.92
        : Math.pow((normalized + 0.055) / 1.055, 2.4);
  }
  return table;
})();

function clamp01(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function clampByte(value: number): number {
  const rounded = Math.round(value);
  if (rounded <= 0) return 0;
  if (rounded >= 255) return 255;
  return rounded;
}

function srgbChannelToLinear(channel: number): number {
  if (Number.isInteger(channel) && channel >= 0 && channel <= 255) {
    return SRGB_TO_LINEAR_LUT[channel];
  }
  const normalized = clamp01(channel / 255);
  return normalized <= 0.04045
    ? normalized / 12.92
    : Math.pow((normalized + 0.055) / 1.055, 2.4);
}

function linearChannelToSrgbByte(linear: number): number {
  const clamped = clamp01(linear);
  const encoded =
    clamped <= 0.0031308
      ? 12.92 * clamped
      : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
  return clampByte(encoded * 255);
}

function linearRgbToOklab(lr: number, lg: number, lb: number): OklabColor {
  const l = 0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb;
  const m = 0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb;
  const s = 0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb;

  const lCube = Math.cbrt(l);
  const mCube = Math.cbrt(m);
  const sCube = Math.cbrt(s);

  return {
    L: 0.2104542553 * lCube + 0.793617785 * mCube - 0.0040720468 * sCube,
    a: 1.9779984951 * lCube - 2.428592205 * mCube + 0.4505937099 * sCube,
    b: 0.0259040371 * lCube + 0.7827717662 * mCube - 0.808675766 * sCube,
  };
}

function oklabToSrgb(lab: OklabColor): RgbColor {
  const lCube = lab.L + 0.3963377774 * lab.a + 0.2158037573 * lab.b;
  const mCube = lab.L - 0.1055613458 * lab.a - 0.0638541728 * lab.b;
  const sCube = lab.L - 0.0894841775 * lab.a - 1.291485548 * lab.b;

  const l = lCube * lCube * lCube;
  const m = mCube * mCube * mCube;
  const s = sCube * sCube * sCube;

  const lr = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const lg = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const lb = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;

  return {
    r: linearChannelToSrgbByte(lr),
    g: linearChannelToSrgbByte(lg),
    b: linearChannelToSrgbByte(lb),
  };
}

export function srgbToOklab(rgb: RgbColor): OklabColor {
  return linearRgbToOklab(
    srgbChannelToLinear(rgb.r),
    srgbChannelToLinear(rgb.g),
    srgbChannelToLinear(rgb.b),
  );
}

export function oklabDistanceSq(first: OklabColor, second: OklabColor): number {
  const dL = first.L - second.L;
  const da = first.a - second.a;
  const db = first.b - second.b;
  return dL * dL + da * da + db * db;
}

export function rgbToHex(rgb: RgbColor): HexColor {
  const r = clampByte(rgb.r).toString(16).padStart(2, "0");
  const g = clampByte(rgb.g).toString(16).padStart(2, "0");
  const b = clampByte(rgb.b).toString(16).padStart(2, "0");
  const candidate = `#${r}${g}${b}`;
  if (!isHexColor(candidate)) {
    throw new Error(`Invalid RGB hex conversion: ${candidate}`);
  }
  return candidate;
}

export function hexToRgb(hex: HexColor): RgbColor {
  return {
    r: Number.parseInt(hex.slice(1, 3), 16),
    g: Number.parseInt(hex.slice(3, 5), 16),
    b: Number.parseInt(hex.slice(5, 7), 16),
  };
}

export function nearestPaletteColorOklab(
  rgb: RgbColor,
  palette: readonly PaletteSwatch[],
): HexColor | null {
  if (palette.length === 0) {
    return null;
  }
  const targetLab = srgbToOklab(rgb);
  let bestHex = palette[0].hex;
  let bestDistSq = Number.POSITIVE_INFINITY;

  for (const swatch of palette) {
    const distSq = oklabDistanceSq(targetLab, srgbToOklab(hexToRgb(swatch.hex)));
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      bestHex = swatch.hex;
    }
  }

  return bestHex;
}

function packRgb(r: number, g: number, b: number): number {
  return (r << 16) | (g << 8) | b;
}

function unpackRgb(key: number): RgbColor {
  return {
    r: (key >> 16) & 255,
    g: (key >> 8) & 255,
    b: key & 255,
  };
}

function clampScalePercent(raw: number): number {
  if (!Number.isFinite(raw)) {
    return MAX_IMPORT_SCALE_PERCENT;
  }
  return Math.min(
    MAX_IMPORT_SCALE_PERCENT,
    Math.max(MIN_IMPORT_SCALE_PERCENT, raw),
  );
}

function clampAlphaThreshold(raw: number | undefined): number {
  if (raw === undefined || !Number.isFinite(raw)) {
    return DEFAULT_ALPHA_THRESHOLD;
  }
  return Math.min(255, Math.max(1, Math.round(raw)));
}

function clampTolerance(raw: number): number {
  if (!Number.isFinite(raw)) {
    return 0;
  }
  return Math.min(100, Math.max(0, raw));
}

function clampMaxColors(raw: number): number {
  if (!Number.isFinite(raw)) {
    return MIN_IMPORT_COLORS;
  }
  return Math.min(MAX_IMPORT_COLORS, Math.max(MIN_IMPORT_COLORS, Math.round(raw)));
}

function computeDestRect(
  layout: BoardLayout,
  width: number,
  height: number,
  sizing: ImportSizing,
): ImportRect {
  const scaleFactor = clampScalePercent(sizing.scalePercent) / 100;

  switch (sizing.scaling) {
    case "fill": {
      const destW = Math.max(
        1,
        Math.min(layout.viewCols, Math.round(layout.viewCols * scaleFactor)),
      );
      const destH = Math.max(
        1,
        Math.min(layout.viewRows, Math.round(layout.viewRows * scaleFactor)),
      );
      return {
        x: Math.floor((layout.viewCols - destW) / 2),
        y: Math.floor((layout.viewRows - destH) / 2),
        width: destW,
        height: destH,
      };
    }
    case "fit": {
      const baseScale = Math.min(layout.viewCols / width, layout.viewRows / height);
      const scaled = baseScale * scaleFactor;
      const destW = Math.max(
        1,
        Math.min(layout.viewCols, Math.round(width * scaled)),
      );
      const destH = Math.max(
        1,
        Math.min(layout.viewRows, Math.round(height * scaled)),
      );
      return {
        x: Math.floor((layout.viewCols - destW) / 2),
        y: Math.floor((layout.viewRows - destH) / 2),
        width: destW,
        height: destH,
      };
    }
    default: {
      const _exhaustive: never = sizing.scaling;
      return _exhaustive;
    }
  }
}

interface CornerSample {
  readonly rgb: RgbColor;
  readonly lab: OklabColor;
}

function toleranceToOklabDistSq(tolerance: number): number {
  const normalized = clampTolerance(tolerance) / 100;
  const dist = 0.01 + normalized * 0.34;
  return dist * dist;
}

function buildCornerFloodMask(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  tolerance: number,
  alphaThreshold: number,
): Uint8Array | null {
  const maxDistSq = toleranceToOklabDistSq(tolerance);
  const cornerCoords: readonly (readonly [number, number])[] = [
    [0, 0],
    [width - 1, 0],
    [0, height - 1],
    [width - 1, height - 1],
  ];

  const seenCornerIndices = new Set<number>();
  const opaqueCorners: CornerSample[] = [];

  for (const [cx, cy] of cornerCoords) {
    const pixelIndex = cy * width + cx;
    if (seenCornerIndices.has(pixelIndex)) {
      continue;
    }
    seenCornerIndices.add(pixelIndex);
    const offset = pixelIndex * 4;
    if (rgba[offset + 3] < alphaThreshold) {
      continue;
    }
    const rgb: RgbColor = {
      r: rgba[offset],
      g: rgba[offset + 1],
      b: rgba[offset + 2],
    };
    opaqueCorners.push({ rgb, lab: srgbToOklab(rgb) });
  }

  if (opaqueCorners.length === 0) {
    return null;
  }

  let bestCluster: CornerSample[] = [opaqueCorners[0]];
  for (let i = 0; i < opaqueCorners.length; i += 1) {
    const cluster: CornerSample[] = [];
    for (let j = 0; j < opaqueCorners.length; j += 1) {
      if (oklabDistanceSq(opaqueCorners[i].lab, opaqueCorners[j].lab) <= maxDistSq) {
        cluster.push(opaqueCorners[j]);
      }
    }
    if (cluster.length > bestCluster.length) {
      bestCluster = cluster;
    }
  }

  let sumL = 0;
  let sumA = 0;
  let sumB = 0;
  for (const sample of bestCluster) {
    sumL += sample.lab.L;
    sumA += sample.lab.a;
    sumB += sample.lab.b;
  }
  const bgLab: OklabColor = {
    L: sumL / bestCluster.length,
    a: sumA / bestCluster.length,
    b: sumB / bestCluster.length,
  };
  const primaryRgb = bestCluster[0].rgb;

  const totalPixels = width * height;
  const removedMask = new Uint8Array(totalPixels);
  const visited = new Uint8Array(totalPixels);
  const queue = new Int32Array(totalPixels);
  let head = 0;
  let tail = 0;

  const matchesBackground = (pixelIndex: number): boolean => {
    const offset = pixelIndex * 4;
    if (rgba[offset + 3] < alphaThreshold) {
      return false;
    }
    const r = rgba[offset];
    const g = rgba[offset + 1];
    const b = rgba[offset + 2];
    if (r === primaryRgb.r && g === primaryRgb.g && b === primaryRgb.b) {
      return true;
    }
    const lab = linearRgbToOklab(
      SRGB_TO_LINEAR_LUT[r],
      SRGB_TO_LINEAR_LUT[g],
      SRGB_TO_LINEAR_LUT[b],
    );
    return oklabDistanceSq(lab, bgLab) <= maxDistSq;
  };

  const trySeed = (x: number, y: number): void => {
    const pixelIndex = y * width + x;
    if (visited[pixelIndex] !== 0) {
      return;
    }
    visited[pixelIndex] = 1;
    if (matchesBackground(pixelIndex)) {
      removedMask[pixelIndex] = 1;
      queue[tail] = pixelIndex;
      tail += 1;
    }
  };

  for (let x = 0; x < width; x += 1) {
    trySeed(x, 0);
    if (height > 1) {
      trySeed(x, height - 1);
    }
  }
  for (let y = 1; y < height - 1; y += 1) {
    trySeed(0, y);
    if (width > 1) {
      trySeed(width - 1, y);
    }
  }

  while (head < tail) {
    const current = queue[head];
    head += 1;
    const x = current % width;
    const y = (current - x) / width;

    if (x > 0) {
      const next = current - 1;
      if (visited[next] === 0) {
        visited[next] = 1;
        if (matchesBackground(next)) {
          removedMask[next] = 1;
          queue[tail] = next;
          tail += 1;
        }
      }
    }
    if (x + 1 < width) {
      const next = current + 1;
      if (visited[next] === 0) {
        visited[next] = 1;
        if (matchesBackground(next)) {
          removedMask[next] = 1;
          queue[tail] = next;
          tail += 1;
        }
      }
    }
    if (y > 0) {
      const next = current - width;
      if (visited[next] === 0) {
        visited[next] = 1;
        if (matchesBackground(next)) {
          removedMask[next] = 1;
          queue[tail] = next;
          tail += 1;
        }
      }
    }
    if (y + 1 < height) {
      const next = current + width;
      if (visited[next] === 0) {
        visited[next] = 1;
        if (matchesBackground(next)) {
          removedMask[next] = 1;
          queue[tail] = next;
          tail += 1;
        }
      }
    }
  }

  return removedMask;
}

function sampleCellCrisp(
  rgba: Uint8ClampedArray,
  width: number,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  alphaThreshold: number,
  removedMask: Uint8Array | null,
): RgbColor | null {
  let alphaSum = 0;
  let pixelCount = 0;
  const binCounts = new Map<number, number>();
  const rgbCountsByBin = new Map<number, Map<number, number>>();

  for (let y = y0; y < y1; y += 1) {
    const rowOffset = y * width;
    for (let x = x0; x < x1; x += 1) {
      const pixelIndex = rowOffset + x;
      const offset = pixelIndex * 4;
      const a =
        removedMask !== null && removedMask[pixelIndex] === 1
          ? 0
          : rgba[offset + 3];
      alphaSum += a;
      pixelCount += 1;

      if (a < alphaThreshold) {
        continue;
      }

      const r = rgba[offset];
      const g = rgba[offset + 1];
      const b = rgba[offset + 2];
      const binKey = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      binCounts.set(binKey, (binCounts.get(binKey) ?? 0) + 1);

      let binRgbs = rgbCountsByBin.get(binKey);
      if (binRgbs === undefined) {
        binRgbs = new Map<number, number>();
        rgbCountsByBin.set(binKey, binRgbs);
      }
      const rgbKey = packRgb(r, g, b);
      binRgbs.set(rgbKey, (binRgbs.get(rgbKey) ?? 0) + 1);
    }
  }

  if (pixelCount === 0 || alphaSum / pixelCount < alphaThreshold || binCounts.size === 0) {
    return null;
  }

  let dominantBin = -1;
  let dominantBinCount = -1;
  for (const [binKey, count] of binCounts) {
    if (
      count > dominantBinCount ||
      (count === dominantBinCount && binKey < dominantBin)
    ) {
      dominantBin = binKey;
      dominantBinCount = count;
    }
  }

  const binRgbs = rgbCountsByBin.get(dominantBin);
  if (binRgbs === undefined) {
    return null;
  }

  let bestRgbKey = -1;
  let bestRgbCount = -1;
  for (const [rgbKey, count] of binRgbs) {
    if (
      count > bestRgbCount ||
      (count === bestRgbCount && rgbKey < bestRgbKey)
    ) {
      bestRgbKey = rgbKey;
      bestRgbCount = count;
    }
  }

  return unpackRgb(bestRgbKey);
}

function sampleCellPhoto(
  rgba: Uint8ClampedArray,
  width: number,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  alphaThreshold: number,
  removedMask: Uint8Array | null,
): RgbColor | null {
  let alphaSum = 0;
  let pixelCount = 0;
  let qualAlphaSum = 0;
  let qualWeightedR = 0;
  let qualWeightedG = 0;
  let qualWeightedB = 0;

  for (let y = y0; y < y1; y += 1) {
    const rowOffset = y * width;
    for (let x = x0; x < x1; x += 1) {
      const pixelIndex = rowOffset + x;
      const offset = pixelIndex * 4;
      const a =
        removedMask !== null && removedMask[pixelIndex] === 1
          ? 0
          : rgba[offset + 3];
      alphaSum += a;
      pixelCount += 1;

      if (a < alphaThreshold) {
        continue;
      }

      qualAlphaSum += a;
      qualWeightedR += rgba[offset] * a;
      qualWeightedG += rgba[offset + 1] * a;
      qualWeightedB += rgba[offset + 2] * a;
    }
  }

  if (pixelCount === 0 || alphaSum / pixelCount < alphaThreshold || qualAlphaSum === 0) {
    return null;
  }

  return {
    r: clampByte(qualWeightedR / qualAlphaSum),
    g: clampByte(qualWeightedG / qualAlphaSum),
    b: clampByte(qualWeightedB / qualAlphaSum),
  };
}

export function sampleRgbaToGrid(options: SampleRgbaOptions): SampledImportGrid {
  const {
    rgba,
    width,
    height,
    arrangement,
    activePanels,
    target,
    sizing,
    samplingMode,
    backgroundRemoval,
  } = options;

  const view: BoardView =
    target.kind === "board"
      ? { kind: "full" }
      : { kind: "panel", panel: target.panel };
  const layout = computeBoardLayout(arrangement, activePanels, view);
  const totalViewCells = layout.viewCols * layout.viewRows;
  const cells: (RgbColor | null)[] = Array.from(
    { length: totalViewCells },
    (): RgbColor | null => null,
  );

  if (
    layout.viewCols === 0 ||
    layout.viewRows === 0 ||
    layout.slots.length === 0 ||
    width <= 0 ||
    height <= 0 ||
    rgba.length < width * height * 4
  ) {
    return {
      layout,
      destRect: { x: 0, y: 0, width: 0, height: 0 },
      cells,
    };
  }

  const alphaThreshold = clampAlphaThreshold(options.alphaThreshold);
  const destRect = computeDestRect(layout, width, height, sizing);
  const removedMask =
    backgroundRemoval.kind === "corner-flood"
      ? buildCornerFloodMask(
          rgba,
          width,
          height,
          backgroundRemoval.tolerance,
          alphaThreshold,
        )
      : null;

  for (let viewRow = destRect.y; viewRow < destRect.y + destRect.height; viewRow += 1) {
    const relRow = viewRow - destRect.y;
    const y0 = Math.min(height - 1, Math.floor((relRow * height) / destRect.height));
    const y1 = Math.min(
      height,
      Math.max(y0 + 1, Math.floor(((relRow + 1) * height) / destRect.height)),
    );

    for (let viewCol = destRect.x; viewCol < destRect.x + destRect.width; viewCol += 1) {
      if (viewCoordToPanelCell(layout, viewCol, viewRow) === null) {
        continue;
      }

      const relCol = viewCol - destRect.x;
      const x0 = Math.min(width - 1, Math.floor((relCol * width) / destRect.width));
      const x1 = Math.min(
        width,
        Math.max(x0 + 1, Math.floor(((relCol + 1) * width) / destRect.width)),
      );

      const sampled =
        samplingMode === "crisp"
          ? sampleCellCrisp(
              rgba,
              width,
              x0,
              x1,
              y0,
              y1,
              alphaThreshold,
              removedMask,
            )
          : sampleCellPhoto(
              rgba,
              width,
              x0,
              x1,
              y0,
              y1,
              alphaThreshold,
              removedMask,
            );

      cells[viewRow * layout.viewCols + viewCol] = sampled;
    }
  }

  return {
    layout,
    destRect,
    cells,
  };
}

interface UniqueColorBucket {
  readonly rgbKey: number;
  readonly rgb: RgbColor;
  readonly hex: HexColor;
  readonly lab: OklabColor;
  readonly count: number;
}

interface QuantizeCandidate {
  readonly hex: HexColor;
  readonly lab: OklabColor;
  readonly lr: number;
  readonly lg: number;
  readonly lb: number;
}

function makeCandidate(hex: HexColor): QuantizeCandidate {
  const rgb = hexToRgb(hex);
  const lr = SRGB_TO_LINEAR_LUT[rgb.r];
  const lg = SRGB_TO_LINEAR_LUT[rgb.g];
  const lb = SRGB_TO_LINEAR_LUT[rgb.b];
  return {
    hex,
    lab: linearRgbToOklab(lr, lg, lb),
    lr,
    lg,
    lb,
  };
}

function pickFarthestWeightedSeed(
  buckets: readonly UniqueColorBucket[],
  centroids: readonly OklabColor[],
): UniqueColorBucket | null {
  let bestBucket: UniqueColorBucket | null = null;
  let bestScore = -1;

  for (const bucket of buckets) {
    let minDistSq = Number.POSITIVE_INFINITY;
    for (const centroid of centroids) {
      const distSq = oklabDistanceSq(bucket.lab, centroid);
      if (distSq < minDistSq) {
        minDistSq = distSq;
      }
    }
    const score = minDistSq * Math.log2(bucket.count + 1);
    if (
      score > bestScore ||
      (score === bestScore &&
        bestBucket !== null &&
        bucket.rgbKey < bestBucket.rgbKey)
    ) {
      bestScore = score;
      bestBucket = bucket;
    }
  }

  return bestScore > 0 ? bestBucket : null;
}

function extractCandidates(
  buckets: readonly UniqueColorBucket[],
  maxColors: number,
  samplingMode: SamplingMode,
): readonly QuantizeCandidate[] {
  if (buckets.length <= maxColors) {
    return buckets.map((bucket) => makeCandidate(bucket.hex));
  }

  const centroids: OklabColor[] = [buckets[0].lab];
  while (centroids.length < maxColors) {
    const nextSeed = pickFarthestWeightedSeed(buckets, centroids);
    if (nextSeed === null) {
      break;
    }
    centroids.push(nextSeed.lab);
  }

  const k = centroids.length;
  const assignments = new Int32Array(buckets.length).fill(-1);
  const maxIterations = 25;

  for (let iter = 0; iter < maxIterations; iter += 1) {
    let changed = false;

    for (let i = 0; i < buckets.length; i += 1) {
      const lab = buckets[i].lab;
      let bestCluster = 0;
      let bestDistSq = oklabDistanceSq(lab, centroids[0]);
      for (let c = 1; c < k; c += 1) {
        const distSq = oklabDistanceSq(lab, centroids[c]);
        if (distSq < bestDistSq) {
          bestDistSq = distSq;
          bestCluster = c;
        }
      }
      if (assignments[i] !== bestCluster) {
        assignments[i] = bestCluster;
        changed = true;
      }
    }

    const sumL = new Float64Array(k);
    const sumA = new Float64Array(k);
    const sumB = new Float64Array(k);
    const weights = new Float64Array(k);

    for (let i = 0; i < buckets.length; i += 1) {
      const c = assignments[i];
      const w = buckets[i].count;
      sumL[c] += buckets[i].lab.L * w;
      sumA[c] += buckets[i].lab.a * w;
      sumB[c] += buckets[i].lab.b * w;
      weights[c] += w;
    }

    for (let c = 0; c < k; c += 1) {
      if (weights[c] > 0) {
        centroids[c] = {
          L: sumL[c] / weights[c],
          a: sumA[c] / weights[c],
          b: sumB[c] / weights[c],
        };
      } else {
        const activeCentroids: OklabColor[] = [];
        for (let other = 0; other < k; other += 1) {
          if (weights[other] > 0) {
            activeCentroids.push(centroids[other]);
          }
        }
        const reseed = pickFarthestWeightedSeed(buckets, activeCentroids);
        if (reseed !== null) {
          centroids[c] = reseed.lab;
          changed = true;
        }
      }
    }

    if (!changed) {
      break;
    }
  }

  const seenHexes = new Set<HexColor>();
  const result: QuantizeCandidate[] = [];

  for (let c = 0; c < k; c += 1) {
    let hex: HexColor | null = null;

    if (samplingMode === "crisp") {
      let anchor: UniqueColorBucket | null = null;
      let anchorDistSq = Number.POSITIVE_INFINITY;
      for (let i = 0; i < buckets.length; i += 1) {
        if (assignments[i] !== c) {
          continue;
        }
        const bucket = buckets[i];
        const distSq = oklabDistanceSq(bucket.lab, centroids[c]);
        if (
          anchor === null ||
          bucket.count > anchor.count ||
          (bucket.count === anchor.count && distSq < anchorDistSq) ||
          (bucket.count === anchor.count &&
            distSq === anchorDistSq &&
            bucket.rgbKey < anchor.rgbKey)
        ) {
          anchor = bucket;
          anchorDistSq = distSq;
        }
      }
      if (anchor !== null) {
        hex = anchor.hex;
      }
    } else {
      let hasMember = false;
      for (let i = 0; i < buckets.length; i += 1) {
        if (assignments[i] === c) {
          hasMember = true;
          break;
        }
      }
      if (hasMember) {
        hex = rgbToHex(oklabToSrgb(centroids[c]));
      }
    }

    if (hex !== null && !seenHexes.has(hex)) {
      seenHexes.add(hex);
      result.push(makeCandidate(hex));
    }
  }

  return result;
}

function selectPaletteCandidates(
  buckets: readonly UniqueColorBucket[],
  palette: readonly PaletteSwatch[],
  maxColors: number,
): readonly QuantizeCandidate[] {
  const uniquePalette: QuantizeCandidate[] = [];
  const seenHexes = new Set<HexColor>();
  for (const swatch of palette) {
    if (seenHexes.has(swatch.hex)) {
      continue;
    }
    seenHexes.add(swatch.hex);
    uniquePalette.push(makeCandidate(swatch.hex));
  }

  if (uniquePalette.length === 0) {
    return [];
  }
  if (maxColors >= uniquePalette.length) {
    return uniquePalette;
  }

  const matchedCounts = new Int32Array(uniquePalette.length);
  for (const bucket of buckets) {
    let bestIndex = 0;
    let bestDistSq = oklabDistanceSq(bucket.lab, uniquePalette[0].lab);
    for (let i = 1; i < uniquePalette.length; i += 1) {
      const distSq = oklabDistanceSq(bucket.lab, uniquePalette[i].lab);
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        bestIndex = i;
      }
    }
    matchedCounts[bestIndex] += bucket.count;
  }

  const matchedBuckets: UniqueColorBucket[] = [];
  for (let i = 0; i < uniquePalette.length; i += 1) {
    if (matchedCounts[i] <= 0) {
      continue;
    }
    const candidate = uniquePalette[i];
    const rgb = hexToRgb(candidate.hex);
    matchedBuckets.push({
      rgbKey: packRgb(rgb.r, rgb.g, rgb.b),
      rgb,
      hex: candidate.hex,
      lab: candidate.lab,
      count: matchedCounts[i],
    });
  }

  matchedBuckets.sort((a, b) => {
    if (b.count !== a.count) {
      return b.count - a.count;
    }
    return a.rgbKey - b.rgbKey;
  });

  if (matchedBuckets.length <= maxColors) {
    return matchedBuckets.map((bucket) => makeCandidate(bucket.hex));
  }

  const selected: QuantizeCandidate[] = [makeCandidate(matchedBuckets[0].hex)];
  const selectedLabs: OklabColor[] = [matchedBuckets[0].lab];
  const selectedHexes = new Set<HexColor>([matchedBuckets[0].hex]);

  while (selected.length < maxColors) {
    let bestBucket: UniqueColorBucket | null = null;
    let bestScore = -1;

    for (const bucket of matchedBuckets) {
      if (selectedHexes.has(bucket.hex)) {
        continue;
      }
      let minDistSq = Number.POSITIVE_INFINITY;
      for (const lab of selectedLabs) {
        const distSq = oklabDistanceSq(bucket.lab, lab);
        if (distSq < minDistSq) {
          minDistSq = distSq;
        }
      }
      const score = minDistSq * Math.log2(bucket.count + 1);
      if (
        score > bestScore ||
        (score === bestScore &&
          bestBucket !== null &&
          bucket.rgbKey < bestBucket.rgbKey)
      ) {
        bestScore = score;
        bestBucket = bucket;
      }
    }

    if (bestBucket === null) {
      break;
    }
    selectedHexes.add(bestBucket.hex);
    selectedLabs.push(bestBucket.lab);
    selected.push(makeCandidate(bestBucket.hex));
  }

  return selected;
}

function nearestCandidate(
  lab: OklabColor,
  candidates: readonly QuantizeCandidate[],
): QuantizeCandidate {
  let best = candidates[0];
  let bestDistSq = oklabDistanceSq(lab, best.lab);
  for (let i = 1; i < candidates.length; i += 1) {
    const distSq = oklabDistanceSq(lab, candidates[i].lab);
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      best = candidates[i];
    }
  }
  return best;
}

interface DitherTap {
  readonly dc: number;
  readonly dr: number;
  readonly weight: number;
}

const FLOYD_STEINBERG_TAPS: readonly DitherTap[] = [
  { dc: 1, dr: 0, weight: 7 / 16 },
  { dc: -1, dr: 1, weight: 3 / 16 },
  { dc: 0, dr: 1, weight: 5 / 16 },
  { dc: 1, dr: 1, weight: 1 / 16 },
];

const ATKINSON_TAPS: readonly DitherTap[] = [
  { dc: 1, dr: 0, weight: 1 / 8 },
  { dc: 2, dr: 0, weight: 1 / 8 },
  { dc: -1, dr: 1, weight: 1 / 8 },
  { dc: 0, dr: 1, weight: 1 / 8 },
  { dc: 1, dr: 1, weight: 1 / 8 },
  { dc: 0, dr: 2, weight: 1 / 8 },
];

function quantizeCellsWithDither(
  sampled: SampledImportGrid,
  candidates: readonly QuantizeCandidate[],
  taps: readonly DitherTap[],
): (HexColor | null)[] {
  const cols = sampled.layout.viewCols;
  const rows = sampled.layout.viewRows;
  const total = cols * rows;
  const bufR = new Float64Array(total);
  const bufG = new Float64Array(total);
  const bufB = new Float64Array(total);

  for (let i = 0; i < total; i += 1) {
    const cell = sampled.cells[i];
    if (cell !== null) {
      bufR[i] = srgbChannelToLinear(cell.r);
      bufG[i] = srgbChannelToLinear(cell.g);
      bufB[i] = srgbChannelToLinear(cell.b);
    }
  }

  const baseCells: (HexColor | null)[] = Array.from(
    { length: total },
    (): HexColor | null => null,
  );

  for (let row = 0; row < rows; row += 1) {
    const rowStart = row * cols;
    for (let col = 0; col < cols; col += 1) {
      const idx = rowStart + col;
      if (sampled.cells[idx] === null) {
        continue;
      }

      const lr = clamp01(bufR[idx]);
      const lg = clamp01(bufG[idx]);
      const lb = clamp01(bufB[idx]);
      const best = nearestCandidate(linearRgbToOklab(lr, lg, lb), candidates);
      baseCells[idx] = best.hex;

      const errR = lr - best.lr;
      const errG = lg - best.lg;
      const errB = lb - best.lb;

      for (const tap of taps) {
        const nextCol = col + tap.dc;
        const nextRow = row + tap.dr;
        if (nextCol < 0 || nextCol >= cols || nextRow < 0 || nextRow >= rows) {
          continue;
        }
        const nextIdx = nextRow * cols + nextCol;
        if (sampled.cells[nextIdx] === null) {
          continue;
        }
        bufR[nextIdx] += errR * tap.weight;
        bufG[nextIdx] += errG * tap.weight;
        bufB[nextIdx] += errB * tap.weight;
      }
    }
  }

  return baseCells;
}

function sortHexesByCountDesc(counts: ReadonlyMap<HexColor, number>): HexColor[] {
  const entries = Array.from(counts.entries());
  entries.sort((a, b) => {
    if (b[1] !== a[1]) {
      return b[1] - a[1];
    }
    return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0;
  });
  return entries.map(([hex]) => hex);
}

export function quantizeSampledGrid(
  options: QuantizeSampledGridOptions,
): QuantizedImportResult {
  const { sampled, colorMode, samplingMode, dithering, palette } = options;
  const total = sampled.cells.length;
  const emptyCells: (HexColor | null)[] = Array.from(
    { length: total },
    (): HexColor | null => null,
  );

  const countByRgbKey = new Map<number, number>();
  for (let i = 0; i < total; i += 1) {
    const cell = sampled.cells[i];
    if (cell === null) {
      continue;
    }
    const key = packRgb(clampByte(cell.r), clampByte(cell.g), clampByte(cell.b));
    countByRgbKey.set(key, (countByRgbKey.get(key) ?? 0) + 1);
  }

  if (countByRgbKey.size === 0) {
    return {
      layout: sampled.layout,
      baseCells: emptyCells,
      extractedHexes: [],
      colorMode,
    };
  }

  const buckets: UniqueColorBucket[] = [];
  for (const [rgbKey, count] of countByRgbKey) {
    const rgb = unpackRgb(rgbKey);
    buckets.push({
      rgbKey,
      rgb,
      hex: rgbToHex(rgb),
      lab: linearRgbToOklab(
        SRGB_TO_LINEAR_LUT[rgb.r],
        SRGB_TO_LINEAR_LUT[rgb.g],
        SRGB_TO_LINEAR_LUT[rgb.b],
      ),
      count,
    });
  }

  buckets.sort((a, b) => {
    if (b.count !== a.count) {
      return b.count - a.count;
    }
    return a.rgbKey - b.rgbKey;
  });

  const maxColors = clampMaxColors(colorMode.maxColors);
  const candidates =
    colorMode.kind === "extract"
      ? extractCandidates(buckets, maxColors, samplingMode)
      : selectPaletteCandidates(buckets, palette, maxColors);

  if (candidates.length === 0) {
    return {
      layout: sampled.layout,
      baseCells: emptyCells,
      extractedHexes: [],
      colorMode,
    };
  }

  let baseCells: (HexColor | null)[];
  switch (dithering) {
    case "none": {
      const rgbToHexCache = new Map<number, HexColor>();
      for (const bucket of buckets) {
        rgbToHexCache.set(
          bucket.rgbKey,
          nearestCandidate(bucket.lab, candidates).hex,
        );
      }
      baseCells = sampled.cells.map((cell) => {
        if (cell === null) {
          return null;
        }
        const key = packRgb(
          clampByte(cell.r),
          clampByte(cell.g),
          clampByte(cell.b),
        );
        return rgbToHexCache.get(key) ?? null;
      });
      break;
    }
    case "floyd-steinberg":
      baseCells = quantizeCellsWithDither(
        sampled,
        candidates,
        FLOYD_STEINBERG_TAPS,
      );
      break;
    case "atkinson":
      baseCells = quantizeCellsWithDither(sampled, candidates, ATKINSON_TAPS);
      break;
    default: {
      const _exhaustive: never = dithering;
      return _exhaustive;
    }
  }

  const placedCounts = new Map<HexColor, number>();
  for (let i = 0; i < baseCells.length; i += 1) {
    const hex = baseCells[i];
    if (hex !== null) {
      placedCounts.set(hex, (placedCounts.get(hex) ?? 0) + 1);
    }
  }

  return {
    layout: sampled.layout,
    baseCells,
    extractedHexes: sortHexesByCountDesc(placedCounts),
    colorMode,
  };
}

interface ResolvedOverrideChain {
  readonly terminalSourceHex: HexColor;
  readonly effectiveHex: HexColor | null;
}

function resolveOverrideChain(
  sourceHex: HexColor,
  overrides: Readonly<Partial<Record<HexColor, SwatchOverride>>>,
  extractedSet: ReadonlySet<HexColor>,
): ResolvedOverrideChain {
  const visited = new Set<HexColor>([sourceHex]);
  let current: HexColor = sourceHex;

  while (true) {
    const override = overrides[current];
    if (override === undefined) {
      return { terminalSourceHex: current, effectiveHex: current };
    }

    switch (override.kind) {
      case "exclude":
        return { terminalSourceHex: current, effectiveHex: null };
      case "remap":
        return { terminalSourceHex: current, effectiveHex: override.toHex };
      case "merge": {
        const target = override.targetSourceHex;
        if (visited.has(target)) {
          return { terminalSourceHex: sourceHex, effectiveHex: sourceHex };
        }
        if (!extractedSet.has(target)) {
          return { terminalSourceHex: current, effectiveHex: target };
        }
        visited.add(target);
        current = target;
        break;
      }
      default: {
        const _exhaustive: never = override;
        return _exhaustive;
      }
    }
  }
}

function countPanelBeads(panel: PanelCells): number {
  let count = 0;
  for (let i = 0; i < panel.length; i += 1) {
    if (panel[i] !== null) {
      count += 1;
    }
  }
  return count;
}

export function applyImportOverrides(
  options: ApplyImportOverridesOptions,
): ResolvedImportPreview {
  const { quantized, basePanels, placementMode, overrides, palette } = options;
  const { layout, baseCells, extractedHexes } = quantized;

  const paletteNameByHex = new Map<HexColor, string>();
  for (const swatch of palette) {
    if (!paletteNameByHex.has(swatch.hex)) {
      paletteNameByHex.set(swatch.hex, swatch.name);
    }
  }

  const extractedSet = new Set<HexColor>(extractedHexes);
  const chainBySource = new Map<HexColor, ResolvedOverrideChain>();
  for (const sourceHex of extractedHexes) {
    chainBySource.set(
      sourceHex,
      resolveOverrideChain(sourceHex, overrides, extractedSet),
    );
  }

  const baseCountBySource = new Map<HexColor, number>();
  const placedCountByHex = new Map<HexColor, number>();
  const next: [PanelCells, PanelCells, PanelCells, PanelCells] = [
    basePanels[0],
    basePanels[1],
    basePanels[2],
    basePanels[3],
  ];

  for (const slot of layout.slots) {
    const draft: BeadCell[] =
      placementMode === "replace"
        ? createEmptyPanel().slice()
        : basePanels[slot.panel].slice();

    for (let localRow = 0; localRow < PANEL_SIZE; localRow += 1) {
      const viewRow = slot.rowOffset + localRow;
      const viewRowOffset = viewRow * layout.viewCols;
      const panelRowOffset = localRow * PANEL_SIZE;

      for (let localCol = 0; localCol < PANEL_SIZE; localCol += 1) {
        const viewCol = slot.colOffset + localCol;
        const sourceHex = baseCells[viewRowOffset + viewCol] ?? null;
        if (sourceHex === null) {
          continue;
        }

        baseCountBySource.set(
          sourceHex,
          (baseCountBySource.get(sourceHex) ?? 0) + 1,
        );

        const resolved =
          chainBySource.get(sourceHex) ??
          resolveOverrideChain(sourceHex, overrides, extractedSet);
        if (resolved.effectiveHex !== null) {
          draft[panelRowOffset + localCol] = resolved.effectiveHex;
          placedCountByHex.set(
            resolved.effectiveHex,
            (placedCountByHex.get(resolved.effectiveHex) ?? 0) + 1,
          );
        }
      }
    }

    next[slot.panel] = draft;
  }

  const previewPanels: PanelTuple = panelsEqual(basePanels, next)
    ? basePanels
    : next;

  const resultingCountBySource = new Map<HexColor, number>();
  for (const sourceHex of extractedHexes) {
    const baseCount = baseCountBySource.get(sourceHex) ?? 0;
    const resolved = chainBySource.get(sourceHex);
    if (resolved !== undefined && resolved.effectiveHex !== null) {
      resultingCountBySource.set(
        resolved.terminalSourceHex,
        (resultingCountBySource.get(resolved.terminalSourceHex) ?? 0) + baseCount,
      );
    }
  }

  const swatches: ImportedSwatch[] = extractedHexes.map((sourceHex) => {
    const resolved = chainBySource.get(sourceHex);
    const effectiveHex = resolved ? resolved.effectiveHex : sourceHex;
    return {
      sourceHex,
      effectiveHex,
      count: resultingCountBySource.get(sourceHex) ?? 0,
      baseCount: baseCountBySource.get(sourceHex) ?? 0,
      paletteName:
        effectiveHex !== null
          ? (paletteNameByHex.get(effectiveHex) ?? null)
          : null,
      override: overrides[sourceHex] ?? null,
    };
  });

  let targetBeads = 0;
  for (const slot of layout.slots) {
    targetBeads += countPanelBeads(previewPanels[slot.panel]);
  }

  let totalBeads = 0;
  for (const panel of PANEL_INDICES) {
    totalBeads += countPanelBeads(previewPanels[panel]);
  }

  return {
    previewPanels,
    swatches,
    totalBeads,
    targetBeads,
    usedHexes: sortHexesByCountDesc(placedCountByHex),
  };
}

function remapTargetSlots(
  panels: PanelTuple,
  targetLayout: BoardLayout,
  remap: ReadonlyMap<HexColor, HexColor>,
): PanelTuple {
  if (remap.size === 0 || targetLayout.slots.length === 0) {
    return panels;
  }

  let changed = false;
  const next: [PanelCells, PanelCells, PanelCells, PanelCells] = [
    panels[0],
    panels[1],
    panels[2],
    panels[3],
  ];

  for (const slot of targetLayout.slots) {
    const source = panels[slot.panel];
    let draft: BeadCell[] | null = null;
    for (let i = 0; i < PANEL_CELLS; i += 1) {
      const cell = source[i];
      if (cell === null) {
        continue;
      }
      const mapped = remap.get(cell);
      if (mapped !== undefined && mapped !== cell) {
        if (draft === null) {
          draft = source.slice();
        }
        draft[i] = mapped;
      }
    }
    if (draft !== null) {
      next[slot.panel] = draft;
      changed = true;
    }
  }

  return changed ? next : panels;
}

export function buildImportedPalette(
  options: BuildImportedPaletteOptions,
): BuiltImportedPalette {
  const { previewPanels, usedHexes, palette, integrationMode, targetLayout } =
    options;

  switch (integrationMode) {
    case "append": {
      const nextPalette: PaletteSwatch[] = [...palette];
      const existingIds = new Set<string>(palette.map((swatch) => swatch.id));
      const existingHexes = new Set<HexColor>(
        palette.map((swatch) => swatch.hex),
      );
      const existingEntries = palette.map((swatch) => ({
        hex: swatch.hex,
        lab: srgbToOklab(hexToRgb(swatch.hex)),
      }));
      const dedupMap = new Map<HexColor, HexColor>();
      let addedCount = 0;
      let firstEffectiveHex: HexColor | null = null;

      for (const hex of usedHexes) {
        if (existingHexes.has(hex)) {
          if (firstEffectiveHex === null) {
            firstEffectiveHex = hex;
          }
          continue;
        }

        const lab = srgbToOklab(hexToRgb(hex));
        let nearestExistingHex: HexColor | null = null;
        let nearestDistSq = NEAR_IDENTICAL_OKLAB_DIST_SQ;

        for (const entry of existingEntries) {
          const distSq = oklabDistanceSq(lab, entry.lab);
          if (distSq < nearestDistSq) {
            nearestDistSq = distSq;
            nearestExistingHex = entry.hex;
          }
        }

        if (nearestExistingHex !== null) {
          dedupMap.set(hex, nearestExistingHex);
          if (firstEffectiveHex === null) {
            firstEffectiveHex = nearestExistingHex;
          }
          continue;
        }

        if (nextPalette.length < MAX_PALETTE_COLORS) {
          const id = createSwatchId(hex, existingIds);
          existingIds.add(id);
          existingHexes.add(hex);
          nextPalette.push({
            id,
            name: formatHexLabel(hex),
            hex,
          });
          addedCount += 1;
          if (firstEffectiveHex === null) {
            firstEffectiveHex = hex;
          }
        }
      }

      const nextPanels = remapTargetSlots(previewPanels, targetLayout, dedupMap);
      const nextSelectedColor =
        firstEffectiveHex ?? nextPalette[0]?.hex ?? null;

      return {
        nextPanels,
        nextPalette: addedCount > 0 ? nextPalette : palette,
        nextSelectedColor,
        addedCount,
      };
    }

    case "replace": {
      if (usedHexes.length === 0) {
        return {
          nextPanels: previewPanels,
          nextPalette: palette,
          nextSelectedColor: palette[0]?.hex ?? null,
          addedCount: 0,
        };
      }

      const existingByHex = new Map<HexColor, PaletteSwatch>();
      for (const swatch of palette) {
        if (!existingByHex.has(swatch.hex)) {
          existingByHex.set(swatch.hex, swatch);
        }
      }

      const nextPalette: PaletteSwatch[] = [];
      const seenHexes = new Set<HexColor>();
      const usedIds = new Set<string>();
      let addedCount = 0;

      for (const hex of usedHexes) {
        if (seenHexes.has(hex) || nextPalette.length >= MAX_PALETTE_COLORS) {
          continue;
        }
        seenHexes.add(hex);

        const existing = existingByHex.get(hex);
        if (existing !== undefined) {
          const id = usedIds.has(existing.id)
            ? createSwatchId(hex, usedIds)
            : existing.id;
          usedIds.add(id);
          nextPalette.push({
            id,
            name: existing.name,
            hex,
          });
        } else {
          const id = createSwatchId(hex, usedIds);
          usedIds.add(id);
          nextPalette.push({
            id,
            name: formatHexLabel(hex),
            hex,
          });
          addedCount += 1;
        }
      }

      if (nextPalette.length === 0) {
        return {
          nextPanels: previewPanels,
          nextPalette: palette,
          nextSelectedColor: palette[0]?.hex ?? null,
          addedCount: 0,
        };
      }

      return {
        nextPanels: previewPanels,
        nextPalette,
        nextSelectedColor: nextPalette[0].hex,
        addedCount,
      };
    }

    default: {
      const _exhaustive: never = integrationMode;
      return _exhaustive;
    }
  }
}
