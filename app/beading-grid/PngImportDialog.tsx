"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  PANEL_INDICES,
  computeBoardLayout,
  type ActivePanels,
  type BoardView,
  type HexColor,
  type PaletteSwatch,
  type PanelArrangement,
  type PanelIndex,
  type PanelTuple,
  type PngImportScaling,
  type PngImportTarget,
} from "./beading";
import { computeCanvasMetrics, renderBoardCanvas } from "./gridView";
import ImportSwatchList from "./ImportSwatchList";
import {
  DEFAULT_ALPHA_THRESHOLD,
  MAX_IMPORT_COLORS,
  MAX_IMPORT_SCALE_PERCENT,
  MIN_IMPORT_COLORS,
  MIN_IMPORT_SCALE_PERCENT,
  applyImportOverrides,
  buildImportedPalette,
  quantizeSampledGrid,
  sampleRgbaToGrid,
  type BackgroundRemoval,
  type DitherMode,
  type PaletteColorMode,
  type PaletteIntegrationMode,
  type PlacementMode,
  type SamplingMode,
  type SwatchOverride,
} from "./pngImport";

const MAX_DECODE_DIMENSION = 1024;
const PREVIEW_MAX_BOARD_PX = 420;
const PREVIEW_MIN_CELL_PX = 4;
const DEFAULT_MAX_COLORS = 12;
const DEFAULT_BACKGROUND_TOLERANCE = 18;
const MIN_ALPHA_THRESHOLD = 16;
const MAX_ALPHA_THRESHOLD = 240;

interface PngImportDialogProps {
  readonly panels: PanelTuple;
  readonly arrangement: PanelArrangement;
  readonly activePanels: ActivePanels;
  readonly view: BoardView;
  readonly showSeams: boolean;
  readonly palette: readonly PaletteSwatch[];
  readonly onClose: () => void;
  readonly onImport: (options: {
    readonly nextPanels: PanelTuple;
    readonly nextPalette: readonly PaletteSwatch[];
    readonly nextSelectedColor: HexColor | null;
    readonly target: PngImportTarget;
    readonly statusMessage: string;
  }) => void;
}

interface DecodedPng {
  readonly version: number;
  readonly fileName: string;
  readonly width: number;
  readonly height: number;
  readonly naturalWidth: number;
  readonly naturalHeight: number;
  readonly rgba: Uint8ClampedArray;
}

function isPngFile(file: File): boolean {
  if (file.type === "image/png") return true;
  return file.type === "" && file.name.toLowerCase().endsWith(".png");
}

function defaultImportTarget(
  view: BoardView,
  activePanels: ActivePanels,
): PngImportTarget {
  if (view.kind === "panel") {
    return { kind: "panel", panel: view.panel };
  }
  if (activePanels.some(Boolean)) {
    return { kind: "board" };
  }
  return { kind: "panel", panel: 0 };
}

function buildImportStatusMessage(options: {
  readonly fileName: string;
  readonly target: PngImportTarget;
  readonly targetBeads: number;
  readonly integrationMode: PaletteIntegrationMode;
  readonly paletteReplaced: boolean;
  readonly nextPaletteLength: number;
  readonly addedCount: number;
}): string {
  const destination =
    options.target.kind === "panel"
      ? `Panel ${options.target.panel + 1}`
      : "active board";
  const beadLabel =
    options.targetBeads === 1 ? "1 bead" : `${options.targetBeads} beads`;

  if (options.integrationMode === "replace" && options.paletteReplaced) {
    const colorLabel =
      options.nextPaletteLength === 1
        ? "1 color"
        : `${options.nextPaletteLength} colors`;
    return `Imported ${options.fileName} to ${destination} (${beadLabel}, replaced palette with ${colorLabel}).`;
  }

  if (options.addedCount > 0) {
    const colorLabel =
      options.addedCount === 1 ? "1 color" : `${options.addedCount} colors`;
    return `Imported ${options.fileName} to ${destination} (${beadLabel}, added ${colorLabel} to palette).`;
  }

  return `Imported ${options.fileName} to ${destination} (${beadLabel}).`;
}

export default function PngImportDialog({
  panels,
  arrangement,
  activePanels,
  view,
  showSeams,
  palette,
  onClose,
  onImport,
}: PngImportDialogProps) {
  const hasAnyActivePanel = activePanels.some(Boolean);
  const maxColorsLimit = Math.min(
    MAX_IMPORT_COLORS,
    Math.max(32, palette.length),
  );

  const [target, setTarget] = useState<PngImportTarget>(() =>
    defaultImportTarget(view, activePanels),
  );
  const [scaling, setScaling] = useState<PngImportScaling>("fit");
  const [scalePercent, setScalePercent] = useState<number>(
    MAX_IMPORT_SCALE_PERCENT,
  );
  const [placementMode, setPlacementMode] = useState<PlacementMode>("replace");
  const [samplingMode, setSamplingMode] = useState<SamplingMode>("crisp");
  const [maxColors, setMaxColors] = useState<number>(DEFAULT_MAX_COLORS);
  const [snapToPalette, setSnapToPalette] = useState<boolean>(false);
  const [paletteIntegration, setPaletteIntegration] =
    useState<PaletteIntegrationMode>("append");
  const [removeBackground, setRemoveBackground] = useState<boolean>(false);
  const [backgroundTolerance, setBackgroundTolerance] = useState<number>(
    DEFAULT_BACKGROUND_TOLERANCE,
  );
  const [alphaThreshold, setAlphaThreshold] = useState<number>(
    DEFAULT_ALPHA_THRESHOLD,
  );
  const [dithering, setDithering] = useState<DitherMode>("none");
  const [overrides, setOverrides] = useState<
    Readonly<Partial<Record<HexColor, SwatchOverride>>>
  >({});

  const [decodedPng, setDecodedPng] = useState<DecodedPng | null>(null);
  const [isDecoding, setIsDecoding] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [previewContainerWidth, setPreviewContainerWidth] =
    useState<number>(PREVIEW_MAX_BOARD_PX);

  const fileRequestIdRef = useRef<number>(0);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isDecoding) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isDecoding, onClose]);

  useEffect(() => {
    const container = previewContainerRef.current;
    if (container === null || typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (width !== undefined && width > 0) {
        setPreviewContainerWidth(Math.floor(width));
      }
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const targetLayout = useMemo(
    () =>
      computeBoardLayout(
        arrangement,
        activePanels,
        target.kind === "board"
          ? { kind: "full" }
          : { kind: "panel", panel: target.panel },
      ),
    [arrangement, activePanels, target],
  );

  const sampled = useMemo(() => {
    if (decodedPng === null) {
      return null;
    }
    const backgroundRemoval: BackgroundRemoval = removeBackground
      ? { kind: "corner-flood", tolerance: backgroundTolerance }
      : { kind: "none" };
    return sampleRgbaToGrid({
      rgba: decodedPng.rgba,
      width: decodedPng.width,
      height: decodedPng.height,
      arrangement,
      activePanels,
      target,
      sizing: { scaling, scalePercent },
      samplingMode,
      backgroundRemoval,
      alphaThreshold,
    });
  }, [
    decodedPng,
    arrangement,
    activePanels,
    target,
    scaling,
    scalePercent,
    samplingMode,
    removeBackground,
    backgroundTolerance,
    alphaThreshold,
  ]);

  const quantized = useMemo(() => {
    if (sampled === null) {
      return null;
    }
    const colorMode: PaletteColorMode = snapToPalette
      ? { kind: "snap-palette", maxColors }
      : { kind: "extract", maxColors };
    return quantizeSampledGrid({
      sampled,
      colorMode,
      samplingMode,
      dithering,
      palette,
    });
  }, [sampled, snapToPalette, maxColors, samplingMode, dithering, palette]);

  const preview = useMemo(() => {
    if (quantized === null) {
      return null;
    }
    return applyImportOverrides({
      quantized,
      basePanels: panels,
      placementMode,
      overrides,
      palette,
    });
  }, [quantized, panels, placementMode, overrides, palette]);

  const previewMetrics = useMemo(() => {
    if (sampled === null) {
      return { cssWidth: 0, cssHeight: 0, cellSize: 0 };
    }
    return computeCanvasMetrics(
      sampled.layout,
      previewContainerWidth,
      PREVIEW_MAX_BOARD_PX,
      PREVIEW_MIN_CELL_PX,
    );
  }, [sampled, previewContainerWidth]);

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (
      canvas === null ||
      sampled === null ||
      preview === null ||
      sampled.layout.slots.length === 0
    ) {
      return;
    }
    renderBoardCanvas(canvas, {
      panels: preview.previewPanels,
      layout: sampled.layout,
      showSeams,
      hoverCoord: null,
      cssWidth: previewMetrics.cssWidth,
      cssHeight: previewMetrics.cssHeight,
    });
  }, [
    sampled,
    preview,
    showSeams,
    previewMetrics.cssWidth,
    previewMetrics.cssHeight,
  ]);

  const paletteHexSet = useMemo(
    () => new Set<HexColor>(palette.map((swatch) => swatch.hex)),
    [palette],
  );

  const hasOffPaletteUsedHex = useMemo(() => {
    if (preview === null) {
      return false;
    }
    return preview.usedHexes.some((hex) => !paletteHexSet.has(hex));
  }, [preview, paletteHexSet]);

  const showPaletteIntegration = !snapToPalette || hasOffPaletteUsedHex;
  const effectiveIntegrationMode: PaletteIntegrationMode =
    placementMode === "overlay" ? "append" : paletteIntegration;

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    if (!isPngFile(file)) {
      setDecodedPng(null);
      setOverrides({});
      setErrorMessage("Please select a PNG image file.");
      return;
    }

    const requestId = fileRequestIdRef.current + 1;
    fileRequestIdRef.current = requestId;
    setIsDecoding(true);
    setErrorMessage(null);

    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(file);
      const naturalWidth = bitmap.width;
      const naturalHeight = bitmap.height;
      const maxSide = Math.max(naturalWidth, naturalHeight);
      const scale =
        maxSide > MAX_DECODE_DIMENSION ? MAX_DECODE_DIMENSION / maxSide : 1;
      const width = Math.max(1, Math.round(naturalWidth * scale));
      const height = Math.max(1, Math.round(naturalHeight * scale));

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (ctx === null) {
        throw new Error("Could not initialize 2D canvas context.");
      }

      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(bitmap, 0, 0, width, height);
      const imageData = ctx.getImageData(0, 0, width, height);

      if (fileRequestIdRef.current !== requestId) {
        return;
      }

      setDecodedPng({
        version: requestId,
        fileName: file.name,
        width,
        height,
        naturalWidth,
        naturalHeight,
        rgba: imageData.data,
      });
      setOverrides({});
    } catch {
      if (fileRequestIdRef.current !== requestId) {
        return;
      }
      setDecodedPng(null);
      setOverrides({});
      setErrorMessage(
        `Could not read ${file.name}. Make sure it is a valid PNG.`,
      );
    } finally {
      bitmap?.close();
      if (fileRequestIdRef.current === requestId) {
        setIsDecoding(false);
      }
    }
  }

  function handleSetOverride(sourceHex: HexColor, override: SwatchOverride) {
    setOverrides((prev) => ({ ...prev, [sourceHex]: override }));
  }

  function handleClearOverride(sourceHex: HexColor) {
    setOverrides((prev) => {
      if (!(sourceHex in prev)) {
        return prev;
      }
      const next: Partial<Record<HexColor, SwatchOverride>> = { ...prev };
      delete next[sourceHex];
      return next;
    });
  }

  function handleConfirm() {
    if (decodedPng === null || sampled === null || preview === null || isDecoding) {
      return;
    }
    if (target.kind === "board" && !hasAnyActivePanel) {
      setErrorMessage("Enable at least one panel or target a specific panel.");
      return;
    }

    const built = buildImportedPalette({
      previewPanels: preview.previewPanels,
      usedHexes: preview.usedHexes,
      palette,
      integrationMode: effectiveIntegrationMode,
      targetLayout: sampled.layout,
    });

    const statusMessage = buildImportStatusMessage({
      fileName: decodedPng.fileName,
      target,
      targetBeads: preview.targetBeads,
      integrationMode: effectiveIntegrationMode,
      paletteReplaced: built.nextPalette !== palette,
      nextPaletteLength: built.nextPalette.length,
      addedCount: built.addedCount,
    });

    onImport({
      nextPanels: built.nextPanels,
      nextPalette: built.nextPalette,
      nextSelectedColor: built.nextSelectedColor,
      target,
      statusMessage,
    });
  }

  function isTargetSelected(candidate: PngImportTarget): boolean {
    if (candidate.kind !== target.kind) {
      return false;
    }
    if (candidate.kind === "board" && target.kind === "board") {
      return true;
    }
    return (
      candidate.kind === "panel" &&
      target.kind === "panel" &&
      candidate.panel === target.panel
    );
  }

  const canConfirm =
    decodedPng !== null &&
    preview !== null &&
    !isDecoding &&
    (target.kind === "panel" || hasAnyActivePanel);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      onClick={() => {
        if (!isDecoding) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="png-import-title"
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-5xl flex-col rounded-xl border border-foreground/20 bg-surface shadow-2xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-foreground/15 px-5 py-4">
          <div className="space-y-1">
            <h2 id="png-import-title" className="text-lg font-medium">
              Import PNG
            </h2>
            <p className="text-xs text-foreground/70">
              Preview the bead pattern live, adjust sampling and color extraction,
              and remap or merge swatches before placing beads.
            </p>
          </div>
          <button
            type="button"
            disabled={isDecoding}
            onClick={onClose}
            aria-label="Close PNG import dialog"
            className="rounded-md px-2 py-1 text-sm text-foreground/70 hover:bg-foreground/10 hover:text-foreground disabled:opacity-40"
          >
            ✕
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(18rem,22rem)]">
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-foreground/80">
                  PNG file
                </label>
                <input
                  type="file"
                  accept="image/png"
                  data-testid="png-upload-input"
                  onChange={handleFileChange}
                  className="block w-full cursor-pointer rounded-lg border border-foreground/20 bg-background px-3 py-2 text-xs text-foreground file:mr-3 file:rounded-md file:border-0 file:bg-foreground/15 file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-foreground hover:file:bg-foreground/25"
                />
                {decodedPng !== null && (
                  <p className="font-mono text-xs text-foreground/75">
                    {decodedPng.fileName} · {decodedPng.naturalWidth}×
                    {decodedPng.naturalHeight} px
                  </p>
                )}
              </div>

              <div className="space-y-2 rounded-lg border border-foreground/15 bg-background p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-foreground">
                    Live preview
                  </span>
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-foreground/75">
                    <span>
                      Target {targetLayout.viewCols}×{targetLayout.viewRows}
                    </span>
                    {sampled !== null && preview !== null && (
                      <>
                        <span>·</span>
                        <span>
                          Image {sampled.destRect.width}×
                          {sampled.destRect.height}
                        </span>
                        <span>·</span>
                        <span>
                          {preview.targetBeads}{" "}
                          {preview.targetBeads === 1 ? "bead" : "beads"}
                        </span>
                        <span>·</span>
                        <span>
                          {preview.usedHexes.length}{" "}
                          {preview.usedHexes.length === 1 ? "color" : "colors"}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div
                  ref={previewContainerRef}
                  className="flex min-h-56 w-full items-center justify-center rounded-md border border-foreground/15 bg-surface/60 p-2"
                >
                  {isDecoding ? (
                    <p className="text-xs text-foreground/70">
                      Decoding PNG…
                    </p>
                  ) : decodedPng === null ? (
                    <p className="px-4 py-10 text-center text-xs text-foreground/65">
                      Choose a PNG file to inspect how its shape and colors map
                      onto the beading grid.
                    </p>
                  ) : sampled === null || sampled.layout.slots.length === 0 ? (
                    <p className="px-4 py-10 text-center text-xs text-foreground/65">
                      Enable at least one panel or target a specific panel to
                      preview.
                    </p>
                  ) : (
                    <div className="max-h-[440px] max-w-full overflow-auto">
                      <canvas
                        ref={previewCanvasRef}
                        data-testid="png-preview-canvas"
                        aria-label={`Live PNG import preview (${sampled.layout.viewCols} by ${sampled.layout.viewRows} beads)`}
                        className="mx-auto block"
                      />
                    </div>
                  )}
                </div>

                {decodedPng !== null &&
                  preview !== null &&
                  preview.swatches.length === 0 && (
                    <p className="text-xs text-foreground/65">
                      No opaque pixels remain with the current alpha cutoff and
                      background removal settings.
                    </p>
                  )}
              </div>

              {decodedPng !== null &&
                preview !== null &&
                preview.swatches.length > 0 && (
                  <ImportSwatchList
                    key={decodedPng.version}
                    swatches={preview.swatches}
                    palette={palette}
                    onSetOverride={handleSetOverride}
                    onClearOverride={handleClearOverride}
                    onResetAll={() => setOverrides({})}
                  />
                )}
            </div>

            <div className="space-y-4">
              <fieldset className="space-y-2">
                <legend className="text-xs font-medium text-foreground/80">
                  Target ({targetLayout.viewCols}×{targetLayout.viewRows} beads)
                </legend>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={!hasAnyActivePanel}
                    aria-pressed={isTargetSelected({ kind: "board" })}
                    onClick={() => setTarget({ kind: "board" })}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${
                      isTargetSelected({ kind: "board" })
                        ? "border-highlight bg-foreground/15 text-foreground ring-1 ring-highlight/60"
                        : "border-foreground/20 text-foreground/80 hover:bg-foreground/10"
                    }`}
                  >
                    Whole active board
                  </button>
                  {PANEL_INDICES.map((panel: PanelIndex) => {
                    const candidate: PngImportTarget = { kind: "panel", panel };
                    const selected = isTargetSelected(candidate);
                    return (
                      <button
                        key={panel}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setTarget(candidate)}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                          selected
                            ? "border-highlight bg-foreground/15 text-foreground ring-1 ring-highlight/60"
                            : "border-foreground/20 text-foreground/80 hover:bg-foreground/10"
                        }`}
                      >
                        Panel {panel + 1}
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <fieldset className="space-y-2">
                <legend className="text-xs font-medium text-foreground/80">
                  Sizing
                </legend>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-pressed={scaling === "fit"}
                    onClick={() => setScaling("fit")}
                    className={`rounded-lg border px-3 py-1.5 text-left text-xs transition ${
                      scaling === "fit"
                        ? "border-highlight bg-foreground/15 text-foreground ring-1 ring-highlight/60"
                        : "border-foreground/20 text-foreground/80 hover:bg-foreground/10"
                    }`}
                  >
                    <span className="block font-medium">Fit</span>
                    <span className="text-[11px] text-foreground/65">
                      Keep aspect ratio
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={scaling === "fill"}
                    onClick={() => setScaling("fill")}
                    className={`rounded-lg border px-3 py-1.5 text-left text-xs transition ${
                      scaling === "fill"
                        ? "border-highlight bg-foreground/15 text-foreground ring-1 ring-highlight/60"
                        : "border-foreground/20 text-foreground/80 hover:bg-foreground/10"
                    }`}
                  >
                    <span className="block font-medium">Fill</span>
                    <span className="text-[11px] text-foreground/65">
                      Stretch to target
                    </span>
                  </button>
                </div>

                <label className="block space-y-1">
                  <span className="flex items-center justify-between text-xs text-foreground/80">
                    <span>Scale</span>
                    <span className="font-mono text-[11px] text-foreground/75">
                      {scalePercent}%
                      {sampled !== null &&
                        ` · ${sampled.destRect.width}×${sampled.destRect.height}`}
                    </span>
                  </span>
                  <input
                    type="range"
                    min={MIN_IMPORT_SCALE_PERCENT}
                    max={MAX_IMPORT_SCALE_PERCENT}
                    step={1}
                    value={scalePercent}
                    onChange={(event) =>
                      setScalePercent(Number(event.target.value))
                    }
                    className="w-full accent-highlight"
                  />
                </label>
              </fieldset>

              <fieldset className="space-y-2">
                <legend className="text-xs font-medium text-foreground/80">
                  Placement
                </legend>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-pressed={placementMode === "replace"}
                    onClick={() => setPlacementMode("replace")}
                    className={`rounded-lg border px-3 py-1.5 text-left text-xs transition ${
                      placementMode === "replace"
                        ? "border-highlight bg-foreground/15 text-foreground ring-1 ring-highlight/60"
                        : "border-foreground/20 text-foreground/80 hover:bg-foreground/10"
                    }`}
                  >
                    <span className="block font-medium">Replace</span>
                    <span className="text-[11px] text-foreground/65">
                      Clear target first
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={placementMode === "overlay"}
                    onClick={() => setPlacementMode("overlay")}
                    className={`rounded-lg border px-3 py-1.5 text-left text-xs transition ${
                      placementMode === "overlay"
                        ? "border-highlight bg-foreground/15 text-foreground ring-1 ring-highlight/60"
                        : "border-foreground/20 text-foreground/80 hover:bg-foreground/10"
                    }`}
                  >
                    <span className="block font-medium">Overlay</span>
                    <span className="text-[11px] text-foreground/65">
                      Keep existing beads
                    </span>
                  </button>
                </div>
              </fieldset>

              <fieldset className="space-y-2">
                <legend className="text-xs font-medium text-foreground/80">
                  Sampling
                </legend>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-pressed={samplingMode === "crisp"}
                    onClick={() => setSamplingMode("crisp")}
                    className={`rounded-lg border px-3 py-1.5 text-left text-xs transition ${
                      samplingMode === "crisp"
                        ? "border-highlight bg-foreground/15 text-foreground ring-1 ring-highlight/60"
                        : "border-foreground/20 text-foreground/80 hover:bg-foreground/10"
                    }`}
                  >
                    <span className="block font-medium">Crisp / Flat Art</span>
                    <span className="text-[11px] text-foreground/65">
                      Sharp edges & sprites
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={samplingMode === "photo"}
                    onClick={() => setSamplingMode("photo")}
                    className={`rounded-lg border px-3 py-1.5 text-left text-xs transition ${
                      samplingMode === "photo"
                        ? "border-highlight bg-foreground/15 text-foreground ring-1 ring-highlight/60"
                        : "border-foreground/20 text-foreground/80 hover:bg-foreground/10"
                    }`}
                  >
                    <span className="block font-medium">Photo / Gradient</span>
                    <span className="text-[11px] text-foreground/65">
                      Smooth color blending
                    </span>
                  </button>
                </div>
              </fieldset>

              <fieldset className="space-y-2.5">
                <legend className="text-xs font-medium text-foreground/80">
                  Colors
                </legend>

                <label className="block space-y-1">
                  <span className="flex items-center justify-between text-xs text-foreground/80">
                    <span>Max colors</span>
                    <span className="font-mono text-[11px] text-foreground/75">
                      {maxColors}
                    </span>
                  </span>
                  <input
                    type="range"
                    min={MIN_IMPORT_COLORS}
                    max={maxColorsLimit}
                    step={1}
                    value={maxColors}
                    onChange={(event) =>
                      setMaxColors(Number(event.target.value))
                    }
                    className="w-full accent-highlight"
                  />
                </label>

                <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground/85">
                  <input
                    type="checkbox"
                    checked={snapToPalette}
                    onChange={(event) => setSnapToPalette(event.target.checked)}
                    className="h-3.5 w-3.5 accent-highlight"
                  />
                  <span>
                    Snap to active bead palette ({palette.length}{" "}
                    {palette.length === 1 ? "color" : "colors"})
                  </span>
                </label>

                {showPaletteIntegration && (
                  <div className="space-y-1.5 rounded-lg border border-foreground/15 bg-background p-2.5">
                    <span className="block text-[11px] font-medium text-foreground/75">
                      Palette integration
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        aria-pressed={effectiveIntegrationMode === "append"}
                        onClick={() => setPaletteIntegration("append")}
                        className={`rounded-md border px-2 py-1 text-xs font-medium transition ${
                          effectiveIntegrationMode === "append"
                            ? "border-highlight bg-foreground/15 text-foreground ring-1 ring-highlight/60"
                            : "border-foreground/20 text-foreground/80 hover:bg-foreground/10"
                        }`}
                      >
                        Append to palette
                      </button>
                      <button
                        type="button"
                        disabled={placementMode === "overlay"}
                        aria-pressed={effectiveIntegrationMode === "replace"}
                        onClick={() => setPaletteIntegration("replace")}
                        className={`rounded-md border px-2 py-1 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${
                          effectiveIntegrationMode === "replace"
                            ? "border-highlight bg-foreground/15 text-foreground ring-1 ring-highlight/60"
                            : "border-foreground/20 text-foreground/80 hover:bg-foreground/10"
                        }`}
                      >
                        Replace palette
                      </button>
                    </div>
                    {placementMode === "overlay" && (
                      <p className="text-[11px] text-foreground/65">
                        Overlay keeps existing board beads, so imported colors
                        are appended to the active palette.
                      </p>
                    )}
                  </div>
                )}
              </fieldset>

              <fieldset className="space-y-2.5">
                <legend className="text-xs font-medium text-foreground/80">
                  Background &amp; edges
                </legend>

                <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground/85">
                  <input
                    type="checkbox"
                    checked={removeBackground}
                    onChange={(event) =>
                      setRemoveBackground(event.target.checked)
                    }
                    className="h-3.5 w-3.5 accent-highlight"
                  />
                  <span>Remove solid background</span>
                </label>

                {removeBackground && (
                  <label className="block space-y-1">
                    <span className="flex items-center justify-between text-xs text-foreground/80">
                      <span>Tolerance</span>
                      <span className="font-mono text-[11px] text-foreground/75">
                        {backgroundTolerance}
                      </span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={backgroundTolerance}
                      onChange={(event) =>
                        setBackgroundTolerance(Number(event.target.value))
                      }
                      className="w-full accent-highlight"
                    />
                  </label>
                )}

                <label className="block space-y-1">
                  <span className="flex items-center justify-between text-xs text-foreground/80">
                    <span>Alpha cutoff</span>
                    <span className="font-mono text-[11px] text-foreground/75">
                      {alphaThreshold}
                    </span>
                  </span>
                  <input
                    type="range"
                    min={MIN_ALPHA_THRESHOLD}
                    max={MAX_ALPHA_THRESHOLD}
                    step={1}
                    value={alphaThreshold}
                    onChange={(event) =>
                      setAlphaThreshold(Number(event.target.value))
                    }
                    className="w-full accent-highlight"
                  />
                </label>
              </fieldset>

              <fieldset className="space-y-2">
                <legend className="text-xs font-medium text-foreground/80">
                  Dithering
                </legend>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { value: "none", label: "None" },
                      { value: "floyd-steinberg", label: "Floyd-Steinberg" },
                      { value: "atkinson", label: "Atkinson" },
                    ] as const
                  ).map((option) => {
                    const selected = dithering === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setDithering(option.value)}
                        className={`rounded-lg border px-2 py-1.5 text-center text-xs font-medium transition ${
                          selected
                            ? "border-highlight bg-foreground/15 text-foreground ring-1 ring-highlight/60"
                            : "border-foreground/20 text-foreground/80 hover:bg-foreground/10"
                        }`}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-foreground/15 px-5 py-3">
          <div className="min-w-0 flex-1">
            {errorMessage !== null && (
              <p role="alert" className="text-xs text-red-400">
                {errorMessage}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isDecoding}
              onClick={onClose}
              className="rounded-lg border border-foreground/20 px-3.5 py-1.5 text-xs font-medium hover:bg-foreground/10 disabled:opacity-40"
            >
              Cancel
            </button>
            <button
              type="button"
              data-testid="png-import-confirm"
              disabled={!canConfirm}
              onClick={handleConfirm}
              className="rounded-lg bg-accent px-4 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isDecoding ? "Reading…" : "Import"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
