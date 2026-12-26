import {
  PANEL_SIZE,
  formatHexLabel,
  viewCoordToPanelCell,
  type BoardLayout,
  type PaletteSwatch,
  type PanelSlot,
  type PanelTuple,
  type ViewCoord,
} from "./beading";

export interface CanvasRect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface CanvasMetrics {
  readonly cssWidth: number;
  readonly cssHeight: number;
  readonly cellSize: number;
}

export interface RenderBoardOptions {
  readonly panels: PanelTuple;
  readonly layout: BoardLayout;
  readonly showSeams: boolean;
  readonly hoverCoord: ViewCoord | null;
  readonly cssWidth: number;
  readonly cssHeight: number;
}

export interface CanvasInteractionState {
  readonly layout: BoardLayout;
  readonly mode: "paint" | "fill";
  onStrokeStart(coords: readonly ViewCoord[]): void;
  onStrokeMove(coords: readonly ViewCoord[]): void;
  onStrokeEnd(): void;
  onFill(coord: ViewCoord): void;
  onHover(coord: ViewCoord | null): void;
}

interface BoardThemeColors {
  readonly background: string;
  readonly foreground: string;
  readonly surface: string;
  readonly highlight: string;
}

const DEFAULT_MAX_BOARD_PX = 660;
const DEFAULT_MIN_CELL_PX = 10;
const TWO_PI = Math.PI * 2;

const FALLBACK_THEME: BoardThemeColors = {
  background: "#212529",
  foreground: "#f8f9fa",
  surface: "#2b3035",
  highlight: "#facc15",
};

export function interpolateGridLine(
  from: ViewCoord,
  to: ViewCoord,
): readonly ViewCoord[] {
  let col = Math.trunc(from.col);
  let row = Math.trunc(from.row);
  const endCol = Math.trunc(to.col);
  const endRow = Math.trunc(to.row);

  const points: ViewCoord[] = [{ col, row }];
  if (col === endCol && row === endRow) {
    return points;
  }

  const dx = Math.abs(endCol - col);
  const dy = Math.abs(endRow - row);
  const stepCol = col < endCol ? 1 : -1;
  const stepRow = row < endRow ? 1 : -1;
  let err = dx - dy;

  while (col !== endCol || row !== endRow) {
    const doubleErr = 2 * err;
    if (doubleErr > -dy) {
      err -= dy;
      col += stepCol;
    }
    if (doubleErr < dx) {
      err += dx;
      row += stepRow;
    }
    points.push({ col, row });
  }

  return points;
}

export function pointToViewCoord(
  layout: BoardLayout,
  rect: CanvasRect,
  clientX: number,
  clientY: number,
): ViewCoord | null {
  if (
    layout.viewCols <= 0 ||
    layout.viewRows <= 0 ||
    rect.width <= 0 ||
    rect.height <= 0
  ) {
    return null;
  }

  const relX = clientX - rect.left;
  const relY = clientY - rect.top;
  if (!(relX >= 0 && relX < rect.width && relY >= 0 && relY < rect.height)) {
    return null;
  }

  const col = Math.min(
    layout.viewCols - 1,
    Math.floor((relX / rect.width) * layout.viewCols),
  );
  const row = Math.min(
    layout.viewRows - 1,
    Math.floor((relY / rect.height) * layout.viewRows),
  );

  return { col, row };
}

export function computeCanvasMetrics(
  layout: BoardLayout,
  containerWidth: number,
  maxBoardPx: number = DEFAULT_MAX_BOARD_PX,
  minCellPx: number = DEFAULT_MIN_CELL_PX,
): CanvasMetrics {
  if (layout.viewCols <= 0 || layout.viewRows <= 0) {
    return { cssWidth: 0, cssHeight: 0, cellSize: 0 };
  }

  const safeMaxBoard = Number.isFinite(maxBoardPx)
    ? Math.max(1, maxBoardPx)
    : DEFAULT_MAX_BOARD_PX;
  const safeMinCell = Number.isFinite(minCellPx)
    ? Math.max(1, minCellPx)
    : DEFAULT_MIN_CELL_PX;
  const availablePx = Number.isFinite(containerWidth)
    ? Math.min(Math.max(0, containerWidth), safeMaxBoard)
    : safeMaxBoard;

  const maxDimension = Math.max(layout.viewCols, layout.viewRows);
  const cellSize = Math.max(safeMinCell, Math.floor(availablePx / maxDimension));

  return {
    cssWidth: layout.viewCols * cellSize,
    cssHeight: layout.viewRows * cellSize,
    cellSize,
  };
}

export function getCellDescription(
  panels: PanelTuple,
  layout: BoardLayout,
  coord: ViewCoord,
  palette: readonly PaletteSwatch[],
): string {
  const mapped = viewCoordToPanelCell(layout, coord.col, coord.row);
  if (mapped === null) {
    return "Inactive area";
  }

  const panelNumber = mapped.panel + 1;
  const localRow = Math.floor(mapped.cellIndex / PANEL_SIZE) + 1;
  const localCol = (mapped.cellIndex % PANEL_SIZE) + 1;
  const prefix = `Panel ${panelNumber} · Row ${localRow}, Col ${localCol}`;

  const cell = panels[mapped.panel][mapped.cellIndex];
  if (cell === null) {
    return `${prefix}: Empty`;
  }

  const hexLabel = formatHexLabel(cell);
  const swatch = palette.find((entry) => entry.hex === cell);
  if (swatch !== undefined) {
    return `${prefix}: ${swatch.name} (${hexLabel})`;
  }

  return `${prefix}: ${hexLabel}`;
}

function readThemeColors(canvas: HTMLCanvasElement): BoardThemeColors {
  if (typeof getComputedStyle !== "function") {
    return FALLBACK_THEME;
  }

  const styles = getComputedStyle(canvas);
  const readVar = (name: string, fallback: string): string => {
    const value = styles.getPropertyValue(name).trim();
    return value.length > 0 ? value : fallback;
  };

  return {
    background: readVar("--background", FALLBACK_THEME.background),
    foreground: readVar("--foreground", FALLBACK_THEME.foreground),
    surface: readVar("--surface", FALLBACK_THEME.surface),
    highlight: readVar("--highlight", FALLBACK_THEME.highlight),
  };
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function drawInactiveRegions(
  ctx: CanvasRenderingContext2D,
  layout: BoardLayout,
  cellWidth: number,
  cellHeight: number,
  theme: BoardThemeColors,
): void {
  const covered = new Set<string>(
    layout.slots.map((slot) => `${slot.colOffset}:${slot.rowOffset}`),
  );
  const slotWidth = PANEL_SIZE * cellWidth;
  const slotHeight = PANEL_SIZE * cellHeight;

  for (let rowOffset = 0; rowOffset < layout.viewRows; rowOffset += PANEL_SIZE) {
    for (let colOffset = 0; colOffset < layout.viewCols; colOffset += PANEL_SIZE) {
      if (covered.has(`${colOffset}:${rowOffset}`)) {
        continue;
      }

      const x = colOffset * cellWidth;
      const y = rowOffset * cellHeight;

      ctx.save();
      ctx.fillStyle = "rgba(0, 0, 0, 0.24)";
      ctx.fillRect(x, y, slotWidth, slotHeight);

      ctx.beginPath();
      ctx.rect(x, y, slotWidth, slotHeight);
      ctx.clip();

      const step = 14;
      ctx.strokeStyle = theme.foreground;
      ctx.globalAlpha = 0.06;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let d = -slotHeight; d < slotWidth + slotHeight; d += step) {
        ctx.moveTo(x + d, y);
        ctx.lineTo(x + d - slotHeight, y + slotHeight);
      }
      ctx.stroke();

      ctx.restore();
    }
  }
}

function drawActiveSlot(
  ctx: CanvasRenderingContext2D,
  panels: PanelTuple,
  slot: PanelSlot,
  cellWidth: number,
  cellHeight: number,
  cellSize: number,
  theme: BoardThemeColors,
): void {
  const slotX = slot.colOffset * cellWidth;
  const slotY = slot.rowOffset * cellHeight;
  const slotWidth = PANEL_SIZE * cellWidth;
  const slotHeight = PANEL_SIZE * cellHeight;

  ctx.fillStyle = theme.surface;
  ctx.fillRect(slotX, slotY, slotWidth, slotHeight);

  if (cellSize >= 8) {
    ctx.save();
    ctx.strokeStyle = theme.foreground;
    ctx.globalAlpha = 0.08;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let col = 1; col < PANEL_SIZE; col += 1) {
      const x = Math.round(slotX + col * cellWidth) + 0.5;
      ctx.moveTo(x, slotY);
      ctx.lineTo(x, slotY + slotHeight);
    }
    for (let row = 1; row < PANEL_SIZE; row += 1) {
      const y = Math.round(slotY + row * cellHeight) + 0.5;
      ctx.moveTo(slotX, y);
      ctx.lineTo(slotX + slotWidth, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  const panelCells = panels[slot.panel];
  const pegRadius = cellSize * 0.12;
  const beadRadius = cellSize * 0.42;
  const holeRadius = cellSize * 0.14;

  ctx.save();
  ctx.fillStyle = theme.foreground;
  ctx.globalAlpha = 0.22;
  ctx.beginPath();
  let hasFilled = false;

  for (let localRow = 0; localRow < PANEL_SIZE; localRow += 1) {
    const cy = slotY + (localRow + 0.5) * cellHeight;
    const rowBase = localRow * PANEL_SIZE;
    for (let localCol = 0; localCol < PANEL_SIZE; localCol += 1) {
      if (panelCells[rowBase + localCol] !== null) {
        hasFilled = true;
        continue;
      }
      const cx = slotX + (localCol + 0.5) * cellWidth;
      ctx.moveTo(cx + pegRadius, cy);
      ctx.arc(cx, cy, pegRadius, 0, TWO_PI);
    }
  }
  ctx.fill();
  ctx.restore();

  if (!hasFilled) {
    return;
  }

  let currentFill = "";
  for (let localRow = 0; localRow < PANEL_SIZE; localRow += 1) {
    const cy = slotY + (localRow + 0.5) * cellHeight;
    const rowBase = localRow * PANEL_SIZE;
    for (let localCol = 0; localCol < PANEL_SIZE; localCol += 1) {
      const cell = panelCells[rowBase + localCol];
      if (cell === null) {
        continue;
      }
      if (cell !== currentFill) {
        ctx.fillStyle = cell;
        currentFill = cell;
      }
      const cx = slotX + (localCol + 0.5) * cellWidth;
      ctx.beginPath();
      ctx.arc(cx, cy, beadRadius, 0, TWO_PI);
      ctx.fill();
    }
  }

  ctx.save();
  ctx.strokeStyle = "rgba(0, 0, 0, 0.28)";
  ctx.lineWidth = Math.max(0.75, Math.min(1.5, cellSize * 0.07));
  ctx.beginPath();
  for (let localRow = 0; localRow < PANEL_SIZE; localRow += 1) {
    const cy = slotY + (localRow + 0.5) * cellHeight;
    const rowBase = localRow * PANEL_SIZE;
    for (let localCol = 0; localCol < PANEL_SIZE; localCol += 1) {
      if (panelCells[rowBase + localCol] === null) {
        continue;
      }
      const cx = slotX + (localCol + 0.5) * cellWidth;
      ctx.moveTo(cx + beadRadius, cy);
      ctx.arc(cx, cy, beadRadius, 0, TWO_PI);
    }
  }
  ctx.stroke();

  ctx.fillStyle = theme.background;
  ctx.beginPath();
  for (let localRow = 0; localRow < PANEL_SIZE; localRow += 1) {
    const cy = slotY + (localRow + 0.5) * cellHeight;
    const rowBase = localRow * PANEL_SIZE;
    for (let localCol = 0; localCol < PANEL_SIZE; localCol += 1) {
      if (panelCells[rowBase + localCol] === null) {
        continue;
      }
      const cx = slotX + (localCol + 0.5) * cellWidth;
      ctx.moveTo(cx + holeRadius, cy);
      ctx.arc(cx, cy, holeRadius, 0, TWO_PI);
    }
  }
  ctx.fill();
  ctx.restore();
}

function drawSeamsAndBadges(
  ctx: CanvasRenderingContext2D,
  layout: BoardLayout,
  cellWidth: number,
  cellHeight: number,
  cssWidth: number,
  cssHeight: number,
  theme: BoardThemeColors,
): void {
  ctx.save();
  ctx.strokeStyle = theme.highlight;
  ctx.globalAlpha = 0.65;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 4]);
  ctx.beginPath();

  for (let col = PANEL_SIZE; col < layout.viewCols; col += PANEL_SIZE) {
    const x = Math.round(col * cellWidth) + 0.5;
    ctx.moveTo(x, 0);
    ctx.lineTo(x, cssHeight);
  }
  for (let row = PANEL_SIZE; row < layout.viewRows; row += PANEL_SIZE) {
    const y = Math.round(row * cellHeight) + 0.5;
    ctx.moveTo(0, y);
    ctx.lineTo(cssWidth, y);
  }
  ctx.stroke();
  ctx.restore();

  const badgeWidth = 24;
  const badgeHeight = 16;
  const badgeInset = 5;

  ctx.save();
  ctx.font = "600 10px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  for (const slot of layout.slots) {
    const x = slot.colOffset * cellWidth + badgeInset;
    const y = slot.rowOffset * cellHeight + badgeInset;

    drawRoundedRectPath(ctx, x, y, badgeWidth, badgeHeight, 4);
    ctx.save();
    ctx.fillStyle = theme.background;
    ctx.globalAlpha = 0.84;
    ctx.fill();
    ctx.strokeStyle = theme.highlight;
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = theme.highlight;
    ctx.fillText(`P${slot.panel + 1}`, x + badgeWidth / 2, y + badgeHeight / 2 + 0.5);
  }
  ctx.restore();
}

function drawHoverOutline(
  ctx: CanvasRenderingContext2D,
  layout: BoardLayout,
  hoverCoord: ViewCoord,
  cellWidth: number,
  cellHeight: number,
  theme: BoardThemeColors,
): void {
  if (viewCoordToPanelCell(layout, hoverCoord.col, hoverCoord.row) === null) {
    return;
  }

  const inset = 0.75;
  ctx.save();
  ctx.strokeStyle = theme.highlight;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(
    hoverCoord.col * cellWidth + inset,
    hoverCoord.row * cellHeight + inset,
    Math.max(0, cellWidth - inset * 2),
    Math.max(0, cellHeight - inset * 2),
  );
  ctx.restore();
}

export function renderBoardCanvas(
  canvas: HTMLCanvasElement,
  options: RenderBoardOptions,
): void {
  const { panels, layout, showSeams, hoverCoord, cssWidth, cssHeight } = options;

  if (
    cssWidth <= 0 ||
    cssHeight <= 0 ||
    layout.viewCols <= 0 ||
    layout.viewRows <= 0
  ) {
    canvas.width = 0;
    canvas.height = 0;
    canvas.style.width = "0px";
    canvas.style.height = "0px";
    return;
  }

  const dpr =
    typeof window !== "undefined" && window.devicePixelRatio > 0
      ? window.devicePixelRatio
      : 1;
  const pixelWidth = Math.round(cssWidth * dpr);
  const pixelHeight = Math.round(cssHeight * dpr);

  if (canvas.width !== pixelWidth) {
    canvas.width = pixelWidth;
  }
  if (canvas.height !== pixelHeight) {
    canvas.height = pixelHeight;
  }
  canvas.style.width = `${cssWidth}px`;
  canvas.style.height = `${cssHeight}px`;

  const ctx = canvas.getContext("2d");
  if (ctx === null) {
    return;
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const theme = readThemeColors(canvas);
  const cellWidth = cssWidth / layout.viewCols;
  const cellHeight = cssHeight / layout.viewRows;
  const cellSize = Math.min(cellWidth, cellHeight);

  ctx.fillStyle = theme.background;
  ctx.fillRect(0, 0, cssWidth, cssHeight);

  drawInactiveRegions(ctx, layout, cellWidth, cellHeight, theme);

  for (const slot of layout.slots) {
    drawActiveSlot(ctx, panels, slot, cellWidth, cellHeight, cellSize, theme);
  }

  if (showSeams && layout.slots.length > 1) {
    drawSeamsAndBadges(ctx, layout, cellWidth, cellHeight, cssWidth, cssHeight, theme);
  }

  if (hoverCoord !== null) {
    drawHoverOutline(ctx, layout, hoverCoord, cellWidth, cellHeight, theme);
  }
}

function coordsEqual(a: ViewCoord | null, b: ViewCoord | null): boolean {
  if (a === b) {
    return true;
  }
  if (a === null || b === null) {
    return false;
  }
  return a.col === b.col && a.row === b.row;
}

export function attachCanvasInteractions(
  canvas: HTMLCanvasElement,
  getState: () => CanvasInteractionState,
): () => void {
  let isPainting = false;
  let activePointerId: number | null = null;
  let lastCoord: ViewCoord | null = null;
  let lastHover: ViewCoord | null = null;

  const coordFromEvent = (
    event: PointerEvent,
    layout: BoardLayout,
  ): ViewCoord | null =>
    pointToViewCoord(
      layout,
      canvas.getBoundingClientRect(),
      event.clientX,
      event.clientY,
    );

  const emitHover = (state: CanvasInteractionState, next: ViewCoord | null): void => {
    if (coordsEqual(lastHover, next)) {
      return;
    }
    lastHover = next;
    state.onHover(next);
  };

  const endActiveStroke = (pointerId?: number): void => {
    if (!isPainting) {
      return;
    }
    if (
      pointerId !== undefined &&
      activePointerId !== null &&
      pointerId !== activePointerId
    ) {
      return;
    }
    if (activePointerId !== null && canvas.hasPointerCapture?.(activePointerId)) {
      canvas.releasePointerCapture?.(activePointerId);
    }
    isPainting = false;
    activePointerId = null;
    lastCoord = null;
    getState().onStrokeEnd();
  };

  const handlePointerDown = (event: PointerEvent): void => {
    if (event.pointerType === "mouse" && event.button !== 0) {
      return;
    }

    const state = getState();
    const coord = coordFromEvent(event, state.layout);
    emitHover(state, coord);
    if (coord === null) {
      return;
    }

    switch (state.mode) {
      case "fill": {
        if (viewCoordToPanelCell(state.layout, coord.col, coord.row) === null) {
          return;
        }
        event.preventDefault();
        state.onFill(coord);
        return;
      }
      case "paint": {
        event.preventDefault();
        try {
          canvas.setPointerCapture?.(event.pointerId);
        } catch {
          // Synthetic events or unsupported environments may reject capture.
        }
        isPainting = true;
        activePointerId = event.pointerId;
        lastCoord = coord;
        state.onStrokeStart([coord]);
        return;
      }
      default: {
        const _exhaustive: never = state.mode;
        return _exhaustive;
      }
    }
  };

  const handlePointerMove = (event: PointerEvent): void => {
    const state = getState();
    const coord = coordFromEvent(event, state.layout);
    emitHover(state, coord);

    if (!isPainting) {
      return;
    }
    if (activePointerId !== null && event.pointerId !== activePointerId) {
      return;
    }
    if (state.mode !== "paint") {
      endActiveStroke();
      return;
    }
    if (event.pointerType === "mouse" && (event.buttons & 1) === 0) {
      endActiveStroke();
      return;
    }
    if (coord === null) {
      return;
    }

    if (lastCoord === null) {
      lastCoord = coord;
      state.onStrokeMove([coord]);
      return;
    }

    if (coord.col !== lastCoord.col || coord.row !== lastCoord.row) {
      const points = interpolateGridLine(lastCoord, coord);
      lastCoord = coord;
      state.onStrokeMove(points);
    }
  };

  const handlePointerLeave = (): void => {
    lastHover = null;
    getState().onHover(null);
  };

  const handleWindowPointerEnd = (event: PointerEvent): void => {
    endActiveStroke(event.pointerId);
  };

  canvas.addEventListener("pointerdown", handlePointerDown);
  canvas.addEventListener("pointermove", handlePointerMove);
  canvas.addEventListener("pointerleave", handlePointerLeave);
  window.addEventListener("pointerup", handleWindowPointerEnd);
  window.addEventListener("pointercancel", handleWindowPointerEnd);

  return () => {
    canvas.removeEventListener("pointerdown", handlePointerDown);
    canvas.removeEventListener("pointermove", handlePointerMove);
    canvas.removeEventListener("pointerleave", handlePointerLeave);
    window.removeEventListener("pointerup", handleWindowPointerEnd);
    window.removeEventListener("pointercancel", handleWindowPointerEnd);
    isPainting = false;
    activePointerId = null;
    lastCoord = null;
    lastHover = null;
  };
}
