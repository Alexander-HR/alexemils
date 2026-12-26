"use client";

import { useMemo, useState } from "react";
import {
  PANEL_CELLS,
  PANEL_INDICES,
  buildPanelColorEntries,
  formatHexLabel,
  type BeadSummary as BeadSummaryData,
  type BoardView,
  type PaletteSwatch,
  type PanelIndex,
} from "./beading";

type SummaryScope =
  | { readonly kind: "all" }
  | { readonly kind: "panel"; readonly panel: PanelIndex };

interface BeadSummaryProps {
  readonly summary: BeadSummaryData;
  readonly palette: readonly PaletteSwatch[];
  readonly view: BoardView;
  readonly jsonOutput: string;
  readonly onExportJson: () => void;
}

export default function BeadSummary({
  summary,
  palette,
  view,
  jsonOutput,
  onExportJson,
}: BeadSummaryProps) {
  const [scope, setScope] = useState<SummaryScope>({ kind: "all" });

  const scopedPanelSummary =
    scope.kind === "panel" ? summary.panels[scope.panel] : null;

  const entries = useMemo(() => {
    if (scopedPanelSummary === null) {
      return summary.colors;
    }
    return buildPanelColorEntries(scopedPanelSummary, palette);
  }, [palette, scopedPanelSummary, summary.colors]);

  const totalBeads =
    scopedPanelSummary === null
      ? summary.totalBeads
      : scopedPanelSummary.totalBeads;
  const capacity =
    scopedPanelSummary === null ? summary.activeCapacity : PANEL_CELLS;

  const showSyncFocusButton =
    view.kind === "panel" &&
    (scope.kind !== "panel" || scope.panel !== view.panel);

  return (
    <aside className="space-y-4 rounded-xl border border-foreground/15 bg-surface p-4 lg:sticky lg:top-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-xl font-medium">Bead summary</h2>
        <span className="font-mono text-sm text-foreground/75" data-testid="total-beads">
          {totalBeads} / {capacity}
        </span>
      </div>

      <div className="space-y-2">
        <div
          className="flex flex-wrap items-center gap-1"
          role="tablist"
          aria-label="Bead summary scope"
        >
          <button
            type="button"
            role="tab"
            aria-selected={scope.kind === "all"}
            onClick={() => setScope({ kind: "all" })}
            className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
              scope.kind === "all"
                ? "border-highlight bg-foreground/15 text-foreground"
                : "border-foreground/15 text-foreground/75 hover:bg-foreground/10"
            }`}
          >
            All active
          </button>
          {PANEL_INDICES.map((panel) => {
            const panelInfo = summary.panels[panel];
            const selected = scope.kind === "panel" && scope.panel === panel;
            const isBoardFocused = view.kind === "panel" && view.panel === panel;
            return (
              <button
                key={panel}
                type="button"
                role="tab"
                aria-selected={selected}
                title={
                  panelInfo.active
                    ? `Panel ${panel + 1}`
                    : `Panel ${panel + 1} (inactive)`
                }
                onClick={() => setScope({ kind: "panel", panel })}
                className={`flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium transition ${
                  selected
                    ? "border-highlight bg-foreground/15 text-foreground"
                    : panelInfo.active
                      ? "border-foreground/15 text-foreground/75 hover:bg-foreground/10"
                      : "border-dashed border-foreground/15 text-foreground/45 hover:bg-foreground/10"
                }`}
              >
                <span>P{panel + 1}</span>
                {isBoardFocused && (
                  <span
                    aria-hidden
                    className="h-1.5 w-1.5 rounded-full bg-highlight"
                  />
                )}
              </button>
            );
          })}
        </div>

        {showSyncFocusButton && view.kind === "panel" && (
          <button
            type="button"
            onClick={() => setScope({ kind: "panel", panel: view.panel })}
            className="text-xs text-highlight hover:underline"
          >
            Show focused Panel {view.panel + 1}
          </button>
        )}

        {scopedPanelSummary !== null && !scopedPanelSummary.active && (
          <p className="text-xs text-foreground/60">
            Panel {scopedPanelSummary.panel + 1} is inactive and excluded from the
            board total.
          </p>
        )}
      </div>

      <ul className="max-h-96 space-y-1.5 overflow-auto pr-0.5" aria-label="Bead counts per color">
        {entries.map((entry) => {
          const hexLabel = formatHexLabel(entry.hex);
          return (
            <li
              key={entry.hex}
              title={`${entry.name} (${hexLabel})`}
              className={`flex items-center justify-between gap-2 rounded-md border border-foreground/10 px-3 py-1.5 text-sm ${
                entry.count === 0 ? "opacity-55" : "bg-foreground/[0.04]"
              }`}
            >
              <span className="flex min-w-0 items-center gap-2">
                <span
                  aria-hidden
                  className="h-3.5 w-3.5 shrink-0 rounded-full border border-foreground/30"
                  style={{ backgroundColor: entry.hex }}
                />
                <span className="truncate">{entry.name}</span>
                {!entry.inPalette && (
                  <span className="shrink-0 rounded bg-highlight/20 px-1.5 py-0.5 text-[10px] font-medium text-highlight">
                    Off-palette
                  </span>
                )}
              </span>
              <span className="shrink-0 font-mono" data-testid={`count-${entry.hex}`}>
                {entry.count}
              </span>
            </li>
          );
        })}
      </ul>

      <div className="space-y-2 border-t border-foreground/10 pt-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-foreground/75">Export data</span>
          <button
            type="button"
            onClick={onExportJson}
            className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
          >
            Export JSON
          </button>
        </div>

        <details className="rounded-lg border border-foreground/15 bg-background">
          <summary className="cursor-pointer select-none px-3 py-2 text-xs font-medium text-foreground/80 hover:text-foreground">
            JSON preview
          </summary>
          <pre
            data-testid="json-preview"
            className="max-h-64 overflow-auto border-t border-foreground/10 p-3 font-mono text-xs"
          >
            {jsonOutput}
          </pre>
        </details>
      </div>
    </aside>
  );
}
