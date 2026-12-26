import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { MAX_PALETTE_COLORS, parseHexColor } from "./beading.ts";
import { safeNextPath } from "../login/redirect.ts";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      specifier === "./beading" &&
      context.parentURL?.endsWith("/paletteData.ts")
    ) {
      return nextResolve("./beading.ts", context);
    }
    return nextResolve(specifier, context);
  },
});

const {
  MAX_PALETTE_NAME_LENGTH,
  MAX_SWATCH_NAME_LENGTH,
  createSwatchId,
  makeDuplicatePaletteName,
  normalizePaletteInput,
  parsePaletteColors,
  parseSavedPaletteRow,
  serializePaletteColors,
} = await import("./paletteData.ts");

function makeHex(index) {
  return parseHexColor(`#${index.toString(16).padStart(6, "0")}`);
}

function makeSwatch(index, overrides = {}) {
  const hex = overrides.hex ?? makeHex(index + 1);
  return {
    id: overrides.id ?? `s-${index + 1}`,
    name: overrides.name ?? `Color ${index + 1}`,
    hex,
  };
}

test("parsePaletteColors normalizes valid swatches, trims names, defaults blanks, and deduplicates hexes", () => {
  const parsed = parsePaletteColors([
    { id: "  red-1  ", name: "  Crimson  ", hex: " #F00 " },
    { id: "red-dup", name: "Duplicate Red", hex: "#ff0000" },
    { id: "blue", name: "   ", hex: "1971C2" },
    {
      id: "long",
      name: `  ${"A".repeat(MAX_SWATCH_NAME_LENGTH + 15)}  `,
      hex: "#2f9e44",
    },
    { id: "blue", name: "Same ID Distinct Hex", hex: "#7048e8" },
  ]);

  assert.deepEqual(parsed, [
    { id: "red-1", name: "Crimson", hex: "#ff0000" },
    { id: "blue", name: "#1971C2", hex: "#1971c2" },
    {
      id: "long",
      name: "A".repeat(MAX_SWATCH_NAME_LENGTH),
      hex: "#2f9e44",
    },
    { id: "c-7048e8", name: "Same ID Distinct Hex", hex: "#7048e8" },
  ]);
});

test("parsePaletteColors rejects non-arrays, empty inputs, oversized inputs, and all-invalid arrays", () => {
  assert.equal(parsePaletteColors(null), null);
  assert.equal(parsePaletteColors(undefined), null);
  assert.equal(parsePaletteColors({}), null);
  assert.equal(parsePaletteColors("[]"), null);
  assert.equal(parsePaletteColors([]), null);

  assert.equal(
    parsePaletteColors([
      null,
      42,
      new Date(),
      { id: "", name: "Blank ID", hex: "#112233" },
      { id: "   ", name: "Whitespace ID", hex: "#112233" },
      { id: "no-name", name: 123, hex: "#112233" },
      { id: "bad-hex", name: "Bad", hex: "not-a-color" },
    ]),
    null,
  );

  const tooMany = Array.from({ length: MAX_PALETTE_COLORS + 1 }, (_, i) => ({
    id: `c-${i}`,
    name: `Color ${i}`,
    hex: `#${(i + 1).toString(16).padStart(6, "0")}`,
  }));
  assert.equal(parsePaletteColors(tooMany), null);

  const exactMax = tooMany.slice(0, MAX_PALETTE_COLORS);
  const parsedMax = parsePaletteColors(exactMax);
  assert.ok(parsedMax !== null);
  assert.equal(parsedMax.length, MAX_PALETTE_COLORS);
});

test("parseSavedPaletteRow parses valid Supabase rows and rejects malformed rows", () => {
  const validRow = {
    id: "  11111111-2222-3333-4444-555555555555  ",
    name: "  Sunset Beads  ",
    colors: [
      { id: "sun", name: "Sun", hex: "#FCC419" },
      { id: "coral", name: "", hex: "#e03131" },
    ],
    created_at: "2026-12-26T10:00:00Z",
    updated_at: "2026-12-26T12:00:00Z",
  };

  assert.deepEqual(parseSavedPaletteRow(validRow), {
    id: "11111111-2222-3333-4444-555555555555",
    name: "Sunset Beads",
    colors: [
      { id: "sun", name: "Sun", hex: "#fcc419" },
      { id: "coral", name: "#E03131", hex: "#e03131" },
    ],
    createdAt: "2026-12-26T10:00:00Z",
    updatedAt: "2026-12-26T12:00:00Z",
  });

  assert.equal(parseSavedPaletteRow(null), null);
  assert.equal(parseSavedPaletteRow([]), null);
  assert.equal(parseSavedPaletteRow({ ...validRow, id: "   " }), null);
  assert.equal(parseSavedPaletteRow({ ...validRow, name: "   " }), null);
  assert.equal(
    parseSavedPaletteRow({
      ...validRow,
      name: "X".repeat(MAX_PALETTE_NAME_LENGTH + 1),
    }),
    null,
  );
  assert.equal(parseSavedPaletteRow({ ...validRow, colors: [] }), null);
  assert.equal(parseSavedPaletteRow({ ...validRow, created_at: "" }), null);
  assert.equal(parseSavedPaletteRow({ ...validRow, updated_at: null }), null);
});

test("normalizePaletteInput validates name bounds, color bounds, and deduplicates swatches", () => {
  const red = parseHexColor("#e03131");
  const blue = parseHexColor("#1971c2");
  assert.ok(red && blue);

  const ok = normalizePaletteInput("  My Palette  ", [
    { id: "r1", name: "  Ruby  ", hex: red },
    { id: "r2", name: "Duplicate Ruby", hex: red },
    { id: " ", name: "   ", hex: blue },
  ]);
  assert.equal(ok.ok, true);
  assert.equal(ok.name, "My Palette");
  assert.deepEqual(ok.colors, [
    { id: "r1", name: "Ruby", hex: red },
    { id: "c-1971c2", name: "#1971C2", hex: blue },
  ]);

  assert.equal(normalizePaletteInput("   ", [makeSwatch(0)]).ok, false);
  assert.equal(
    normalizePaletteInput("N".repeat(MAX_PALETTE_NAME_LENGTH + 1), [
      makeSwatch(0),
    ]).ok,
    false,
  );
  assert.equal(normalizePaletteInput("Valid", []).ok, false);

  const tooManyUnique = Array.from(
    { length: MAX_PALETTE_COLORS + 1 },
    (_, i) => makeSwatch(i),
  );
  assert.equal(normalizePaletteInput("Too Many", tooManyUnique).ok, false);

  const sixtyFourWithDup = [
    ...tooManyUnique.slice(0, MAX_PALETTE_COLORS),
    makeSwatch(0, { id: "dup-zero" }),
  ];
  const dedupedOk = normalizePaletteInput("Exact Max", sixtyFourWithDup);
  assert.equal(dedupedOk.ok, true);
  assert.equal(dedupedOk.colors.length, MAX_PALETTE_COLORS);
});

test("serializePaletteColors produces plain JSON objects that round-trip through parsePaletteColors", () => {
  const red = parseHexColor("#e03131");
  const green = parseHexColor("#2f9e44");
  assert.ok(red && green);

  const serialized = serializePaletteColors([
    { id: "red", name: "Red", hex: red },
    { id: "green", name: "Green", hex: green },
  ]);
  assert.deepEqual(serialized, [
    { id: "red", name: "Red", hex: "#e03131" },
    { id: "green", name: "Green", hex: "#2f9e44" },
  ]);
  assert.deepEqual(parsePaletteColors(JSON.parse(JSON.stringify(serialized))), [
    { id: "red", name: "Red", hex: red },
    { id: "green", name: "Green", hex: green },
  ]);
});

test("createSwatchId creates clean hex-based ids and increments suffix on collision", () => {
  const red = parseHexColor("#e03131");
  assert.ok(red);

  const existing = new Set();
  assert.equal(createSwatchId(red, existing), "c-e03131");
  assert.equal(existing.size, 0);

  existing.add("c-e03131");
  assert.equal(createSwatchId(red, existing), "c-e03131-2");

  existing.add("c-e03131-2");
  existing.add("c-e03131-3");
  assert.equal(createSwatchId(red, existing), "c-e03131-4");
});

test("makeDuplicatePaletteName appends copy suffix, increments on collision, and clips to max length", () => {
  assert.equal(makeDuplicatePaletteName("Classic", []), "Classic (Copy)");
  assert.equal(
    makeDuplicatePaletteName("Classic", ["Classic (Copy)"]),
    "Classic (Copy 2)",
  );
  assert.equal(
    makeDuplicatePaletteName("Classic", [
      "classic (copy)",
      "Classic (Copy 2)",
    ]),
    "Classic (Copy 3)",
  );
  assert.equal(makeDuplicatePaletteName("   ", []), "Palette (Copy)");

  const longBase = "A".repeat(MAX_PALETTE_NAME_LENGTH);
  const firstLongCopy = makeDuplicatePaletteName(longBase, []);
  assert.equal(firstLongCopy.length, MAX_PALETTE_NAME_LENGTH);
  assert.ok(firstLongCopy.endsWith(" (Copy)"));

  const secondLongCopy = makeDuplicatePaletteName(longBase, [firstLongCopy]);
  assert.equal(secondLongCopy.length, MAX_PALETTE_NAME_LENGTH);
  assert.ok(secondLongCopy.endsWith(" (Copy 2)"));
});

test("safeNextPath allows safe relative paths and rejects unsafe or external redirects", () => {
  assert.equal(safeNextPath("/beading-grid"), "/beading-grid");
  assert.equal(
    safeNextPath("/beading-grid?panel=2&view=full"),
    "/beading-grid?panel=2&view=full",
  );
  assert.equal(safeNextPath("/beading-grid#palette"), "/beading-grid#palette");
  assert.equal(safeNextPath("/"), "/");

  assert.equal(safeNextPath(null), "/wish-list");
  assert.equal(safeNextPath(undefined), "/wish-list");
  assert.equal(safeNextPath(""), "/wish-list");
  assert.equal(safeNextPath("   "), "/wish-list");
  assert.equal(safeNextPath("beading-grid"), "/wish-list");
  assert.equal(safeNextPath("//evil.com"), "/wish-list");
  assert.equal(safeNextPath("///evil.com"), "/wish-list");
  assert.equal(safeNextPath("/\\evil.com"), "/wish-list");
  assert.equal(safeNextPath("/beading\\grid"), "/wish-list");
  assert.equal(safeNextPath("https://evil.com/beading-grid"), "/wish-list");
  assert.equal(safeNextPath("http://evil.com"), "/wish-list");
  assert.equal(safeNextPath("javascript:alert(1)"), "/wish-list");
  assert.equal(safeNextPath("/beading-grid\r\nSet-Cookie: a=1"), "/wish-list");
  assert.equal(safeNextPath("/beading-grid\0"), "/wish-list");
  assert.equal(safeNextPath("/beading-grid\t"), "/wish-list");

  assert.equal(safeNextPath("//evil.com", "/beading-grid"), "/beading-grid");
});
