"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  GRID_SIZE,
  PALETTE,
  PALETTE_BY_ID,
  buildBeadCountExport,
  createGrid,
  formatBeadExportJson,
  paintCell,
  type BeadCell,
} from "./beading";

function getCellIndexFromPoint(clientX: number, clientY: number): number | null {
  const el = document.elementFromPoint(clientX, clientY);
  if (!(el instanceof HTMLElement)) return null;
  const raw = el.closest<HTMLElement>("[data-cell-index]")?.dataset.cellIndex;
  if (raw === undefined) return null;
  const index = Number(raw);
  return Number.isInteger(index) ? index : null;
}

export default function BeadingGrid() {
  const [grid, setGrid] = useState<readonly BeadCell[]>(() => createGrid());
  const [selectedColor, setSelectedColor] = useState<BeadCell>(PALETTE[2].id);
  const [exportStatus, setExportStatus] = useState<string>("");
  const isPaintingRef = useRef(false);

  useEffect(() => {
    const stopPainting = () => {
      isPaintingRef.current = false;
    };
    window.addEventListener("pointerup", stopPainting);
    window.addEventListener("pointercancel", stopPainting);
    return () => {
      window.removeEventListener("pointerup", stopPainting);
      window.removeEventListener("pointercancel", stopPainting);
    };
  }, []);

  const summary = useMemo(() => buildBeadCountExport(grid), [grid]);
  const jsonOutput = useMemo(() => formatBeadExportJson(grid), [grid]);

  function applyPaint(index: number) {
    setGrid((current) => paintCell(current, index, selectedColor));
  }

  function handlePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const index = getCellIndexFromPoint(event.clientX, event.clientY);
    if (index === null) return;
    event.preventDefault();
    isPaintingRef.current = true;
    applyPaint(index);
  }

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!isPaintingRef.current) return;
    if (event.pointerType === "mouse" && (event.buttons & 1) === 0) {
      isPaintingRef.current = false;
      return;
    }
    const index = getCellIndexFromPoint(event.clientX, event.clientY);
    if (index !== null) {
      applyPaint(index);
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
    setExportStatus("Downloaded beading-counts.json");
  }

  function handleClear() {
    setGrid(createGrid());
    setExportStatus("");
  }

  const totalCells = GRID_SIZE * GRID_SIZE;

  return (
    <div className="mb-12 space-y-6">
      <header className="space-y-1">
        <h1 className="text-4xl font-light">Beading Grid Prototype</h1>
        <p className="text-foreground/75">
          Click or drag to place beads on the {GRID_SIZE}x{GRID_SIZE} board. Counts update live and
          export as JSON.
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
            className="mx-auto grid aspect-square w-full max-w-[34rem] touch-none select-none grid-cols-16 gap-0.5 rounded-lg border border-foreground/20 bg-background p-2"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            aria-label="16 by 16 beading grid"
            role="group"
          >
            {grid.map((cell, index) => {
              const row = Math.floor(index / GRID_SIZE) + 1;
              const col = (index % GRID_SIZE) + 1;
              const color = cell ? PALETTE_BY_ID[cell] : null;
              return (
                <button
                  key={index}
                  type="button"
                  data-cell-index={index}
                  onClick={() => applyPaint(index)}
                  aria-label={`Row ${row}, Column ${col}: ${color ? color.name : "Empty"}`}
                  className="flex aspect-square items-center justify-center rounded-sm bg-foreground/[0.04] transition-colors hover:bg-foreground/10 focus-visible:outline-2 focus-visible:outline-highlight"
                >
                  {color ? (
                    <span
                      aria-hidden
                      className="flex h-[82%] w-[82%] items-center justify-center rounded-full border border-black/25 shadow-inner"
                      style={{ backgroundColor: color.hex }}
                    >
                      <span className="h-[28%] w-[28%] rounded-full bg-background/70" />
                    </span>
                  ) : (
                    <span aria-hidden className="h-[18%] w-[18%] rounded-full bg-foreground/25" />
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3">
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
            {exportStatus && (
              <span className="text-sm text-foreground/75" role="status">
                {exportStatus}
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
