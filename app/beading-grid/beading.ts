export const PANEL_SIZE = 30;
export const PANEL_COUNT = 4;
export const PANEL_CELLS = PANEL_SIZE * PANEL_SIZE;
export const MAX_HISTORY = 100;
export const MAX_PALETTE_COLORS = 64;

export type HexColor = string & { readonly __brand: "HexColor" };

const HEX_6_RE = /^#[0-9a-f]{6}$/;
const HEX_INPUT_RE = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

export function isHexColor(value: unknown): value is HexColor {
  return typeof value === "string" && HEX_6_RE.test(value);
}

export function parseHexColor(raw: string): HexColor | null {
  const match = HEX_INPUT_RE.exec(raw.trim());
  if (match === null) {
    return null;
  }
  const digits = match[1].toLowerCase();
  const expanded =
    digits.length === 3
      ? `${digits[0]}${digits[0]}${digits[1]}${digits[1]}${digits[2]}${digits[2]}`
      : digits;
  const normalized = `#${expanded}`;
  return isHexColor(normalized) ? normalized : null;
}

export function formatHexLabel(hex: HexColor): string {
  return hex.toUpperCase();
}

function presetHex(raw: string): HexColor {
  const parsed = parseHexColor(raw);
  if (parsed === null) {
    throw new Error(`Invalid preset hex color: ${raw}`);
  }
  return parsed;
}

export const PANEL_INDICES = [0, 1, 2, 3] as const;
export type PanelIndex = (typeof PANEL_INDICES)[number];
export type PanelArrangement = "2x2" | "4x1" | "1x4";
export type ActivePanels = readonly [boolean, boolean, boolean, boolean];
export const DEFAULT_ACTIVE_PANELS: ActivePanels = [true, true, true, true] as const;

export type BeadCell = HexColor | null;
export type PanelCells = readonly BeadCell[];
export type PanelTuple = readonly [PanelCells, PanelCells, PanelCells, PanelCells];

export type BoardView =
  | { readonly kind: "full" }
  | { readonly kind: "panel"; readonly panel: PanelIndex };

export type BeadingTool =
  | { readonly kind: "brush"; readonly color: HexColor }
  | { readonly kind: "fill"; readonly color: HexColor }
  | { readonly kind: "eraser" };

export interface PaletteSwatch {
  readonly id: string;
  readonly name: string;
  readonly hex: HexColor;
}

export interface PresetPalette {
  readonly id: string;
  readonly name: string;
  readonly colors: readonly PaletteSwatch[];
}

export const PRESET_PALETTES: readonly [PresetPalette, ...PresetPalette[]] = [
  {
    id: "classic",
    name: "Classic",
    colors: [
      { id: "black", name: "Black", hex: presetHex("#1b1f23") },
      { id: "white", name: "White", hex: presetHex("#f8f9fa") },
      { id: "red", name: "Red", hex: presetHex("#e03131") },
      { id: "orange", name: "Orange", hex: presetHex("#f76707") },
      { id: "yellow", name: "Yellow", hex: presetHex("#fcc419") },
      { id: "green", name: "Green", hex: presetHex("#2f9e44") },
      { id: "blue", name: "Blue", hex: presetHex("#1971c2") },
      { id: "purple", name: "Purple", hex: presetHex("#7048e8") },
    ],
  },
  {
    id: "pastel",
    name: "Pastel",
    colors: [
      { id: "blush", name: "Blush", hex: presetHex("#f7cad0") },
      { id: "peach", name: "Peach", hex: presetHex("#ffd6a5") },
      { id: "butter", name: "Butter", hex: presetHex("#fdffb6") },
      { id: "mint", name: "Mint", hex: presetHex("#caffbf") },
      { id: "sky", name: "Sky", hex: presetHex("#a0c4ff") },
      { id: "lavender", name: "Lavender", hex: presetHex("#bdb2ff") },
      { id: "lilac", name: "Lilac", hex: presetHex("#ffc6ff") },
      { id: "cream", name: "Cream", hex: presetHex("#fefae0") },
    ],
  },
  {
    id: "earth",
    name: "Earth",
    colors: [
      { id: "espresso", name: "Espresso", hex: presetHex("#3d2b1f") },
      { id: "terracotta", name: "Terracotta", hex: presetHex("#c85a32") },
      { id: "ochre", name: "Ochre", hex: presetHex("#d49a3a") },
      { id: "sand", name: "Sand", hex: presetHex("#e6ccb2") },
      { id: "moss", name: "Moss", hex: presetHex("#606c38") },
      { id: "olive", name: "Olive", hex: presetHex("#8a9a5b") },
      { id: "clay", name: "Clay", hex: presetHex("#b07d62") },
      { id: "slate", name: "Slate", hex: presetHex("#5c6b73") },
    ],
  },
  {
    id: "grayscale",
    name: "Grayscale",
    colors: [
      { id: "obsidian", name: "Obsidian", hex: presetHex("#121417") },
      { id: "charcoal", name: "Charcoal", hex: presetHex("#343a40") },
      { id: "graphite", name: "Graphite", hex: presetHex("#6c757d") },
      { id: "silver", name: "Silver", hex: presetHex("#adb5bd") },
      { id: "mist", name: "Mist", hex: presetHex("#dee2e6") },
      { id: "snow", name: "Snow", hex: presetHex("#f8f9fa") },
    ],
  },
];

export const DEFAULT_PRESET_PALETTE: PresetPalette = PRESET_PALETTES[0];

export interface PanelSlot {
  readonly panel: PanelIndex;
  readonly colOffset: number;
  readonly rowOffset: number;
}

export interface BoardLayout {
  readonly viewCols: number;
  readonly viewRows: number;
  readonly slots: readonly PanelSlot[];
}

interface GridCoord {
  readonly col: number;
  readonly row: number;
}

const ARRANGEMENT_GRID: Readonly<
  Record<PanelArrangement, readonly [GridCoord, GridCoord, GridCoord, GridCoord]>
> = {
  "2x2": [
    { col: 0, row: 0 },
    { col: 1, row: 0 },
    { col: 0, row: 1 },
    { col: 1, row: 1 },
  ],
  "4x1": [
    { col: 0, row: 0 },
    { col: 1, row: 0 },
    { col: 2, row: 0 },
    { col: 3, row: 0 },
  ],
  "1x4": [
    { col: 0, row: 0 },
    { col: 0, row: 1 },
    { col: 0, row: 2 },
    { col: 0, row: 3 },
  ],
};

export function computeBoardLayout(
  arrangement: PanelArrangement,
  activePanels: ActivePanels,
  view: BoardView,
): BoardLayout {
  switch (view.kind) {
    case "panel":
      return {
        viewCols: PANEL_SIZE,
        viewRows: PANEL_SIZE,
        slots: [{ panel: view.panel, colOffset: 0, rowOffset: 0 }],
      };
    case "full": {
      const positions = ARRANGEMENT_GRID[arrangement];
      const active: { readonly panel: PanelIndex; readonly pos: GridCoord }[] = [];
      let minCol = Number.POSITIVE_INFINITY;
      let maxCol = Number.NEGATIVE_INFINITY;
      let minRow = Number.POSITIVE_INFINITY;
      let maxRow = Number.NEGATIVE_INFINITY;

      for (const panel of PANEL_INDICES) {
        if (!activePanels[panel]) {
          continue;
        }
        const pos = positions[panel];
        active.push({ panel, pos });
        if (pos.col < minCol) minCol = pos.col;
        if (pos.col > maxCol) maxCol = pos.col;
        if (pos.row < minRow) minRow = pos.row;
        if (pos.row > maxRow) maxRow = pos.row;
      }

      if (active.length === 0) {
        return { viewCols: 0, viewRows: 0, slots: [] };
      }

      const slots: PanelSlot[] = active.map(({ panel, pos }) => ({
        panel,
        colOffset: (pos.col - minCol) * PANEL_SIZE,
        rowOffset: (pos.row - minRow) * PANEL_SIZE,
      }));

      return {
        viewCols: (maxCol - minCol + 1) * PANEL_SIZE,
        viewRows: (maxRow - minRow + 1) * PANEL_SIZE,
        slots,
      };
    }
    default: {
      const _exhaustive: never = view;
      return _exhaustive;
    }
  }
}

export function viewCoordToPanelCell(
  layout: BoardLayout,
  col: number,
  row: number,
): { readonly panel: PanelIndex; readonly cellIndex: number } | null {
  if (
    !Number.isInteger(col) ||
    !Number.isInteger(row) ||
    col < 0 ||
    row < 0 ||
    col >= layout.viewCols ||
    row >= layout.viewRows
  ) {
    return null;
  }

  for (const slot of layout.slots) {
    const localCol = col - slot.colOffset;
    const localRow = row - slot.rowOffset;
    if (
      localCol >= 0 &&
      localCol < PANEL_SIZE &&
      localRow >= 0 &&
      localRow < PANEL_SIZE
    ) {
      return {
        panel: slot.panel,
        cellIndex: localRow * PANEL_SIZE + localCol,
      };
    }
  }

  return null;
}

export function getCellAtViewCoord(
  panels: PanelTuple,
  layout: BoardLayout,
  col: number,
  row: number,
): BeadCell | undefined {
  const mapped = viewCoordToPanelCell(layout, col, row);
  if (mapped === null) {
    return undefined;
  }
  return panels[mapped.panel][mapped.cellIndex];
}

export function createEmptyPanel(): PanelCells {
  return Array.from({ length: PANEL_CELLS }, (): BeadCell => null);
}

export function createPanels(): PanelTuple {
  return [
    createEmptyPanel(),
    createEmptyPanel(),
    createEmptyPanel(),
    createEmptyPanel(),
  ];
}

function panelCellsEqual(a: PanelCells, b: PanelCells): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function panelsEqual(a: PanelTuple, b: PanelTuple): boolean {
  if (a === b) return true;
  for (const panel of PANEL_INDICES) {
    if (!panelCellsEqual(a[panel], b[panel])) {
      return false;
    }
  }
  return true;
}

function replacePanel(
  panels: PanelTuple,
  panel: PanelIndex,
  nextPanel: PanelCells,
): PanelTuple {
  if (panels[panel] === nextPanel) {
    return panels;
  }
  return [
    panel === 0 ? nextPanel : panels[0],
    panel === 1 ? nextPanel : panels[1],
    panel === 2 ? nextPanel : panels[2],
    panel === 3 ? nextPanel : panels[3],
  ];
}

export interface BoardHistory {
  readonly past: readonly PanelTuple[];
  readonly present: PanelTuple;
  readonly future: readonly PanelTuple[];
  readonly strokeStart: PanelTuple | null;
}

function pushPast(
  past: readonly PanelTuple[],
  entry: PanelTuple,
): readonly PanelTuple[] {
  const next = [...past, entry];
  return next.length > MAX_HISTORY ? next.slice(next.length - MAX_HISTORY) : next;
}

export function createBoardHistory(
  initial: PanelTuple = createPanels(),
): BoardHistory {
  return {
    past: [],
    present: initial,
    future: [],
    strokeStart: null,
  };
}

export function paintPanelCell(
  panels: PanelTuple,
  panel: PanelIndex,
  cellIndex: number,
  color: BeadCell,
): PanelTuple {
  if (!Number.isInteger(cellIndex) || cellIndex < 0 || cellIndex >= PANEL_CELLS) {
    return panels;
  }
  const current = panels[panel];
  if (current[cellIndex] === color) {
    return panels;
  }
  const nextPanel = current.slice();
  nextPanel[cellIndex] = color;
  return replacePanel(panels, panel, nextPanel);
}

export interface ViewCoord {
  readonly col: number;
  readonly row: number;
}

export function paintViewCoords(
  panels: PanelTuple,
  layout: BoardLayout,
  coords: readonly ViewCoord[],
  color: BeadCell,
): PanelTuple {
  const drafts: [
    BeadCell[] | null,
    BeadCell[] | null,
    BeadCell[] | null,
    BeadCell[] | null,
  ] = [null, null, null, null];
  let changed = false;

  for (const { col, row } of coords) {
    const mapped = viewCoordToPanelCell(layout, col, row);
    if (mapped === null) {
      continue;
    }
    const existing = drafts[mapped.panel] ?? panels[mapped.panel];
    if (existing[mapped.cellIndex] === color) {
      continue;
    }
    const draft = drafts[mapped.panel] ?? panels[mapped.panel].slice();
    draft[mapped.cellIndex] = color;
    drafts[mapped.panel] = draft;
    changed = true;
  }

  if (!changed) {
    return panels;
  }

  return [
    drafts[0] ?? panels[0],
    drafts[1] ?? panels[1],
    drafts[2] ?? panels[2],
    drafts[3] ?? panels[3],
  ];
}

export function beginStroke(history: BoardHistory): BoardHistory {
  if (history.strokeStart !== null) {
    return history;
  }
  return {
    ...history,
    strokeStart: history.present,
  };
}

export function paintInStroke(
  history: BoardHistory,
  layout: BoardLayout,
  coords: readonly ViewCoord[],
  color: BeadCell,
): BoardHistory {
  const next = paintViewCoords(history.present, layout, coords, color);
  if (next === history.present) {
    return history;
  }
  return {
    ...history,
    present: next,
  };
}

export function endStroke(history: BoardHistory): BoardHistory {
  if (history.strokeStart === null) {
    return history;
  }
  if (panelsEqual(history.strokeStart, history.present)) {
    return {
      ...history,
      strokeStart: null,
    };
  }
  return {
    past: pushPast(history.past, history.strokeStart),
    present: history.present,
    future: [],
    strokeStart: null,
  };
}

export function commitPanels(
  history: BoardHistory,
  next: PanelTuple,
): BoardHistory {
  if (panelsEqual(history.present, next)) {
    return history.strokeStart === null
      ? history
      : { ...history, strokeStart: null };
  }
  return {
    past: pushPast(history.past, history.present),
    present: next,
    future: [],
    strokeStart: null,
  };
}

export function undoHistory(history: BoardHistory): BoardHistory {
  if (history.past.length === 0) {
    return history;
  }
  const previous = history.past[history.past.length - 1];
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
    strokeStart: null,
  };
}

export function redoHistory(history: BoardHistory): BoardHistory {
  if (history.future.length === 0) {
    return history;
  }
  const next = history.future[0];
  return {
    past: pushPast(history.past, history.present),
    present: next,
    future: history.future.slice(1),
    strokeStart: null,
  };
}

function isPanelEmpty(panel: PanelCells): boolean {
  for (let i = 0; i < panel.length; i += 1) {
    if (panel[i] !== null) {
      return false;
    }
  }
  return true;
}

export function clearPanel(panels: PanelTuple, panel: PanelIndex): PanelTuple {
  if (isPanelEmpty(panels[panel])) {
    return panels;
  }
  return replacePanel(panels, panel, createEmptyPanel());
}

export function clearActivePanels(
  panels: PanelTuple,
  activePanels: ActivePanels,
): PanelTuple {
  let changed = false;
  const p0 = activePanels[0] && !isPanelEmpty(panels[0])
    ? ((changed = true), createEmptyPanel())
    : panels[0];
  const p1 = activePanels[1] && !isPanelEmpty(panels[1])
    ? ((changed = true), createEmptyPanel())
    : panels[1];
  const p2 = activePanels[2] && !isPanelEmpty(panels[2])
    ? ((changed = true), createEmptyPanel())
    : panels[2];
  const p3 = activePanels[3] && !isPanelEmpty(panels[3])
    ? ((changed = true), createEmptyPanel())
    : panels[3];

  return changed ? [p0, p1, p2, p3] : panels;
}

export function clearAllPanels(): PanelTuple {
  return createPanels();
}

const NEIGHBOR_DELTAS: readonly (readonly [number, number])[] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

export function floodFill(
  panels: PanelTuple,
  layout: BoardLayout,
  startCol: number,
  startRow: number,
  color: BeadCell,
): PanelTuple {
  const start = viewCoordToPanelCell(layout, startCol, startRow);
  if (start === null) {
    return panels;
  }

  const targetColor = panels[start.panel][start.cellIndex];
  if (targetColor === color) {
    return panels;
  }

  const totalViewCells = layout.viewCols * layout.viewRows;
  const visited = new Uint8Array(totalViewCells);
  const queue = new Int32Array(totalViewCells);
  let head = 0;
  let tail = 0;

  const startViewIndex = startRow * layout.viewCols + startCol;
  visited[startViewIndex] = 1;
  queue[tail] = startViewIndex;
  tail += 1;

  const drafts: [
    BeadCell[] | null,
    BeadCell[] | null,
    BeadCell[] | null,
    BeadCell[] | null,
  ] = [null, null, null, null];

  while (head < tail) {
    const viewIndex = queue[head];
    head += 1;
    const col = viewIndex % layout.viewCols;
    const row = (viewIndex - col) / layout.viewCols;

    const mapped = viewCoordToPanelCell(layout, col, row);
    if (mapped === null) {
      continue;
    }

    const draft = drafts[mapped.panel] ?? panels[mapped.panel].slice();
    draft[mapped.cellIndex] = color;
    drafts[mapped.panel] = draft;

    for (const [dc, dr] of NEIGHBOR_DELTAS) {
      const nextCol = col + dc;
      const nextRow = row + dr;
      if (
        nextCol < 0 ||
        nextRow < 0 ||
        nextCol >= layout.viewCols ||
        nextRow >= layout.viewRows
      ) {
        continue;
      }
      const nextViewIndex = nextRow * layout.viewCols + nextCol;
      if (visited[nextViewIndex] !== 0) {
        continue;
      }
      visited[nextViewIndex] = 1;
      const neighbor = viewCoordToPanelCell(layout, nextCol, nextRow);
      if (
        neighbor !== null &&
        panels[neighbor.panel][neighbor.cellIndex] === targetColor
      ) {
        queue[tail] = nextViewIndex;
        tail += 1;
      }
    }
  }

  return [
    drafts[0] ?? panels[0],
    drafts[1] ?? panels[1],
    drafts[2] ?? panels[2],
    drafts[3] ?? panels[3],
  ];
}

export function recolorHex(
  panels: PanelTuple,
  fromHex: HexColor,
  toHex: HexColor,
): PanelTuple {
  if (fromHex === toHex) {
    return panels;
  }

  let changed = false;
  const next: [PanelCells, PanelCells, PanelCells, PanelCells] = [
    panels[0],
    panels[1],
    panels[2],
    panels[3],
  ];

  for (const panel of PANEL_INDICES) {
    const source = panels[panel];
    let draft: BeadCell[] | null = null;
    for (let i = 0; i < source.length; i += 1) {
      if (source[i] === fromHex) {
        if (draft === null) {
          draft = source.slice();
        }
        draft[i] = toHex;
      }
    }
    if (draft !== null) {
      next[panel] = draft;
      changed = true;
    }
  }

  return changed ? next : panels;
}

interface ParsedSwatchRgb {
  readonly hex: HexColor;
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

function hexToRgb(hex: HexColor): { readonly r: number; readonly g: number; readonly b: number } {
  return {
    r: Number.parseInt(hex.slice(1, 3), 16),
    g: Number.parseInt(hex.slice(3, 5), 16),
    b: Number.parseInt(hex.slice(5, 7), 16),
  };
}

function parsePaletteRgb(palette: readonly PaletteSwatch[]): readonly ParsedSwatchRgb[] {
  return palette.map((swatch) => ({
    hex: swatch.hex,
    ...hexToRgb(swatch.hex),
  }));
}

function nearestParsedRgb(
  r: number,
  g: number,
  b: number,
  parsedPalette: readonly ParsedSwatchRgb[],
): HexColor | null {
  if (parsedPalette.length === 0) {
    return null;
  }
  let bestHex = parsedPalette[0].hex;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const entry of parsedPalette) {
    const dr = r - entry.r;
    const dg = g - entry.g;
    const db = b - entry.b;
    const distance = dr * dr + dg * dg + db * db;
    if (distance < bestDistance) {
      bestDistance = distance;
      bestHex = entry.hex;
    }
  }

  return bestHex;
}

export function nearestPaletteColor(
  r: number,
  g: number,
  b: number,
  palette: readonly PaletteSwatch[],
): HexColor | null {
  return nearestParsedRgb(r, g, b, parsePaletteRgb(palette));
}

export function remapPanelsToPalette(
  panels: PanelTuple,
  palette: readonly PaletteSwatch[],
  activePanels?: ActivePanels,
): PanelTuple {
  if (palette.length === 0) {
    return panels;
  }

  const parsedPalette = parsePaletteRgb(palette);
  const paletteHexes = new Set<HexColor>(palette.map((swatch) => swatch.hex));
  const remapCache = new Map<HexColor, HexColor>();

  let changed = false;
  const next: [PanelCells, PanelCells, PanelCells, PanelCells] = [
    panels[0],
    panels[1],
    panels[2],
    panels[3],
  ];

  for (const panel of PANEL_INDICES) {
    if (activePanels !== undefined && !activePanels[panel]) {
      continue;
    }
    const source = panels[panel];
    let draft: BeadCell[] | null = null;
    for (let i = 0; i < source.length; i += 1) {
      const cell = source[i];
      if (cell === null || paletteHexes.has(cell)) {
        continue;
      }
      let mapped = remapCache.get(cell);
      if (mapped === undefined) {
        const rgb = hexToRgb(cell);
        const nearest = nearestParsedRgb(rgb.r, rgb.g, rgb.b, parsedPalette);
        if (nearest === null) {
          continue;
        }
        mapped = nearest;
        remapCache.set(cell, mapped);
      }
      if (mapped !== cell) {
        if (draft === null) {
          draft = source.slice();
        }
        draft[i] = mapped;
      }
    }
    if (draft !== null) {
      next[panel] = draft;
      changed = true;
    }
  }

  return changed ? next : panels;
}

export type PngImportTarget =
  | { readonly kind: "board" }
  | { readonly kind: "panel"; readonly panel: PanelIndex };

export type PngImportScaling = "fit" | "fill";

export interface QuantizeRgbaOptions {
  readonly rgba: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
  readonly panels: PanelTuple;
  readonly arrangement: PanelArrangement;
  readonly activePanels: ActivePanels;
  readonly target: PngImportTarget;
  readonly scaling: PngImportScaling;
  readonly palette: readonly PaletteSwatch[];
}

export function quantizeRgbaToPanels(options: QuantizeRgbaOptions): PanelTuple {
  const {
    rgba,
    width,
    height,
    panels,
    arrangement,
    activePanels,
    target,
    scaling,
    palette,
  } = options;

  if (
    palette.length === 0 ||
    width <= 0 ||
    height <= 0 ||
    rgba.length < width * height * 4
  ) {
    return panels;
  }

  const view: BoardView =
    target.kind === "board"
      ? { kind: "full" }
      : { kind: "panel", panel: target.panel };
  const layout = computeBoardLayout(arrangement, activePanels, view);
  if (layout.viewCols === 0 || layout.viewRows === 0 || layout.slots.length === 0) {
    return panels;
  }

  let destX = 0;
  let destY = 0;
  let destW = layout.viewCols;
  let destH = layout.viewRows;

  switch (scaling) {
    case "fill":
      break;
    case "fit": {
      const scale = Math.min(layout.viewCols / width, layout.viewRows / height);
      destW = Math.max(1, Math.min(layout.viewCols, Math.round(width * scale)));
      destH = Math.max(1, Math.min(layout.viewRows, Math.round(height * scale)));
      destX = Math.floor((layout.viewCols - destW) / 2);
      destY = Math.floor((layout.viewRows - destH) / 2);
      break;
    }
    default: {
      const _exhaustive: never = scaling;
      return _exhaustive;
    }
  }

  const parsedPalette = parsePaletteRgb(palette);
  const next: [PanelCells, PanelCells, PanelCells, PanelCells] = [
    panels[0],
    panels[1],
    panels[2],
    panels[3],
  ];

  for (const slot of layout.slots) {
    const quantized = Array.from({ length: PANEL_CELLS }, (): BeadCell => null);

    for (let localRow = 0; localRow < PANEL_SIZE; localRow += 1) {
      const viewRow = slot.rowOffset + localRow;
      if (viewRow < destY || viewRow >= destY + destH) {
        continue;
      }
      const relRow = viewRow - destY;
      const y0 = Math.min(height - 1, Math.floor((relRow * height) / destH));
      const y1 = Math.min(
        height,
        Math.max(y0 + 1, Math.floor(((relRow + 1) * height) / destH)),
      );

      for (let localCol = 0; localCol < PANEL_SIZE; localCol += 1) {
        const viewCol = slot.colOffset + localCol;
        if (viewCol < destX || viewCol >= destX + destW) {
          continue;
        }
        const relCol = viewCol - destX;
        const x0 = Math.min(width - 1, Math.floor((relCol * width) / destW));
        const x1 = Math.min(
          width,
          Math.max(x0 + 1, Math.floor(((relCol + 1) * width) / destW)),
        );

        let weightedR = 0;
        let weightedG = 0;
        let weightedB = 0;
        let alphaSum = 0;
        let pixelCount = 0;

        for (let y = y0; y < y1; y += 1) {
          for (let x = x0; x < x1; x += 1) {
            const offset = (y * width + x) * 4;
            const a = rgba[offset + 3];
            alphaSum += a;
            weightedR += rgba[offset] * a;
            weightedG += rgba[offset + 1] * a;
            weightedB += rgba[offset + 2] * a;
            pixelCount += 1;
          }
        }

        const avgAlpha = alphaSum / pixelCount;
        quantized[localRow * PANEL_SIZE + localCol] =
          avgAlpha < 128
            ? null
            : nearestParsedRgb(
                weightedR / alphaSum,
                weightedG / alphaSum,
                weightedB / alphaSum,
                parsedPalette,
              );
      }
    }

    next[slot.panel] = quantized;
  }

  return panelsEqual(panels, next) ? panels : next;
}

export interface ColorCountEntry {
  readonly hex: HexColor;
  readonly name: string;
  readonly count: number;
  readonly inPalette: boolean;
}

export interface PanelBeadSummary {
  readonly panel: PanelIndex;
  readonly active: boolean;
  readonly totalBeads: number;
  readonly countsByHex: Readonly<Record<string, number>>;
}

export interface BeadSummary {
  readonly totalBeads: number;
  readonly activeCapacity: number;
  readonly colors: readonly ColorCountEntry[];
  readonly countsByHex: Readonly<Record<string, number>>;
  readonly panels: readonly [
    PanelBeadSummary,
    PanelBeadSummary,
    PanelBeadSummary,
    PanelBeadSummary,
  ];
}

function buildColorEntries(
  countsByHex: Readonly<Record<string, number>>,
  palette: readonly PaletteSwatch[],
): readonly ColorCountEntry[] {
  const paletteHexes = new Set<HexColor>();
  const entries: ColorCountEntry[] = [];

  for (const swatch of palette) {
    if (paletteHexes.has(swatch.hex)) {
      continue;
    }
    paletteHexes.add(swatch.hex);
    entries.push({
      hex: swatch.hex,
      name: swatch.name,
      count: countsByHex[swatch.hex] ?? 0,
      inPalette: true,
    });
  }

  const offPalette: ColorCountEntry[] = [];
  for (const [rawHex, count] of Object.entries(countsByHex)) {
    if (count <= 0 || !isHexColor(rawHex) || paletteHexes.has(rawHex)) {
      continue;
    }
    offPalette.push({
      hex: rawHex,
      name: formatHexLabel(rawHex),
      count,
      inPalette: false,
    });
  }

  offPalette.sort((a, b) => {
    if (b.count !== a.count) {
      return b.count - a.count;
    }
    return a.hex < b.hex ? -1 : a.hex > b.hex ? 1 : 0;
  });

  return [...entries, ...offPalette];
}

export function buildPanelColorEntries(
  panelSummary: PanelBeadSummary,
  palette: readonly PaletteSwatch[],
): readonly ColorCountEntry[] {
  return buildColorEntries(panelSummary.countsByHex, palette);
}

function summarizePanel(
  cells: PanelCells,
  panel: PanelIndex,
  active: boolean,
): PanelBeadSummary {
  const counts: Record<string, number> = {};
  let totalBeads = 0;

  for (let i = 0; i < cells.length; i += 1) {
    const cell = cells[i];
    if (cell !== null) {
      counts[cell] = (counts[cell] ?? 0) + 1;
      totalBeads += 1;
    }
  }

  return {
    panel,
    active,
    totalBeads,
    countsByHex: counts,
  };
}

export function buildBeadSummary(
  panels: PanelTuple,
  activePanels: ActivePanels,
  palette: readonly PaletteSwatch[],
): BeadSummary {
  const panelSummaries: readonly [
    PanelBeadSummary,
    PanelBeadSummary,
    PanelBeadSummary,
    PanelBeadSummary,
  ] = [
    summarizePanel(panels[0], 0, activePanels[0]),
    summarizePanel(panels[1], 1, activePanels[1]),
    summarizePanel(panels[2], 2, activePanels[2]),
    summarizePanel(panels[3], 3, activePanels[3]),
  ];

  const countsByHex: Record<string, number> = {};
  let totalBeads = 0;
  let activeCapacity = 0;

  for (const summary of panelSummaries) {
    if (!summary.active) {
      continue;
    }
    activeCapacity += PANEL_CELLS;
    totalBeads += summary.totalBeads;
    for (const [hex, count] of Object.entries(summary.countsByHex)) {
      countsByHex[hex] = (countsByHex[hex] ?? 0) + count;
    }
  }

  return {
    totalBeads,
    activeCapacity,
    colors: buildColorEntries(countsByHex, palette),
    countsByHex,
    panels: panelSummaries,
  };
}

export function formatBeadExportJson(
  panels: PanelTuple,
  activePanels: ActivePanels,
  arrangement: PanelArrangement,
  palette: readonly PaletteSwatch[],
): string {
  const summary = buildBeadSummary(panels, activePanels, palette);
  const payload = {
    panelSize: PANEL_SIZE,
    arrangement,
    activePanels,
    totalBeads: summary.totalBeads,
    colors: summary.colors.map(({ name, hex, count, inPalette }) => ({
      name,
      hex,
      count,
      inPalette,
    })),
    panels: summary.panels.map((panelSummary) => ({
      panel: panelSummary.panel + 1,
      active: panelSummary.active,
      totalBeads: panelSummary.totalBeads,
      counts: panelSummary.countsByHex,
    })),
  };
  return JSON.stringify(payload, null, 2);
}
