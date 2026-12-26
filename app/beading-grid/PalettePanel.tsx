"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAccount } from "@/utils/supabase/useAccount";
import {
  MAX_PALETTE_COLORS,
  PRESET_PALETTES,
  formatHexLabel,
  parseHexColor,
  type HexColor,
  type PaletteSwatch,
} from "./beading";
import {
  MAX_PALETTE_NAME_LENGTH,
  MAX_SWATCH_NAME_LENGTH,
  createSwatchId,
  makeDuplicatePaletteName,
  type SavedPalette,
} from "./paletteData";
import {
  createSavedPalette,
  deleteSavedPalette,
  listSavedPalettes,
  updateSavedPalette,
} from "./palettes";

interface PalettePanelProps {
  readonly palette: readonly PaletteSwatch[];
  readonly selectedColor: HexColor;
  readonly totalActiveBeads: number;
  readonly offPaletteBeadCount: number;
  readonly onSelectSwatch: (hex: HexColor) => void;
  readonly onReplacePalette: (
    nextPalette: readonly PaletteSwatch[],
    nextSelectedColor: HexColor,
    statusMessage: string,
  ) => void;
  readonly onUpdateSwatch: (options: {
    readonly nextPalette: readonly PaletteSwatch[];
    readonly oldHex: HexColor;
    readonly newHex: HexColor;
    readonly statusMessage: string;
  }) => void;
  readonly onRemapBoard: () => void;
}

type PickerMode = "add" | "edit";

type Feedback =
  | { readonly kind: "idle" }
  | { readonly kind: "info"; readonly message: string }
  | { readonly kind: "error"; readonly message: string };

interface SavedPalettesState {
  readonly loadedForUserId: string | null;
  readonly items: readonly SavedPalette[];
  readonly error: string | null;
}

interface RenamingState {
  readonly id: string;
  readonly name: string;
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  return fallback;
}

function normalizeSwatchLabel(rawName: string, hex: HexColor): string {
  const trimmed = rawName.trim().slice(0, MAX_SWATCH_NAME_LENGTH).trim();
  return trimmed.length > 0 ? trimmed : formatHexLabel(hex);
}

export default function PalettePanel({
  palette,
  selectedColor,
  totalActiveBeads,
  offPaletteBeadCount,
  onSelectSwatch,
  onReplacePalette,
  onUpdateSwatch,
  onRemapBoard,
}: PalettePanelProps) {
  const account = useAccount();
  const signedInUserId =
    account.kind === "owner" || account.kind === "gifter" ? account.userId : null;

  const selectedSwatch =
    palette.find((swatch) => swatch.hex === selectedColor) ?? palette[0];

  const [pickerMode, setPickerMode] = useState<PickerMode>("add");
  const [hexInput, setHexInput] = useState<string>("#38bdf8");
  const [nameInput, setNameInput] = useState<string>("");
  const [pickerFeedback, setPickerFeedback] = useState<Feedback>({ kind: "idle" });

  const [savedState, setSavedState] = useState<SavedPalettesState>({
    loadedForUserId: null,
    items: [],
    error: null,
  });
  const [activeSavedId, setActiveSavedId] = useState<string | null>(null);
  const [saveNameInput, setSaveNameInput] = useState<string>("");
  const [savedFeedback, setSavedFeedback] = useState<Feedback>({ kind: "idle" });
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<RenamingState | null>(null);

  useEffect(() => {
    if (signedInUserId === null) {
      return;
    }
    let cancelled = false;
    listSavedPalettes()
      .then((items) => {
        if (cancelled) return;
        setSavedState({
          loadedForUserId: signedInUserId,
          items,
          error: null,
        });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setSavedState({
          loadedForUserId: signedInUserId,
          items: [],
          error: getErrorMessage(error, "Could not load saved palettes."),
        });
      });
    return () => {
      cancelled = true;
    };
  }, [signedInUserId]);

  const savedPalettes =
    signedInUserId !== null && savedState.loadedForUserId === signedInUserId
      ? savedState.items
      : [];
  const savedFetchError =
    signedInUserId !== null && savedState.loadedForUserId === signedInUserId
      ? savedState.error
      : null;
  const isLoadingSaved =
    signedInUserId !== null && savedState.loadedForUserId !== signedInUserId;

  const activeSavedPalette =
    savedPalettes.find((item) => item.id === activeSavedId) ?? null;

  const parsedPickerHex = parseHexColor(hexInput);
  const colorInputValue = parsedPickerHex ?? selectedSwatch?.hex ?? "#000000";

  function handleSwatchClick(swatch: PaletteSwatch) {
    onSelectSwatch(swatch.hex);
    if (pickerMode === "edit") {
      setHexInput(formatHexLabel(swatch.hex));
      setNameInput(swatch.name);
      setPickerFeedback({ kind: "idle" });
    }
  }

  function handleSwitchPickerMode(mode: PickerMode) {
    setPickerMode(mode);
    setPickerFeedback({ kind: "idle" });
    if (mode === "edit" && selectedSwatch !== undefined) {
      setHexInput(formatHexLabel(selectedSwatch.hex));
      setNameInput(selectedSwatch.name);
    } else if (mode === "add") {
      setNameInput("");
    }
  }

  function handlePickerSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = parseHexColor(hexInput);
    if (parsed === null) {
      setPickerFeedback({
        kind: "error",
        message: "Enter a valid hex color (e.g. #e03131).",
      });
      return;
    }

    if (pickerMode === "add") {
      const existing = palette.find((swatch) => swatch.hex === parsed);
      if (existing !== undefined) {
        onSelectSwatch(existing.hex);
        setPickerFeedback({
          kind: "info",
          message: `${existing.name} (${formatHexLabel(existing.hex)}) is already in the palette. Selected it.`,
        });
        return;
      }
      if (palette.length >= MAX_PALETTE_COLORS) {
        setPickerFeedback({
          kind: "error",
          message: `Palette can contain at most ${MAX_PALETTE_COLORS} colors.`,
        });
        return;
      }

      const id = createSwatchId(parsed, new Set(palette.map((swatch) => swatch.id)));
      const name = normalizeSwatchLabel(nameInput, parsed);
      const nextPalette: readonly PaletteSwatch[] = [
        ...palette,
        { id, name, hex: parsed },
      ];
      onReplacePalette(
        nextPalette,
        parsed,
        `Added ${name} (${formatHexLabel(parsed)}) to palette.`,
      );
      setHexInput(formatHexLabel(parsed));
      setNameInput("");
      setPickerFeedback({
        kind: "info",
        message: `Added ${name} (${formatHexLabel(parsed)}).`,
      });
      return;
    }

    if (selectedSwatch === undefined) {
      return;
    }

    const collision = palette.find(
      (swatch) => swatch.id !== selectedSwatch.id && swatch.hex === parsed,
    );
    if (collision !== undefined) {
      setPickerFeedback({
        kind: "error",
        message: `${collision.name} already uses ${formatHexLabel(parsed)}.`,
      });
      return;
    }

    const name = normalizeSwatchLabel(nameInput, parsed);
    const nextPalette = palette.map((swatch) =>
      swatch.id === selectedSwatch.id
        ? { ...swatch, name, hex: parsed }
        : swatch,
    );
    const hexChanged = parsed !== selectedSwatch.hex;
    onUpdateSwatch({
      nextPalette,
      oldHex: selectedSwatch.hex,
      newHex: parsed,
      statusMessage: hexChanged
        ? `Updated ${name} to ${formatHexLabel(parsed)} and recolored matching beads.`
        : `Renamed swatch to ${name}.`,
    });
    setHexInput(formatHexLabel(parsed));
    setNameInput(name);
    setPickerFeedback({
      kind: "info",
      message: hexChanged
        ? `Updated swatch and recolored matching beads to ${formatHexLabel(parsed)}.`
        : `Renamed swatch to ${name}.`,
    });
  }

  function handleRemoveSelectedSwatch() {
    if (selectedSwatch === undefined || palette.length <= 1) {
      return;
    }
    const index = palette.findIndex((swatch) => swatch.id === selectedSwatch.id);
    const nextPalette = palette.filter((swatch) => swatch.id !== selectedSwatch.id);
    const fallback = nextPalette[Math.max(0, index - 1)] ?? nextPalette[0];
    if (fallback === undefined) {
      return;
    }
    onReplacePalette(
      nextPalette,
      fallback.hex,
      `Removed ${selectedSwatch.name} from palette. Placed beads stay intact.`,
    );
    if (pickerMode === "edit") {
      setHexInput(formatHexLabel(fallback.hex));
      setNameInput(fallback.name);
    }
    setPickerFeedback({
      kind: "info",
      message: `Removed ${selectedSwatch.name}. Placed beads remain on the board.`,
    });
  }

  function applyLoadedPalette(
    colors: readonly PaletteSwatch[],
    label: string,
    savedId: string | null,
  ) {
    const first = colors[0];
    if (first === undefined) {
      return;
    }
    const nextSelected = colors.some((swatch) => swatch.hex === selectedColor)
      ? selectedColor
      : first.hex;
    onReplacePalette(
      colors,
      nextSelected,
      `Loaded ${label} palette (${colors.length} colors). Placed beads unchanged.`,
    );
    setActiveSavedId(savedId);
    setPickerFeedback({ kind: "idle" });
    if (pickerMode === "edit") {
      const targetSwatch =
        colors.find((swatch) => swatch.hex === nextSelected) ?? first;
      setHexInput(formatHexLabel(targetSwatch.hex));
      setNameInput(targetSwatch.name);
    }
  }

  async function handleSaveNewPalette(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (signedInUserId === null) {
      return;
    }
    setBusyAction("save-new");
    setSavedFeedback({ kind: "idle" });
    try {
      const created = await createSavedPalette({
        name: saveNameInput,
        colors: palette,
      });
      setSavedState((prev) => ({
        loadedForUserId: signedInUserId,
        items: [created, ...prev.items.filter((item) => item.id !== created.id)],
        error: null,
      }));
      setActiveSavedId(created.id);
      setSaveNameInput(created.name);
      setSavedFeedback({ kind: "info", message: `Saved "${created.name}".` });
    } catch (error: unknown) {
      setSavedFeedback({
        kind: "error",
        message: getErrorMessage(error, "Could not save palette."),
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleUpdateActiveSaved() {
    if (signedInUserId === null || activeSavedPalette === null) {
      return;
    }
    setBusyAction("update-active");
    setSavedFeedback({ kind: "idle" });
    const nextName =
      saveNameInput.trim().length > 0 ? saveNameInput : activeSavedPalette.name;
    try {
      const updated = await updateSavedPalette(activeSavedPalette.id, {
        name: nextName,
        colors: palette,
      });
      setSavedState((prev) => ({
        loadedForUserId: signedInUserId,
        items: [updated, ...prev.items.filter((item) => item.id !== updated.id)],
        error: null,
      }));
      setSaveNameInput(updated.name);
      setSavedFeedback({ kind: "info", message: `Updated "${updated.name}".` });
    } catch (error: unknown) {
      setSavedFeedback({
        kind: "error",
        message: getErrorMessage(error, "Could not update palette."),
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRenameSubmit(
    event: React.FormEvent<HTMLFormElement>,
    target: SavedPalette,
  ) {
    event.preventDefault();
    if (signedInUserId === null || renaming === null || renaming.id !== target.id) {
      return;
    }
    setBusyAction(`rename:${target.id}`);
    setSavedFeedback({ kind: "idle" });
    try {
      const updated = await updateSavedPalette(target.id, {
        name: renaming.name,
        colors: target.colors,
      });
      setSavedState((prev) => ({
        loadedForUserId: signedInUserId,
        items: [updated, ...prev.items.filter((item) => item.id !== updated.id)],
        error: null,
      }));
      if (activeSavedId === updated.id) {
        setSaveNameInput(updated.name);
      }
      setRenaming(null);
      setSavedFeedback({ kind: "info", message: `Renamed to "${updated.name}".` });
    } catch (error: unknown) {
      setSavedFeedback({
        kind: "error",
        message: getErrorMessage(error, "Could not rename palette."),
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDuplicateSaved(target: SavedPalette) {
    if (signedInUserId === null) {
      return;
    }
    setBusyAction(`duplicate:${target.id}`);
    setSavedFeedback({ kind: "idle" });
    const copyName = makeDuplicatePaletteName(
      target.name,
      savedPalettes.map((item) => item.name),
    );
    try {
      const created = await createSavedPalette({
        name: copyName,
        colors: target.colors,
      });
      setSavedState((prev) => ({
        loadedForUserId: signedInUserId,
        items: [created, ...prev.items.filter((item) => item.id !== created.id)],
        error: null,
      }));
      setSavedFeedback({ kind: "info", message: `Duplicated as "${created.name}".` });
    } catch (error: unknown) {
      setSavedFeedback({
        kind: "error",
        message: getErrorMessage(error, "Could not duplicate palette."),
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDeleteSaved(target: SavedPalette) {
    if (signedInUserId === null) {
      return;
    }
    setBusyAction(`delete:${target.id}`);
    setSavedFeedback({ kind: "idle" });
    try {
      await deleteSavedPalette(target.id);
      setSavedState((prev) => ({
        loadedForUserId: signedInUserId,
        items: prev.items.filter((item) => item.id !== target.id),
        error: null,
      }));
      if (activeSavedId === target.id) {
        setActiveSavedId(null);
      }
      if (renaming?.id === target.id) {
        setRenaming(null);
      }
      setSavedFeedback({ kind: "info", message: `Deleted "${target.name}".` });
    } catch (error: unknown) {
      setSavedFeedback({
        kind: "error",
        message: getErrorMessage(error, "Could not delete palette."),
      });
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <section className="space-y-4 rounded-xl border border-foreground/15 bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <h2 className="text-lg font-medium">Palette</h2>
          <span className="font-mono text-xs text-foreground/60">
            {palette.length} / {MAX_PALETTE_COLORS}
          </span>
        </div>

        {totalActiveBeads > 0 && (
          <button
            type="button"
            onClick={onRemapBoard}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              offPaletteBeadCount > 0
                ? "border-highlight bg-highlight/15 text-highlight hover:bg-highlight/25"
                : "border-foreground/20 text-foreground/80 hover:bg-foreground/10"
            }`}
          >
            Remap board to active palette
            {offPaletteBeadCount > 0 ? ` (${offPaletteBeadCount} off-palette)` : ""}
          </button>
        )}
      </div>

      <div
        className="flex flex-wrap items-center gap-2"
        role="radiogroup"
        aria-label="Active bead palette"
      >
        {palette.map((swatch) => {
          const selected = swatch.hex === selectedColor;
          const hexLabel = formatHexLabel(swatch.hex);
          return (
            <button
              key={swatch.id}
              type="button"
              role="radio"
              aria-checked={selected}
              title={`${swatch.name} (${hexLabel})`}
              onClick={() => handleSwatchClick(swatch)}
              className={`flex items-center gap-2 rounded-full border px-3 py-1 text-sm transition ${
                selected
                  ? "border-highlight bg-foreground/15 ring-2 ring-highlight/60"
                  : "border-foreground/20 hover:bg-foreground/10"
              }`}
            >
              <span
                aria-hidden
                className="h-4 w-4 rounded-full border border-foreground/30"
                style={{ backgroundColor: swatch.hex }}
              />
              <span>{swatch.name}</span>
            </button>
          );
        })}
      </div>

      <form
        onSubmit={handlePickerSubmit}
        className="space-y-3 rounded-lg border border-foreground/15 bg-background/70 p-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            className="inline-flex overflow-hidden rounded-lg border border-foreground/20 bg-background"
            role="group"
            aria-label="Color picker mode"
          >
            <button
              type="button"
              aria-pressed={pickerMode === "add"}
              onClick={() => handleSwitchPickerMode("add")}
              className={`px-2.5 py-1 text-xs font-medium transition ${
                pickerMode === "add"
                  ? "bg-foreground/20 text-foreground"
                  : "text-foreground/70 hover:bg-foreground/10"
              }`}
            >
              Add color
            </button>
            <button
              type="button"
              aria-pressed={pickerMode === "edit"}
              onClick={() => handleSwitchPickerMode("edit")}
              className={`px-2.5 py-1 text-xs font-medium transition ${
                pickerMode === "edit"
                  ? "bg-foreground/20 text-foreground"
                  : "text-foreground/70 hover:bg-foreground/10"
              }`}
            >
              Edit selected
            </button>
          </div>

          {pickerMode === "edit" && selectedSwatch !== undefined && (
            <span className="text-xs text-foreground/65">
              Editing {selectedSwatch.name} ({formatHexLabel(selectedSwatch.hex)})
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-xs text-foreground/75">
            Color
            <input
              type="color"
              aria-label="Pick hex color"
              value={colorInputValue}
              onChange={(event) => {
                setHexInput(event.target.value.toUpperCase());
                setPickerFeedback({ kind: "idle" });
              }}
              className="h-9 w-11 cursor-pointer rounded border border-foreground/20 bg-transparent p-0.5"
            />
          </label>

          <label className="flex flex-col gap-1 text-xs text-foreground/75">
            Hex
            <input
              type="text"
              value={hexInput}
              onChange={(event) => {
                setHexInput(event.target.value);
                setPickerFeedback({ kind: "idle" });
              }}
              placeholder="#E03131"
              maxLength={7}
              className="h-9 w-28 rounded-lg border border-foreground/20 bg-surface px-2.5 font-mono text-xs text-foreground focus:border-highlight focus:outline-none"
            />
          </label>

          <label className="flex min-w-36 flex-1 flex-col gap-1 text-xs text-foreground/75">
            Swatch name (optional)
            <input
              type="text"
              value={nameInput}
              onChange={(event) => setNameInput(event.target.value)}
              placeholder={
                parsedPickerHex !== null
                  ? formatHexLabel(parsedPickerHex)
                  : "Sky Blue"
              }
              maxLength={MAX_SWATCH_NAME_LENGTH}
              className="h-9 rounded-lg border border-foreground/20 bg-surface px-2.5 text-xs text-foreground focus:border-highlight focus:outline-none"
            />
          </label>

          <button
            type="submit"
            className="h-9 rounded-lg bg-accent px-3.5 text-xs font-medium text-white hover:opacity-90"
          >
            {pickerMode === "add" ? "Add color" : "Update swatch"}
          </button>

          {pickerMode === "edit" && (
            <button
              type="button"
              disabled={palette.length <= 1}
              onClick={handleRemoveSelectedSwatch}
              className="h-9 rounded-lg border border-foreground/20 px-3 text-xs font-medium text-foreground/85 hover:bg-foreground/10 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Remove swatch
            </button>
          )}
        </div>

        {pickerFeedback.kind !== "idle" && (
          <p
            role="status"
            className={`text-xs ${
              pickerFeedback.kind === "error" ? "text-red-400" : "text-foreground/75"
            }`}
          >
            {pickerFeedback.message}
          </p>
        )}
      </form>

      <div className="space-y-3 border-t border-foreground/10 pt-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-foreground/65">Presets:</span>
          {PRESET_PALETTES.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyLoadedPalette(preset.colors, preset.name, null)}
              className="flex items-center gap-1.5 rounded-lg border border-foreground/20 bg-background px-2.5 py-1 text-xs text-foreground/85 transition hover:bg-foreground/10"
            >
              <span className="flex -space-x-1" aria-hidden>
                {preset.colors.slice(0, 4).map((swatch) => (
                  <span
                    key={swatch.id}
                    className="h-2.5 w-2.5 rounded-full border border-background"
                    style={{ backgroundColor: swatch.hex }}
                  />
                ))}
              </span>
              {preset.name}
            </button>
          ))}
        </div>

        <div className="space-y-2.5">
          <h3 className="text-xs font-medium uppercase tracking-wide text-foreground/65">
            Account saved palettes
          </h3>

          {account.kind === "loading" && (
            <p className="text-xs text-foreground/60">Checking account…</p>
          )}

          {account.kind === "logged-out" && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-foreground/15 bg-background/70 px-3 py-2.5 text-xs text-foreground/80">
              <span>Log in to save and reuse custom palettes on your account.</span>
              <Link
                href="/login?next=/beading-grid"
                className="rounded-lg bg-accent px-3 py-1.5 font-medium text-white hover:opacity-90"
              >
                Log in
              </Link>
            </div>
          )}

          {(account.kind === "owner" || account.kind === "gifter") && (
            <div className="space-y-3">
              <form
                onSubmit={handleSaveNewPalette}
                className="flex flex-wrap items-center gap-2"
              >
                <input
                  type="text"
                  aria-label="Saved palette name"
                  value={saveNameInput}
                  onChange={(event) => setSaveNameInput(event.target.value)}
                  placeholder="My custom palette"
                  maxLength={MAX_PALETTE_NAME_LENGTH}
                  className="h-8 min-w-44 flex-1 rounded-lg border border-foreground/20 bg-background px-2.5 text-xs text-foreground focus:border-highlight focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busyAction !== null}
                  className="h-8 rounded-lg bg-accent px-3 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
                >
                  {busyAction === "save-new" ? "Saving…" : "Save as new"}
                </button>
                {activeSavedPalette !== null && (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={handleUpdateActiveSaved}
                    className="h-8 rounded-lg border border-highlight/60 bg-highlight/10 px-3 text-xs font-medium text-highlight hover:bg-highlight/20 disabled:opacity-50"
                  >
                    {busyAction === "update-active"
                      ? "Updating…"
                      : `Update '${activeSavedPalette.name}'`}
                  </button>
                )}
              </form>

              {savedFetchError !== null && (
                <p role="status" className="text-xs text-red-400">
                  {savedFetchError}
                </p>
              )}

              {savedFeedback.kind !== "idle" && (
                <p
                  role="status"
                  className={`text-xs ${
                    savedFeedback.kind === "error"
                      ? "text-red-400"
                      : "text-foreground/75"
                  }`}
                >
                  {savedFeedback.message}
                </p>
              )}

              {isLoadingSaved && (
                <p className="text-xs text-foreground/60">Loading saved palettes…</p>
              )}

              {!isLoadingSaved && savedFetchError === null && savedPalettes.length === 0 && (
                <p className="text-xs text-foreground/60">
                  No saved palettes yet. Name your current palette above and save it.
                </p>
              )}

              {savedPalettes.length > 0 && (
                <ul className="space-y-2" aria-label="Saved account palettes">
                  {savedPalettes.map((saved) => {
                    const isLoaded = saved.id === activeSavedId;
                    const isRenaming = renaming?.id === saved.id;
                    const overflowCount = Math.max(0, saved.colors.length - 8);
                    return (
                      <li
                        key={saved.id}
                        className={`rounded-lg border px-3 py-2 text-xs ${
                          isLoaded
                            ? "border-highlight/60 bg-foreground/[0.06]"
                            : "border-foreground/15 bg-background/70"
                        }`}
                      >
                        {isRenaming ? (
                          <form
                            onSubmit={(event) => handleRenameSubmit(event, saved)}
                            className="flex flex-wrap items-center gap-2"
                          >
                            <input
                              type="text"
                              aria-label="New palette name"
                              value={renaming.name}
                              onChange={(event) =>
                                setRenaming({ id: saved.id, name: event.target.value })
                              }
                              maxLength={MAX_PALETTE_NAME_LENGTH}
                              className="h-7 min-w-36 flex-1 rounded border border-foreground/25 bg-surface px-2 text-xs text-foreground focus:border-highlight focus:outline-none"
                            />
                            <button
                              type="submit"
                              disabled={busyAction !== null}
                              className="rounded bg-accent px-2.5 py-1 font-medium text-white hover:opacity-90 disabled:opacity-50"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setRenaming(null)}
                              className="rounded border border-foreground/20 px-2.5 py-1 hover:bg-foreground/10"
                            >
                              Cancel
                            </button>
                          </form>
                        ) : (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span className="flex items-center gap-1" aria-hidden>
                                {saved.colors.slice(0, 8).map((swatch) => (
                                  <span
                                    key={swatch.id}
                                    className="h-3 w-3 rounded-full border border-foreground/25"
                                    style={{ backgroundColor: swatch.hex }}
                                  />
                                ))}
                                {overflowCount > 0 && (
                                  <span className="font-mono text-[10px] text-foreground/60">
                                    +{overflowCount}
                                  </span>
                                )}
                              </span>
                              <span className="truncate font-medium text-foreground">
                                {saved.name}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() => {
                                  applyLoadedPalette(saved.colors, saved.name, saved.id);
                                  setSaveNameInput(saved.name);
                                }}
                                className="rounded border border-foreground/20 px-2 py-0.5 hover:bg-foreground/10 disabled:opacity-50"
                              >
                                Load
                              </button>
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() =>
                                  setRenaming({ id: saved.id, name: saved.name })
                                }
                                className="rounded border border-foreground/20 px-2 py-0.5 hover:bg-foreground/10 disabled:opacity-50"
                              >
                                Rename
                              </button>
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() => handleDuplicateSaved(saved)}
                                className="rounded border border-foreground/20 px-2 py-0.5 hover:bg-foreground/10 disabled:opacity-50"
                              >
                                Duplicate
                              </button>
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() => handleDeleteSaved(saved)}
                                className="rounded border border-red-400/35 px-2 py-0.5 text-red-400 hover:bg-red-500/10 disabled:opacity-50"
                              >
                                Delete
                              </button>
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
