import {
  MAX_PALETTE_COLORS,
  formatHexLabel,
  parseHexColor,
  type HexColor,
  type PaletteSwatch,
} from "./beading";

export const MAX_PALETTE_NAME_LENGTH = 80;
export const MAX_SWATCH_NAME_LENGTH = 40;

export type SavedPalette = {
  readonly id: string;
  readonly name: string;
  readonly colors: readonly PaletteSwatch[];
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type PaletteValidationResult =
  | {
      readonly ok: true;
      readonly name: string;
      readonly colors: readonly PaletteSwatch[];
    }
  | {
      readonly ok: false;
      readonly error: string;
    };

export type SerializedPaletteSwatch = {
  readonly id: string;
  readonly name: string;
  readonly hex: string;
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function normalizeSwatchName(rawName: string, hex: HexColor): string {
  const trimmed = rawName.trim();
  if (trimmed.length === 0) {
    return formatHexLabel(hex);
  }
  const clipped = trimmed.slice(0, MAX_SWATCH_NAME_LENGTH).trim();
  return clipped.length > 0 ? clipped : formatHexLabel(hex);
}

export function createSwatchId(
  hex: HexColor,
  existingIds: ReadonlySet<string>,
): string {
  const base = `c-${hex.slice(1)}`;
  if (!existingIds.has(base)) {
    return base;
  }
  let suffix = 2;
  while (existingIds.has(`${base}-${suffix}`)) {
    suffix += 1;
  }
  return `${base}-${suffix}`;
}

export function parsePaletteColors(
  raw: unknown,
): readonly PaletteSwatch[] | null {
  if (
    !Array.isArray(raw) ||
    raw.length === 0 ||
    raw.length > MAX_PALETTE_COLORS
  ) {
    return null;
  }

  const swatches: PaletteSwatch[] = [];
  const seenHexes = new Set<HexColor>();
  const seenIds = new Set<string>();

  for (const item of raw) {
    if (!isPlainObject(item)) {
      continue;
    }
    if (
      typeof item.id !== "string" ||
      typeof item.name !== "string" ||
      typeof item.hex !== "string"
    ) {
      continue;
    }
    const trimmedId = item.id.trim();
    if (trimmedId.length === 0) {
      continue;
    }
    const hex = parseHexColor(item.hex);
    if (hex === null || seenHexes.has(hex)) {
      continue;
    }

    const id = seenIds.has(trimmedId)
      ? createSwatchId(hex, seenIds)
      : trimmedId;
    seenHexes.add(hex);
    seenIds.add(id);
    swatches.push({
      id,
      name: normalizeSwatchName(item.name, hex),
      hex,
    });
  }

  if (swatches.length === 0 || swatches.length > MAX_PALETTE_COLORS) {
    return null;
  }
  return swatches;
}

export function parseSavedPaletteRow(raw: unknown): SavedPalette | null {
  if (!isPlainObject(raw)) {
    return null;
  }
  if (
    typeof raw.id !== "string" ||
    typeof raw.name !== "string" ||
    typeof raw.created_at !== "string" ||
    typeof raw.updated_at !== "string"
  ) {
    return null;
  }

  const id = raw.id.trim();
  const name = raw.name.trim();
  const createdAt = raw.created_at.trim();
  const updatedAt = raw.updated_at.trim();

  if (
    id.length === 0 ||
    name.length === 0 ||
    name.length > MAX_PALETTE_NAME_LENGTH ||
    createdAt.length === 0 ||
    updatedAt.length === 0
  ) {
    return null;
  }

  const colors = parsePaletteColors(raw.colors);
  if (colors === null) {
    return null;
  }

  return {
    id,
    name,
    colors,
    createdAt,
    updatedAt,
  };
}

export function normalizePaletteInput(
  name: string,
  colors: readonly PaletteSwatch[],
): PaletteValidationResult {
  const trimmedName = name.trim();
  if (trimmedName.length === 0) {
    return { ok: false, error: "Palette name is required." };
  }
  if (trimmedName.length > MAX_PALETTE_NAME_LENGTH) {
    return {
      ok: false,
      error: `Palette name must be ${MAX_PALETTE_NAME_LENGTH} characters or fewer.`,
    };
  }

  const normalizedColors: PaletteSwatch[] = [];
  const seenHexes = new Set<HexColor>();
  const seenIds = new Set<string>();

  for (const swatch of colors) {
    const hex = parseHexColor(swatch.hex);
    if (hex === null) {
      return { ok: false, error: "Palette contains an invalid hex color." };
    }
    if (seenHexes.has(hex)) {
      continue;
    }
    const trimmedId = swatch.id.trim();
    const id =
      trimmedId.length > 0 && !seenIds.has(trimmedId)
        ? trimmedId
        : createSwatchId(hex, seenIds);

    seenHexes.add(hex);
    seenIds.add(id);
    normalizedColors.push({
      id,
      name: normalizeSwatchName(swatch.name, hex),
      hex,
    });
  }

  if (normalizedColors.length === 0) {
    return { ok: false, error: "Palette must contain at least one color." };
  }
  if (normalizedColors.length > MAX_PALETTE_COLORS) {
    return {
      ok: false,
      error: `Palette can contain at most ${MAX_PALETTE_COLORS} colors.`,
    };
  }

  return {
    ok: true,
    name: trimmedName,
    colors: normalizedColors,
  };
}

export function serializePaletteColors(
  colors: readonly PaletteSwatch[],
): readonly SerializedPaletteSwatch[] {
  return colors.map((swatch) => ({
    id: swatch.id,
    name: swatch.name,
    hex: swatch.hex,
  }));
}

export function makeDuplicatePaletteName(
  baseName: string,
  existingNames: readonly string[],
): string {
  const cleanedBase = baseName.trim() || "Palette";
  const taken = new Set(
    existingNames.map((entry) => entry.trim().toLowerCase()),
  );

  const buildCandidate = (suffix: string): string => {
    const maxBaseLength = Math.max(1, MAX_PALETTE_NAME_LENGTH - suffix.length);
    const clippedBase = cleanedBase.slice(0, maxBaseLength).trimEnd();
    return `${clippedBase}${suffix}`;
  };

  const first = buildCandidate(" (Copy)");
  if (!taken.has(first.toLowerCase())) {
    return first;
  }

  let count = 2;
  while (true) {
    const candidate = buildCandidate(` (Copy ${count})`);
    if (!taken.has(candidate.toLowerCase())) {
      return candidate;
    }
    count += 1;
  }
}
