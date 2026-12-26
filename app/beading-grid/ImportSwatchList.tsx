"use client";

import { useState } from "react";
import {
  formatHexLabel,
  parseHexColor,
  type HexColor,
  type PaletteSwatch,
} from "./beading";
import type { ImportedSwatch, SwatchOverride } from "./pngImport";

interface ImportSwatchListProps {
  readonly swatches: readonly ImportedSwatch[];
  readonly palette: readonly PaletteSwatch[];
  readonly onSetOverride: (sourceHex: HexColor, override: SwatchOverride) => void;
  readonly onClearOverride: (sourceHex: HexColor) => void;
  readonly onResetAll: () => void;
}

interface MergeOption {
  readonly sourceHex: HexColor;
  readonly effectiveHex: HexColor;
  readonly paletteName: string | null;
}

function collectMergeOptions(
  swatches: readonly ImportedSwatch[],
  currentSourceHex: HexColor,
): readonly MergeOption[] {
  const options: MergeOption[] = [];
  for (const candidate of swatches) {
    if (
      candidate.sourceHex === currentSourceHex ||
      candidate.effectiveHex === null
    ) {
      continue;
    }
    options.push({
      sourceHex: candidate.sourceHex,
      effectiveHex: candidate.effectiveHex,
      paletteName: candidate.paletteName,
    });
  }
  return options;
}

function hasDistinctPaletteName(
  paletteName: string | null,
  hex: HexColor,
): paletteName is string {
  return (
    paletteName !== null &&
    paletteName.trim().toUpperCase() !== formatHexLabel(hex)
  );
}

function formatMergeOptionLabel(option: MergeOption): string {
  const hexLabel = formatHexLabel(option.effectiveHex);
  return hasDistinctPaletteName(option.paletteName, option.effectiveHex)
    ? `${option.paletteName} (${hexLabel})`
    : hexLabel;
}

export default function ImportSwatchList({
  swatches,
  palette,
  onSetOverride,
  onClearOverride,
  onResetAll,
}: ImportSwatchListProps) {
  const [editingSourceHex, setEditingSourceHex] = useState<HexColor | null>(
    null,
  );
  const [hexDraft, setHexDraft] = useState<string>("");
  const [hexError, setHexError] = useState<string | null>(null);

  const hasAnyOverride = swatches.some((swatch) => swatch.override !== null);
  const activeSwatchCount = swatches.filter(
    (swatch) => swatch.effectiveHex !== null && swatch.count > 0,
  ).length;

  function applyRemap(sourceHex: HexColor, toHex: HexColor) {
    setHexDraft(formatHexLabel(toHex));
    setHexError(null);
    if (toHex === sourceHex) {
      onClearOverride(sourceHex);
      return;
    }
    onSetOverride(sourceHex, { kind: "remap", toHex });
  }

  function handleToggleRemapEditor(swatch: ImportedSwatch) {
    if (editingSourceHex === swatch.sourceHex) {
      setEditingSourceHex(null);
      setHexError(null);
      return;
    }
    setEditingSourceHex(swatch.sourceHex);
    setHexDraft(formatHexLabel(swatch.effectiveHex ?? swatch.sourceHex));
    setHexError(null);
  }

  function handleApplyHexDraft(sourceHex: HexColor) {
    const parsed = parseHexColor(hexDraft);
    if (parsed === null) {
      setHexError("Enter a valid hex color (e.g. #e03131).");
      return;
    }
    applyRemap(sourceHex, parsed);
  }

  function handleResetAll() {
    setEditingSourceHex(null);
    setHexError(null);
    onResetAll();
  }

  return (
    <section className="space-y-2 rounded-lg border border-foreground/15 bg-background p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-xs font-medium text-foreground">
            Extracted colors
          </h3>
          <span className="rounded bg-surface px-1.5 py-0.5 font-mono text-[11px] text-foreground/75">
            {activeSwatchCount} active
          </span>
        </div>
        {hasAnyOverride && (
          <button
            type="button"
            onClick={handleResetAll}
            className="rounded-md border border-foreground/20 px-2 py-0.5 text-[11px] font-medium text-foreground/80 hover:bg-foreground/10"
          >
            Reset edits
          </button>
        )}
      </div>

      <div className="max-h-60 space-y-1.5 overflow-y-auto pr-0.5">
        {swatches.map((swatch) => {
          const isEditing = editingSourceHex === swatch.sourceHex;
          const isExcluded = swatch.override?.kind === "exclude";
          const isMerged = swatch.override?.kind === "merge";
          const isRemapped = swatch.override?.kind === "remap";
          const mergeOptions = collectMergeOptions(swatches, swatch.sourceHex);
          const currentMergeValue =
            swatch.override?.kind === "merge"
              ? swatch.override.targetSourceHex
              : "";
          const parsedDraft = parseHexColor(hexDraft);
          const colorInputValue =
            parsedDraft ?? swatch.effectiveHex ?? swatch.sourceHex;

          return (
            <div
              key={swatch.sourceHex}
              className="space-y-2 rounded-lg border border-foreground/15 bg-surface px-2.5 py-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  {swatch.effectiveHex !== null ? (
                    <span
                      aria-hidden="true"
                      className="h-5 w-5 shrink-0 rounded border border-foreground/25"
                      style={{ backgroundColor: swatch.effectiveHex }}
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded border border-dashed border-foreground/45 text-[10px] text-foreground/55"
                    >
                      ✕
                    </span>
                  )}

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      {swatch.effectiveHex !== null ? (
                        hasDistinctPaletteName(
                          swatch.paletteName,
                          swatch.effectiveHex,
                        ) ? (
                          <>
                            <span className="truncate font-medium text-foreground">
                              {swatch.paletteName}
                            </span>
                            <span className="font-mono text-[11px] text-foreground/65">
                              {formatHexLabel(swatch.effectiveHex)}
                            </span>
                          </>
                        ) : (
                          <span className="font-mono font-medium text-foreground">
                            {formatHexLabel(swatch.effectiveHex)}
                          </span>
                        )
                      ) : (
                        <span className="font-mono text-foreground/55 line-through">
                          {formatHexLabel(swatch.sourceHex)}
                        </span>
                      )}

                      {isExcluded && (
                        <span className="rounded bg-foreground/15 px-1.5 py-0.5 text-[10px] font-medium text-foreground/80">
                          Empty
                        </span>
                      )}
                      {isMerged && swatch.override?.kind === "merge" && (
                        <span className="rounded bg-foreground/15 px-1.5 py-0.5 font-mono text-[10px] text-foreground/80">
                          Merged → {formatHexLabel(swatch.override.targetSourceHex)}
                        </span>
                      )}
                      {isRemapped && (
                        <span className="rounded bg-foreground/15 px-1.5 py-0.5 text-[10px] font-medium text-foreground/80">
                          Remapped
                        </span>
                      )}
                    </div>

                    <div className="font-mono text-[11px] text-foreground/65">
                      {swatch.count} {swatch.count === 1 ? "bead" : "beads"}
                      {swatch.count !== swatch.baseCount && (
                        <span className="ml-1 text-foreground/50">
                          (was {swatch.baseCount})
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    aria-pressed={isEditing}
                    onClick={() => handleToggleRemapEditor(swatch)}
                    className={`rounded border px-2 py-0.5 text-[11px] font-medium transition ${
                      isEditing
                        ? "border-highlight bg-foreground/15 text-foreground ring-1 ring-highlight/60"
                        : "border-foreground/20 text-foreground/80 hover:bg-foreground/10"
                    }`}
                  >
                    Remap
                  </button>

                  {mergeOptions.length > 0 && (
                    <select
                      aria-label={`Merge ${formatHexLabel(swatch.sourceHex)} into another swatch`}
                      value={currentMergeValue}
                      onChange={(event) => {
                        const nextValue = event.target.value;
                        if (nextValue === "") {
                          onClearOverride(swatch.sourceHex);
                          return;
                        }
                        const matched = mergeOptions.find(
                          (option) => option.sourceHex === nextValue,
                        );
                        if (matched !== undefined) {
                          if (isEditing) {
                            setEditingSourceHex(null);
                            setHexError(null);
                          }
                          onSetOverride(swatch.sourceHex, {
                            kind: "merge",
                            targetSourceHex: matched.sourceHex,
                          });
                        }
                      }}
                      className="max-w-32 rounded border border-foreground/20 bg-background px-1.5 py-0.5 text-[11px] text-foreground"
                    >
                      <option value="">Merge…</option>
                      {mergeOptions.map((option) => (
                        <option key={option.sourceHex} value={option.sourceHex}>
                          {formatMergeOptionLabel(option)}
                        </option>
                      ))}
                    </select>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      if (isExcluded) {
                        onClearOverride(swatch.sourceHex);
                        return;
                      }
                      if (isEditing) {
                        setEditingSourceHex(null);
                        setHexError(null);
                      }
                      onSetOverride(swatch.sourceHex, { kind: "exclude" });
                    }}
                    className="rounded border border-foreground/20 px-2 py-0.5 text-[11px] font-medium text-foreground/80 hover:bg-foreground/10"
                  >
                    {isExcluded ? "Restore" : "Empty"}
                  </button>

                  {swatch.override !== null && (
                    <button
                      type="button"
                      onClick={() => {
                        onClearOverride(swatch.sourceHex);
                        if (isEditing) {
                          setHexDraft(formatHexLabel(swatch.sourceHex));
                          setHexError(null);
                        }
                      }}
                      className="rounded border border-foreground/20 px-2 py-0.5 text-[11px] font-medium text-foreground/75 hover:bg-foreground/10"
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>

              {isEditing && (
                <div className="space-y-2 border-t border-foreground/10 pt-2">
                  {palette.length > 0 && (
                    <div className="space-y-1">
                      <span className="block text-[11px] text-foreground/65">
                        Active palette
                      </span>
                      <div className="flex flex-wrap gap-1">
                        {palette.map((paletteSwatch) => {
                          const selected =
                            swatch.effectiveHex === paletteSwatch.hex;
                          return (
                            <button
                              key={paletteSwatch.id}
                              type="button"
                              title={`${paletteSwatch.name} (${formatHexLabel(paletteSwatch.hex)})`}
                              aria-label={`Remap to ${paletteSwatch.name} ${formatHexLabel(paletteSwatch.hex)}`}
                              onClick={() =>
                                applyRemap(swatch.sourceHex, paletteSwatch.hex)
                              }
                              className={`h-5 w-5 rounded border transition ${
                                selected
                                  ? "border-highlight ring-2 ring-highlight/60"
                                  : "border-foreground/25 hover:scale-110"
                              }`}
                              style={{ backgroundColor: paletteSwatch.hex }}
                            />
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="color"
                      value={colorInputValue}
                      aria-label={`Custom color picker for ${formatHexLabel(swatch.sourceHex)}`}
                      onChange={(event) => {
                        const parsed = parseHexColor(event.target.value);
                        if (parsed !== null) {
                          applyRemap(swatch.sourceHex, parsed);
                        }
                      }}
                      className="h-7 w-9 cursor-pointer rounded border border-foreground/20 bg-background p-0.5"
                    />
                    <input
                      type="text"
                      value={hexDraft}
                      aria-label={`Hex color for ${formatHexLabel(swatch.sourceHex)}`}
                      placeholder="#E03131"
                      onChange={(event) => {
                        setHexDraft(event.target.value);
                        setHexError(null);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          handleApplyHexDraft(swatch.sourceHex);
                        }
                      }}
                      className="w-24 rounded border border-foreground/20 bg-background px-2 py-1 font-mono text-xs text-foreground"
                    />
                    <button
                      type="button"
                      onClick={() => handleApplyHexDraft(swatch.sourceHex)}
                      className="rounded border border-foreground/20 bg-foreground/10 px-2.5 py-1 text-xs font-medium text-foreground hover:bg-foreground/20"
                    >
                      Apply
                    </button>
                  </div>

                  {hexError !== null && (
                    <p role="alert" className="text-[11px] text-red-400">
                      {hexError}
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
