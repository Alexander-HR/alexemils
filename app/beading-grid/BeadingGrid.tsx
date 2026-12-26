"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_ACTIVE_PANELS,
  DEFAULT_PRESET_PALETTE,
  PANEL_SIZE,
  beginStroke,
  buildBeadSummary,
  clearActivePanels,
  clearAllPanels,
  clearPanel,
  commitPanels,
  computeBoardLayout,
  createBoardHistory,
  endStroke,
  floodFill,
  formatBeadExportJson,
  paintInStroke,
  recolorHex,
  redoHistory,
  remapPanelsToPalette,
  undoHistory,
  type ActivePanels,
  type BeadCell,
  type BeadingTool,
  type BoardHistory,
  type BoardView,
  type HexColor,
  type PaletteSwatch,
  type PanelArrangement,
  type PanelIndex,
  type PanelTuple,
  type PngImportTarget,
  type ViewCoord,
} from "./beading";
import {
  attachCanvasInteractions,
  computeCanvasMetrics,
  getCellDescription,
  renderBoardCanvas,
  type CanvasInteractionState,
} from "./gridView";
import BeadSummary from "./BeadSummary";
import BoardControls, { type ToolKind } from "./BoardControls";
import PalettePanel from "./PalettePanel";
import PngImportDialog from "./PngImportDialog";

const FALLBACK_CONTAINER_WIDTH = 640;

type StatusNotice =
  | { readonly kind: "idle" }
  | { readonly kind: "info"; readonly message: string }
  | { readonly kind: "error"; readonly message: string };

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

function withPanelActive(
  activePanels: ActivePanels,
  panel: PanelIndex,
  nextValue: boolean,
): ActivePanels {
  if (activePanels[panel] === nextValue) {
    return activePanels;
  }
  return [
    panel === 0 ? nextValue : activePanels[0],
    panel === 1 ? nextValue : activePanels[1],
    panel === 2 ? nextValue : activePanels[2],
    panel === 3 ? nextValue : activePanels[3],
  ];
}

export default function BeadingGrid() {
  const [history, setHistory] = useState<BoardHistory>(() =>
    createBoardHistory(),
  );
  const [arrangement, setArrangement] = useState<PanelArrangement>("2x2");
  const [activePanels, setActivePanels] =
    useState<ActivePanels>(DEFAULT_ACTIVE_PANELS);
  const [view, setView] = useState<BoardView>({ kind: "full" });
  const [showSeams, setShowSeams] = useState<boolean>(true);
  const [palette, setPalette] = useState<readonly PaletteSwatch[]>(
    DEFAULT_PRESET_PALETTE.colors,
  );
  const [selectedColor, setSelectedColor] = useState<HexColor>(
    DEFAULT_PRESET_PALETTE.colors[2].hex,
  );
  const [toolKind, setToolKind] = useState<ToolKind>("brush");
  const [hoverCoord, setHoverCoord] = useState<ViewCoord | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(
    FALLBACK_CONTAINER_WIDTH,
  );
  const [isPngDialogOpen, setIsPngDialogOpen] = useState<boolean>(false);
  const [status, setStatus] = useState<StatusNotice>({ kind: "idle" });

  const boardContainerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const panels = history.present;
  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;

  const layout = useMemo(
    () => computeBoardLayout(arrangement, activePanels, view),
    [arrangement, activePanels, view],
  );

  const metrics = useMemo(
    () => computeCanvasMetrics(layout, containerWidth),
    [layout, containerWidth],
  );

  const summary = useMemo(
    () => buildBeadSummary(panels, activePanels, palette),
    [panels, activePanels, palette],
  );

  const jsonOutput = useMemo(
    () => formatBeadExportJson(panels, activePanels, arrangement, palette),
    [panels, activePanels, arrangement, palette],
  );

  const offPaletteBeadCount = useMemo(
    () =>
      summary.colors.reduce(
        (sum, entry) => sum + (entry.inPalette ? 0 : entry.count),
        0,
      ),
    [summary.colors],
  );

  const hasActiveBoard = layout.slots.length > 0;
  const effectiveHoverCoord = hasActiveBoard ? hoverCoord : null;

  const interactionStateRef = useRef<CanvasInteractionState>({
    layout,
    mode: "paint",
    onStrokeStart: () => {},
    onStrokeMove: () => {},
    onStrokeEnd: () => {},
    onFill: () => {},
    onHover: () => {},
  });

  useEffect(() => {
    const tool: BeadingTool =
      toolKind === "eraser"
        ? { kind: "eraser" }
        : toolKind === "fill"
          ? { kind: "fill", color: selectedColor }
          : { kind: "brush", color: selectedColor };
    const paintColor: BeadCell = tool.kind === "eraser" ? null : tool.color;
    const mode: CanvasInteractionState["mode"] =
      tool.kind === "fill" ? "fill" : "paint";

    interactionStateRef.current = {
      layout,
      mode,
      onStrokeStart: (coords) => {
        setHistory((h) =>
          paintInStroke(beginStroke(h), layout, coords, paintColor),
        );
      },
      onStrokeMove: (coords) => {
        setHistory((h) => paintInStroke(h, layout, coords, paintColor));
      },
      onStrokeEnd: () => {
        setHistory((h) => endStroke(h));
      },
      onFill: (coord) => {
        setHistory((h) =>
          commitPanels(
            h,
            floodFill(h.present, layout, coord.col, coord.row, paintColor),
          ),
        );
      },
      onHover: (coord) => {
        setHoverCoord(coord);
      },
    };
  }, [layout, selectedColor, toolKind]);

  useEffect(() => {
    const container = boardContainerRef.current;
    if (container === null || typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (width !== undefined && width > 0) {
        setContainerWidth(Math.floor(width));
      }
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!hasActiveBoard) {
      return;
    }
    const canvas = canvasRef.current;
    if (canvas === null) {
      return;
    }
    return attachCanvasInteractions(canvas, () => interactionStateRef.current);
  }, [hasActiveBoard]);

  useEffect(() => {
    if (!hasActiveBoard) {
      return;
    }
    const canvas = canvasRef.current;
    if (canvas === null) {
      return;
    }
    renderBoardCanvas(canvas, {
      panels,
      layout,
      showSeams,
      hoverCoord: effectiveHoverCoord,
      cssWidth: metrics.cssWidth,
      cssHeight: metrics.cssHeight,
    });
  }, [
    effectiveHoverCoord,
    hasActiveBoard,
    layout,
    metrics.cssHeight,
    metrics.cssWidth,
    panels,
    showSeams,
  ]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isPngDialogOpen || isEditableTarget(event.target) || event.altKey) {
        return;
      }
      const key = event.key.toLowerCase();
      if ((event.metaKey || event.ctrlKey) && key === "z") {
        event.preventDefault();
        setHistory((h) => (event.shiftKey ? redoHistory(h) : undoHistory(h)));
      } else if (event.ctrlKey && !event.metaKey && key === "y") {
        event.preventDefault();
        setHistory((h) => redoHistory(h));
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isPngDialogOpen]);

  function handleArrangementChange(next: PanelArrangement) {
    setArrangement(next);
    setHoverCoord(null);
  }

  function handleTogglePanelActive(panel: PanelIndex) {
    const nextValue = !activePanels[panel];
    setActivePanels((prev) => withPanelActive(prev, panel, nextValue));
    if (!nextValue && view.kind === "panel" && view.panel === panel) {
      setView({ kind: "full" });
    }
    setHoverCoord(null);
  }

  function handleTogglePanelFocus(panel: PanelIndex) {
    if (view.kind === "panel" && view.panel === panel) {
      setView({ kind: "full" });
      setHoverCoord(null);
      return;
    }
    if (!activePanels[panel]) {
      setActivePanels((prev) => withPanelActive(prev, panel, true));
    }
    setView({ kind: "panel", panel });
    setHoverCoord(null);
  }

  function handleSelectSwatch(hex: HexColor) {
    setSelectedColor(hex);
    if (toolKind === "eraser") {
      setToolKind("brush");
    }
  }

  function handleReplacePalette(
    nextPalette: readonly PaletteSwatch[],
    nextSelectedColor: HexColor,
    statusMessage: string,
  ) {
    setPalette(nextPalette);
    setSelectedColor(nextSelectedColor);
    if (toolKind === "eraser") {
      setToolKind("brush");
    }
    setStatus({ kind: "info", message: statusMessage });
  }

  function handleUpdateSwatch(options: {
    readonly nextPalette: readonly PaletteSwatch[];
    readonly oldHex: HexColor;
    readonly newHex: HexColor;
    readonly statusMessage: string;
  }) {
    setPalette(options.nextPalette);
    setSelectedColor(options.newHex);
    if (options.oldHex !== options.newHex) {
      setHistory((h) =>
        commitPanels(
          h,
          recolorHex(h.present, options.oldHex, options.newHex),
        ),
      );
    }
    setStatus({ kind: "info", message: options.statusMessage });
  }

  function handleRemapBoard() {
    if (offPaletteBeadCount === 0) {
      setStatus({
        kind: "info",
        message: "All beads on active panels already match the active palette.",
      });
      return;
    }
    setHistory((h) =>
      commitPanels(h, remapPanelsToPalette(h.present, palette, activePanels)),
    );
    setStatus({
      kind: "info",
      message: `Remapped ${offPaletteBeadCount} off-palette beads to the active palette.`,
    });
  }

  function handleExportJson() {
    const blob = new Blob([jsonOutput], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "beading-counts.json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setStatus({ kind: "info", message: "Downloaded beading-counts.json" });
  }

  function handleClearFocusedPanel(panel: PanelIndex) {
    setHistory((h) => commitPanels(h, clearPanel(h.present, panel)));
    setStatus({ kind: "info", message: `Cleared Panel ${panel + 1}.` });
  }

  function handleClearActiveBoard() {
    setHistory((h) =>
      commitPanels(h, clearActivePanels(h.present, activePanels)),
    );
    setStatus({ kind: "info", message: "Cleared active panels." });
  }

  function handleClearAllPanels() {
    setHistory((h) => commitPanels(h, clearAllPanels()));
    setStatus({ kind: "info", message: "Cleared all 4 panels." });
  }

  function handlePngImport(options: {
    readonly nextPanels: PanelTuple;
    readonly nextPalette: readonly PaletteSwatch[];
    readonly nextSelectedColor: HexColor | null;
    readonly target: PngImportTarget;
    readonly statusMessage: string;
  }) {
    setHistory((h) => commitPanels(h, options.nextPanels));
    const paletteChanged = options.nextPalette !== palette;
    if (paletteChanged) {
      setPalette(options.nextPalette);
    }
    const selectedStillInPalette = options.nextPalette.some(
      (swatch) => swatch.hex === selectedColor,
    );
    if (
      options.nextSelectedColor !== null &&
      (paletteChanged || !selectedStillInPalette)
    ) {
      setSelectedColor(options.nextSelectedColor);
      if (options.nextSelectedColor !== selectedColor && toolKind === "eraser") {
        setToolKind("brush");
      }
    }
    if (
      options.target.kind === "panel" &&
      !activePanels[options.target.panel]
    ) {
      const importedPanel = options.target.panel;
      setActivePanels((prev) => withPanelActive(prev, importedPanel, true));
    }
    setIsPngDialogOpen(false);
    setStatus({ kind: "info", message: options.statusMessage });
  }

  const viewDimensionsLabel =
    view.kind === "panel"
      ? `Panel ${view.panel + 1} · ${PANEL_SIZE}×${PANEL_SIZE}`
      : hasActiveBoard
        ? `${layout.viewCols}×${layout.viewRows}`
        : "0 panels active";

  const hoverDescription =
    effectiveHoverCoord !== null
      ? getCellDescription(panels, layout, effectiveHoverCoord, palette)
      : "Hover a cell to inspect";

  return (
    <div className="mb-12 space-y-6">
      <header className="space-y-1">
        <h1 className="text-4xl font-light">Beading Grid</h1>
        <p className="text-foreground/75">
          Design across four stitched {PANEL_SIZE}×{PANEL_SIZE} bead panels with
          brush, fill bucket, custom palettes, and PNG import.
        </p>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-4">
          <section className="space-y-4 rounded-xl border border-foreground/15 bg-surface p-4">
            <BoardControls
              arrangement={arrangement}
              activePanels={activePanels}
              view={view}
              showSeams={showSeams}
              toolKind={toolKind}
              selectedColor={selectedColor}
              canUndo={canUndo}
              canRedo={canRedo}
              onArrangementChange={handleArrangementChange}
              onTogglePanelActive={handleTogglePanelActive}
              onTogglePanelFocus={handleTogglePanelFocus}
              onExitFocus={() => {
                setView({ kind: "full" });
                setHoverCoord(null);
              }}
              onToggleSeams={() => setShowSeams((prev) => !prev)}
              onSelectTool={setToolKind}
              onUndo={() => setHistory((h) => undoHistory(h))}
              onRedo={() => setHistory((h) => redoHistory(h))}
              onOpenPngImport={() => setIsPngDialogOpen(true)}
              onExportJson={handleExportJson}
              onClearFocusedPanel={handleClearFocusedPanel}
              onClearActiveBoard={handleClearActiveBoard}
              onClearAllPanels={handleClearAllPanels}
            />

            <div
              ref={boardContainerRef}
              className="w-full rounded-lg border border-foreground/20 bg-background p-2"
            >
              {hasActiveBoard ? (
                <div className="overflow-auto">
                  <canvas
                    ref={canvasRef}
                    aria-label={
                      view.kind === "panel"
                        ? `Panel ${view.panel + 1} ${PANEL_SIZE} by ${PANEL_SIZE} beading grid`
                        : `${layout.viewCols} by ${layout.viewRows} beading grid`
                    }
                    className={`mx-auto block touch-none select-none ${
                      toolKind === "fill" ? "cursor-cell" : "cursor-crosshair"
                    }`}
                  />
                </div>
              ) : (
                <div className="flex min-h-60 flex-col items-center justify-center gap-3 px-4 py-12 text-center">
                  <p className="text-sm text-foreground/75">
                    All four panels are hidden. Turn on a panel above or show
                    the full board.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setActivePanels(DEFAULT_ACTIVE_PANELS);
                      setView({ kind: "full" });
                    }}
                    className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:opacity-90"
                  >
                    Show all 4 panels
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-3 text-foreground/75">
                <span className="rounded bg-background px-2 py-0.5 font-mono text-foreground">
                  {viewDimensionsLabel}
                </span>
                <span className="font-mono">{hoverDescription}</span>
              </div>
              {status.kind !== "idle" && (
                <span
                  role="status"
                  className={
                    status.kind === "error"
                      ? "text-red-400"
                      : "text-foreground/75"
                  }
                >
                  {status.message}
                </span>
              )}
            </div>
          </section>

          <PalettePanel
            palette={palette}
            selectedColor={selectedColor}
            totalActiveBeads={summary.totalBeads}
            offPaletteBeadCount={offPaletteBeadCount}
            onSelectSwatch={handleSelectSwatch}
            onReplacePalette={handleReplacePalette}
            onUpdateSwatch={handleUpdateSwatch}
            onRemapBoard={handleRemapBoard}
          />
        </div>

        <BeadSummary
          summary={summary}
          palette={palette}
          view={view}
          jsonOutput={jsonOutput}
          onExportJson={handleExportJson}
        />
      </div>

      {isPngDialogOpen && (
        <PngImportDialog
          panels={panels}
          arrangement={arrangement}
          activePanels={activePanels}
          view={view}
          showSeams={showSeams}
          palette={palette}
          onClose={() => setIsPngDialogOpen(false)}
          onImport={handlePngImport}
        />
      )}
    </div>
  );
}
