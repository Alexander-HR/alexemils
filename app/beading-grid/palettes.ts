import { createClient } from "@/utils/supabase/client";
import type { PaletteSwatch } from "./beading";
import {
  normalizePaletteInput,
  parseSavedPaletteRow,
  serializePaletteColors,
  type SavedPalette,
} from "./paletteData";

const PALETTES_TABLE = "bead_palettes";
const PALETTE_COLUMNS = "id, name, colors, created_at, updated_at";

interface PostgrestErrorLike {
  readonly code?: string;
  readonly message: string;
}

function toPaletteError(error: PostgrestErrorLike, action: string): Error {
  if (error.code === "PGRST205" || error.code === "42P01") {
    return new Error(
      "Saved palettes table is missing in Supabase. Run supabase/migrations/0006_bead_palettes.sql.",
    );
  }
  const message = error.message.trim();
  return new Error(message.length > 0 ? message : `Failed to ${action}.`);
}

export interface PaletteInput {
  readonly name: string;
  readonly colors: readonly PaletteSwatch[];
}

export async function listSavedPalettes(): Promise<readonly SavedPalette[]> {
  const { data, error } = await createClient()
    .from(PALETTES_TABLE)
    .select(PALETTE_COLUMNS)
    .order("updated_at", { ascending: false });

  if (error) {
    throw toPaletteError(error, "load saved palettes");
  }

  const palettes: SavedPalette[] = [];
  for (const row of data ?? []) {
    const parsed = parseSavedPaletteRow(row);
    if (parsed !== null) {
      palettes.push(parsed);
    }
  }
  return palettes;
}

export async function createSavedPalette(
  input: PaletteInput,
): Promise<SavedPalette> {
  const validated = normalizePaletteInput(input.name, input.colors);
  if (!validated.ok) {
    throw new Error(validated.error);
  }

  const { data, error } = await createClient()
    .from(PALETTES_TABLE)
    .insert({
      name: validated.name,
      colors: serializePaletteColors(validated.colors),
    })
    .select(PALETTE_COLUMNS)
    .single();

  if (error) {
    throw toPaletteError(error, "save palette");
  }

  const parsed = parseSavedPaletteRow(data);
  if (parsed === null) {
    throw new Error("Supabase returned an invalid saved palette.");
  }
  return parsed;
}

export async function updateSavedPalette(
  id: string,
  input: PaletteInput,
): Promise<SavedPalette> {
  const trimmedId = id.trim();
  if (trimmedId.length === 0) {
    throw new Error("Palette id is required.");
  }

  const validated = normalizePaletteInput(input.name, input.colors);
  if (!validated.ok) {
    throw new Error(validated.error);
  }

  const { data, error } = await createClient()
    .from(PALETTES_TABLE)
    .update({
      name: validated.name,
      colors: serializePaletteColors(validated.colors),
    })
    .eq("id", trimmedId)
    .select(PALETTE_COLUMNS)
    .single();

  if (error) {
    throw toPaletteError(error, "update palette");
  }

  const parsed = parseSavedPaletteRow(data);
  if (parsed === null) {
    throw new Error("Supabase returned an invalid updated palette.");
  }
  return parsed;
}

export async function deleteSavedPalette(id: string): Promise<void> {
  const trimmedId = id.trim();
  if (trimmedId.length === 0) {
    throw new Error("Palette id is required.");
  }

  const { error } = await createClient()
    .from(PALETTES_TABLE)
    .delete()
    .eq("id", trimmedId);

  if (error) {
    throw toPaletteError(error, "delete palette");
  }
}
