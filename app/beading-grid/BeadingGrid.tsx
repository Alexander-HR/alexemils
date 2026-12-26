"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
  paintCell,
  paintInStroke,
  quantizeRgbaToGrid,
  redoHistory,
  undoHistory,
  type BeadCell,
  type GridHistory,
} from "./beading";
import {
  attachGridInteractions,
  renderGrid,
  type GridInteractionHandlers,
} from "./gridView";

const MAX_DECODE_DIMENSION = 128;

function isPngFile(file: File): boolean {
  if (file.type === "image/png") return true;
  return file.type === "" && file.name.toLowerCase().endsWith(".png");
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

export default function BeadingGrid() {
  const [history, setHistory] = useState<GridHistory>(() => createHistory());
  const [selectedColor, setSelectedColor] = useState<BeadCell>(PALETTE[2].id);
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [isErrorStatus, setIsErrorStatus] = useState<boolean>(false);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const handlersRef = useRef<GridInteractionHandlers>({
    onStrokeStart: () => {},
    onStrokeMove: () => {},
    onStrokeEnd: () => {},
    onCellClick: () => {},
  });
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const grid = history.present;
  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;

  useEffect(() => {
    handlersRef.current = {
      onStrokeStart: (index) => {
        setHistory((h) => paintInStroke(beginStroke(h), index, selectedColor));
      },
      onStrokeMove: (index) => {
        setHistory((h) => paintInStroke(h, index, selectedColor));
      },
      onStrokeEnd: () => {
        setHistory((h) => endStroke(h));
      },
      onCellClick: (index) => {
        setHistory((h) => commitGrid(h, paintCell(h.present, index, selectedColor)));
      },
    };
  }, [selectedColor]);

  useEffect(() => {
    const el = gridRef.current;
    if (!el) return;
    return attachGridInteractions(el, () => handlersRef.current);
  }, []);

  useEffect(() => {
    const el = gridRef.current;
    if (!el) return;
    renderGrid(el, grid, GRID_SIZE);
  }, [grid]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isEditableTarget(event.target)) return;
      if (event.altKey) return;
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
  }, []);

  const summary = useMemo(() => buildBeadCountExport(grid), [grid]);
  const jsonOutput = useMemo(() => formatBeadExportJson(grid), [grid]);

  async function handlePngUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;

    if (!isPngFile(file)) {
      setIsErrorStatus(true);
      setStatusMessage("Please select a PNG image file.");
      return;
    }

    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(file);
      const maxSide = Math.max(bitmap.width, bitmap.height);
      const scale = maxSide > MAX_DECODE_DIMENSION ? MAX_DECODE_DIMENSION / maxSide : 1;
      const targetWidth = Math.max(1, Math.round(bitmap.width * scale));
      const targetHeight = Math.max(1, Math.round(bitmap.height * scale));

      const canvas = document.createElement("canvas");
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        throw new Error("Could not initialize 2D canvas context.");
      }

      ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
      const imageData = ctx.getImageData(0, 0, targetWidth, targetHeight);
      const quantized = quantizeRgbaToGrid(imageData.data, targetWidth, targetHeight);
      const nextSummary = buildBeadCountExport(quantized);

      setHistory((h) => commitGrid(h, quantized));
      setIsErrorStatus(false);
      setStatusMessage(`Imported ${file.name} (${nextSummary.totalBeads} beads)`);
    } catch {
      setIsErrorStatus(true);
      setStatusMessage(`Could not import ${file.name}. Make sure it is a valid PNG.`);
    } finally {
      bitmap?.close();
    }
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
    setIsErrorStatus(false);
    setStatusMessage("Downloaded beading-counts.json");
  }

  function handleClear() {
    setHistory((h) => commitGrid(h, createGrid()));
    setIsErrorStatus(false);
    setStatusMessage("");
  }

  const totalCells = GRID_SIZE * GRID_SIZE;

  return (
    <div className="mb-12 space-y-6">
      <header className="space-y-1">
        <h1 className="text-4xl font-light">Beading Grid Prototype</h1>
        <p className="text-foreground/75">
          Click, drag, or import a PNG to place beads on the {GRID_SIZE}x{GRID_SIZE} board. Undo
          and redo strokes, and export live counts as JSON.
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section className="space-y-4 rounded-xl border border-foreground/15 bg-surface p-4">
          <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Bead palette">
            {PALETTE.map((color) => {
              const selected = selectedColor === color.id;
              return (
                <button
                  key={color.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setSelectedColor(color.id)}
                  className={`flex items-center gap-2 rounded-full border px-3 py-1 text-sm transition ${
                    selected
                      ? "border-highlight bg-foreground/15 ring-2 ring-highlight/60"
                      : "border-foreground/20 hover:bg-foreground/10"
                  }`}
                >
                  <span
                    aria-hidden
                    className="h-4 w-4 rounded-full border border-foreground/30"
                    style={{ backgroundColor: color.hex }}
                  />
                  {color.name}
                </button>
              );
            })}
            <button
              type="button"
              role="radio"
              aria-checked={selectedColor === null}
              onClick={() => setSelectedColor(null)}
              className={`rounded-full border px-3 py-1 text-sm transition ${
                selectedColor === null
                  ? "border-highlight bg-foreground/15 ring-2 ring-highlight/60"
                  : "border-foreground/20 hover:bg-foreground/10"
              }`}
            >
              Eraser
            </button>
          </div>

          <div
            ref={gridRef}
            className="mx-auto grid aspect-square w-full max-w-[34rem] touch-none select-none grid-cols-16 gap-0.5 rounded-lg border border-foreground/20 bg-background p-2"
            aria-label="16 by 16 beading grid"
            role="group"
          />

          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png"
              data-testid="png-upload-input"
              onChange={handlePngUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="rounded-lg border border-foreground/20 px-4 py-2 text-sm hover:bg-foreground/10"
            >
              Import PNG
            </button>
            <button
              type="button"
              data-testid="undo-button"
              disabled={!canUndo}
              onClick={() => setHistory((h) => undoHistory(h))}
              className="rounded-lg border border-foreground/20 px-4 py-2 text-sm hover:bg-foreground/10 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Undo
            </button>
            <button
              type="button"
              data-testid="redo-button"
              disabled={!canRedo}
              onClick={() => setHistory((h) => redoHistory(h))}
              className="rounded-lg border border-foreground/20 px-4 py-2 text-sm hover:bg-foreground/10 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Redo
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:opacity-90"
            >
              Export JSON
            </button>
            <button
              type="button"
              onClick={handleClear}
              className="rounded-lg border border-foreground/20 px-4 py-2 text-sm hover:bg-foreground/10"
            >
              Clear grid
            </button>
            {statusMessage && (
              <span
                className={`text-sm ${isErrorStatus ? "text-red-500" : "text-foreground/75"}`}
                role="status"
              >
                {statusMessage}
              </span>
            )}
          </div>
        </section>

        <aside className="space-y-4 rounded-xl border border-foreground/15 bg-surface p-4">
          <div className="flex items-baseline justify-between">
            <h2 className="text-xl font-medium">Bead summary</h2>
            <span className="font-mono text-sm text-foreground/75" data-testid="total-beads">
              {summary.totalBeads} / {totalCells}
            </span>
          </div>

          <ul className="space-y-2" aria-label="Bead counts per color">
            {PALETTE.map((color) => {
              const count = summary.counts[color.id];
              return (
                <li
                  key={color.id}
                  className={`flex items-center justify-between rounded-md border border-foreground/10 px-3 py-1.5 text-sm ${
                    count === 0 ? "opacity-55" : "bg-foreground/[0.04]"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span
                      aria-hidden
                      className="h-3.5 w-3.5 rounded-full border border-foreground/30"
                      style={{ backgroundColor: color.hex }}
                    />
                    <span>{color.name}</span>
                  </span>
                  <span className="font-mono" data-testid={`count-${color.id}`}>
                    {count}
                  </span>
                </li>
              );
            })}
          </ul>

          <div className="space-y-1.5">
            <h3 className="text-sm font-medium text-foreground/80">JSON output</h3>
            <pre
              data-testid="json-preview"
              className="max-h-64 overflow-auto rounded-lg border border-foreground/15 bg-background p-3 font-mono text-xs"
            >
              {jsonOutput}
            </pre>
          </div>
        </aside>
      </div>
    </div>
  );
}
