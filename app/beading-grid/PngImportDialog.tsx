"use client";

import { useEffect, useRef, useState } from "react";
import {
  PANEL_INDICES,
  buildBeadSummary,
  computeBoardLayout,
  quantizeRgbaToPanels,
  type ActivePanels,
  type BoardView,
  type PaletteSwatch,
  type PanelArrangement,
  type PanelIndex,
  type PanelTuple,
  type PngImportScaling,
  type PngImportTarget,
} from "./beading";

const MAX_DECODE_DIMENSION = 256;

interface PngImportDialogProps {
  readonly panels: PanelTuple;
  readonly arrangement: PanelArrangement;
  readonly activePanels: ActivePanels;
  readonly view: BoardView;
  readonly palette: readonly PaletteSwatch[];
  readonly onClose: () => void;
  readonly onImport: (options: {
    readonly nextPanels: PanelTuple;
    readonly target: PngImportTarget;
    readonly statusMessage: string;
  }) => void;
}

interface SelectedPngFile {
  readonly file: File;
  readonly width: number;
  readonly height: number;
}

function isPngFile(file: File): boolean {
  if (file.type === "image/png") return true;
  return file.type === "" && file.name.toLowerCase().endsWith(".png");
}

function countPanelBeads(cells: readonly (string | null)[]): number {
  let count = 0;
  for (let i = 0; i < cells.length; i += 1) {
    if (cells[i] !== null) {
      count += 1;
    }
  }
  return count;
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

export default function PngImportDialog({
  panels,
  arrangement,
  activePanels,
  view,
  palette,
  onClose,
  onImport,
}: PngImportDialogProps) {
  const hasAnyActivePanel = activePanels.some(Boolean);
  const [target, setTarget] = useState<PngImportTarget>(() =>
    defaultImportTarget(view, activePanels),
  );
  const [scaling, setScaling] = useState<PngImportScaling>("fit");
  const [selectedFile, setSelectedFile] = useState<SelectedPngFile | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState<boolean>(false);
  const fileRequestIdRef = useRef<number>(0);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isImporting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isImporting, onClose]);

  const targetLayout = computeBoardLayout(
    arrangement,
    activePanels,
    target.kind === "board"
      ? { kind: "full" }
      : { kind: "panel", panel: target.panel },
  );

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    if (!isPngFile(file)) {
      setSelectedFile(null);
      setErrorMessage("Please select a PNG image file.");
      return;
    }

    const requestId = fileRequestIdRef.current + 1;
    fileRequestIdRef.current = requestId;
    setErrorMessage(null);

    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(file);
      if (fileRequestIdRef.current !== requestId) {
        return;
      }
      setSelectedFile({
        file,
        width: bitmap.width,
        height: bitmap.height,
      });
    } catch {
      if (fileRequestIdRef.current !== requestId) {
        return;
      }
      setSelectedFile(null);
      setErrorMessage(`Could not read ${file.name}. Make sure it is a valid PNG.`);
    } finally {
      bitmap?.close();
    }
  }

  async function handleConfirm() {
    if (selectedFile === null || isImporting) {
      return;
    }
    if (target.kind === "board" && !hasAnyActivePanel) {
      setErrorMessage("Enable at least one panel or target a specific panel.");
      return;
    }

    setIsImporting(true);
    setErrorMessage(null);

    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(selectedFile.file);
      const maxSide = Math.max(bitmap.width, bitmap.height);
      const scale =
        maxSide > MAX_DECODE_DIMENSION ? MAX_DECODE_DIMENSION / maxSide : 1;
      const targetWidth = Math.max(1, Math.round(bitmap.width * scale));
      const targetHeight = Math.max(1, Math.round(bitmap.height * scale));

      const canvas = document.createElement("canvas");
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext("2d");
      if (ctx === null) {
        throw new Error("Could not initialize 2D canvas context.");
      }

      ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
      const imageData = ctx.getImageData(0, 0, targetWidth, targetHeight);
      const nextPanels = quantizeRgbaToPanels({
        rgba: imageData.data,
        width: targetWidth,
        height: targetHeight,
        panels,
        arrangement,
        activePanels,
        target,
        scaling,
        palette,
      });

      const importedBeads =
        target.kind === "panel"
          ? countPanelBeads(nextPanels[target.panel])
          : buildBeadSummary(nextPanels, activePanels, palette).totalBeads;
      const destination =
        target.kind === "panel"
          ? `Panel ${target.panel + 1}`
          : "active board";

      onImport({
        nextPanels,
        target,
        statusMessage: `Imported ${selectedFile.file.name} to ${destination} (${importedBeads} beads).`,
      });
    } catch {
      setErrorMessage(
        `Could not import ${selectedFile.file.name}. Make sure it is a valid PNG.`,
      );
      setIsImporting(false);
    } finally {
      bitmap?.close();
    }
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      onClick={() => {
        if (!isImporting) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="png-import-title"
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-md space-y-4 rounded-xl border border-foreground/20 bg-surface p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 id="png-import-title" className="text-lg font-medium">
              Import PNG
            </h2>
            <p className="text-xs text-foreground/70">
              Colors are quantized to your active palette ({palette.length}{" "}
              {palette.length === 1 ? "color" : "colors"}).
            </p>
          </div>
          <button
            type="button"
            disabled={isImporting}
            onClick={onClose}
            aria-label="Close PNG import dialog"
            className="rounded-md px-2 py-1 text-sm text-foreground/70 hover:bg-foreground/10 hover:text-foreground disabled:opacity-40"
          >
            ✕
          </button>
        </div>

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
          {selectedFile !== null && (
            <p className="font-mono text-xs text-foreground/75">
              {selectedFile.file.name} · {selectedFile.width}×{selectedFile.height} px
            </p>
          )}
        </div>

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
          <legend className="text-xs font-medium text-foreground/80">Scaling</legend>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              aria-pressed={scaling === "fit"}
              onClick={() => setScaling("fit")}
              className={`rounded-lg border px-3 py-2 text-left text-xs transition ${
                scaling === "fit"
                  ? "border-highlight bg-foreground/15 text-foreground ring-1 ring-highlight/60"
                  : "border-foreground/20 text-foreground/80 hover:bg-foreground/10"
              }`}
            >
              <span className="block font-medium">Fit</span>
              <span className="text-foreground/65">Preserve aspect ratio</span>
            </button>
            <button
              type="button"
              aria-pressed={scaling === "fill"}
              onClick={() => setScaling("fill")}
              className={`rounded-lg border px-3 py-2 text-left text-xs transition ${
                scaling === "fill"
                  ? "border-highlight bg-foreground/15 text-foreground ring-1 ring-highlight/60"
                  : "border-foreground/20 text-foreground/80 hover:bg-foreground/10"
              }`}
            >
              <span className="block font-medium">Fill</span>
              <span className="text-foreground/65">Stretch to target</span>
            </button>
          </div>
        </fieldset>

        {errorMessage !== null && (
          <p role="alert" className="text-xs text-red-400">
            {errorMessage}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={isImporting}
            onClick={onClose}
            className="rounded-lg border border-foreground/20 px-3.5 py-1.5 text-xs font-medium hover:bg-foreground/10 disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={selectedFile === null || isImporting}
            onClick={handleConfirm}
            className="rounded-lg bg-accent px-4 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {isImporting ? "Importing…" : "Import"}
          </button>
        </div>
      </div>
    </div>
  );
}
