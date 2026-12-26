"use client";

import {
  PANEL_INDICES,
  formatHexLabel,
  type ActivePanels,
  type BeadingTool,
  type BoardView,
  type HexColor,
  type PanelArrangement,
  type PanelIndex,
} from "./beading";

export type ToolKind = BeadingTool["kind"];

interface BoardControlsProps {
  readonly arrangement: PanelArrangement;
  readonly activePanels: ActivePanels;
  readonly view: BoardView;
  readonly showSeams: boolean;
  readonly toolKind: ToolKind;
  readonly selectedColor: HexColor;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly onArrangementChange: (arrangement: PanelArrangement) => void;
  readonly onTogglePanelActive: (panel: PanelIndex) => void;
  readonly onTogglePanelFocus: (panel: PanelIndex) => void;
  readonly onExitFocus: () => void;
  readonly onToggleSeams: () => void;
  readonly onSelectTool: (kind: ToolKind) => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onOpenPngImport: () => void;
  readonly onExportJson: () => void;
  readonly onClearFocusedPanel: (panel: PanelIndex) => void;
  readonly onClearActiveBoard: () => void;
  readonly onClearAllPanels: () => void;
}

const ARRANGEMENTS: readonly {
  readonly value: PanelArrangement;
  readonly label: string;
}[] = [
  { value: "2x2", label: "2×2" },
  { value: "4x1", label: "4×1" },
  { value: "1x4", label: "1×4" },
];

const TOOLS: readonly {
  readonly kind: ToolKind;
  readonly label: string;
}[] = [
  { kind: "brush", label: "Brush" },
  { kind: "fill", label: "Fill Bucket" },
  { kind: "eraser", label: "Eraser" },
];

export default function BoardControls({
  arrangement,
  activePanels,
  view,
  showSeams,
  toolKind,
  selectedColor,
  canUndo,
  canRedo,
  onArrangementChange,
  onTogglePanelActive,
  onTogglePanelFocus,
  onExitFocus,
  onToggleSeams,
  onSelectTool,
  onUndo,
  onRedo,
  onOpenPngImport,
  onExportJson,
  onClearFocusedPanel,
  onClearActiveBoard,
  onClearAllPanels,
}: BoardControlsProps) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex overflow-hidden rounded-lg border border-foreground/20 bg-background"
            role="group"
            aria-label="Board arrangement"
          >
            {ARRANGEMENTS.map((option) => {
              const selected = arrangement === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onArrangementChange(option.value)}
                  className={`px-2.5 py-1.5 text-xs font-medium transition ${
                    selected
                      ? "bg-foreground/20 text-foreground"
                      : "text-foreground/70 hover:bg-foreground/10 hover:text-foreground"
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            aria-pressed={showSeams}
            onClick={onToggleSeams}
            className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              showSeams
                ? "border-highlight/60 bg-foreground/15 text-foreground"
                : "border-foreground/20 text-foreground/70 hover:bg-foreground/10 hover:text-foreground"
            }`}
          >
            Seam lines: {showSeams ? "On" : "Off"}
          </button>

          {view.kind === "panel" && (
            <button
              type="button"
              onClick={onExitFocus}
              className="rounded-lg border border-highlight bg-highlight/15 px-3 py-1.5 text-xs font-semibold text-highlight transition hover:bg-highlight/25"
            >
              Full board
            </button>
          )}
        </div>

        <div
          className="inline-flex flex-wrap items-center gap-1.5"
          role="radiogroup"
          aria-label="Drawing tool"
        >
          {TOOLS.map((option) => {
            const selected = toolKind === option.kind;
            return (
              <button
                key={option.kind}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => onSelectTool(option.kind)}
                className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                  selected
                    ? "border-highlight bg-foreground/15 text-foreground ring-2 ring-highlight/50"
                    : "border-foreground/20 text-foreground/80 hover:bg-foreground/10"
                }`}
              >
                {option.kind !== "eraser" && (
                  <span
                    aria-hidden
                    title={formatHexLabel(selectedColor)}
                    className="h-3 w-3 rounded-full border border-foreground/30"
                    style={{ backgroundColor: selectedColor }}
                  />
                )}
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Panel controls">
        <span className="text-xs font-medium text-foreground/65">Panels:</span>
        {PANEL_INDICES.map((panel) => {
          const isActive = activePanels[panel];
          const isFocused = view.kind === "panel" && view.panel === panel;
          const label = `P${panel + 1}`;
          return (
            <div
              key={panel}
              className={`inline-flex items-center overflow-hidden rounded-lg border text-xs ${
                isFocused
                  ? "border-highlight ring-1 ring-highlight/60"
                  : isActive
                    ? "border-foreground/20 bg-background"
                    : "border-foreground/10 bg-background/50 opacity-65"
              }`}
            >
              <button
                type="button"
                aria-pressed={isActive}
                aria-label={`Toggle Panel ${panel + 1} active`}
                onClick={() => onTogglePanelActive(panel)}
                className={`flex items-center gap-1.5 px-2.5 py-1 font-medium transition ${
                  isActive
                    ? "text-foreground hover:bg-foreground/10"
                    : "text-foreground/55 line-through hover:bg-foreground/10"
                }`}
              >
                <span
                  aria-hidden
                  className={`h-2 w-2 rounded-full ${
                    isActive ? "bg-emerald-400" : "bg-foreground/25"
                  }`}
                />
                {label}
              </button>
              <button
                type="button"
                aria-pressed={isFocused}
                aria-label={`Zoom Panel ${panel + 1}`}
                onClick={() => onTogglePanelFocus(panel)}
                className={`border-l border-foreground/15 px-2 py-1 transition ${
                  isFocused
                    ? "bg-highlight/20 font-semibold text-highlight"
                    : "text-foreground/70 hover:bg-foreground/10 hover:text-foreground"
                }`}
              >
                {isFocused ? "Focused" : "Zoom"}
              </button>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-testid="undo-button"
          disabled={!canUndo}
          onClick={onUndo}
          className="rounded-lg border border-foreground/20 px-3 py-1.5 text-xs font-medium hover:bg-foreground/10 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Undo
        </button>
        <button
          type="button"
          data-testid="redo-button"
          disabled={!canRedo}
          onClick={onRedo}
          className="rounded-lg border border-foreground/20 px-3 py-1.5 text-xs font-medium hover:bg-foreground/10 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Redo
        </button>
        <button
          type="button"
          onClick={onOpenPngImport}
          className="rounded-lg border border-foreground/20 px-3 py-1.5 text-xs font-medium hover:bg-foreground/10"
        >
          Import PNG
        </button>
        <button
          type="button"
          onClick={onExportJson}
          className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
        >
          Export JSON
        </button>
        {view.kind === "panel" ? (
          <>
            <button
              type="button"
              onClick={() => onClearFocusedPanel(view.panel)}
              className="rounded-lg border border-foreground/20 px-3 py-1.5 text-xs font-medium hover:bg-foreground/10"
            >
              Clear Panel {view.panel + 1}
            </button>
            <button
              type="button"
              onClick={onClearAllPanels}
              className="rounded-lg border border-foreground/20 px-3 py-1.5 text-xs font-medium text-foreground/80 hover:bg-foreground/10"
            >
              Clear all
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={onClearActiveBoard}
            className="rounded-lg border border-foreground/20 px-3 py-1.5 text-xs font-medium hover:bg-foreground/10"
          >
            Clear board
          </button>
        )}
      </div>
    </div>
  );
}
