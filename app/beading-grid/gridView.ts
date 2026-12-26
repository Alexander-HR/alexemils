import { GRID_SIZE, PALETTE_BY_ID, type BeadCell } from "./beading";

const CELL_INDEX_ATTR = "data-cell-index";
const CELL_BUTTON_CLASS =
  "flex aspect-square items-center justify-center rounded-sm bg-foreground/[0.04] transition-colors hover:bg-foreground/10 focus-visible:outline-2 focus-visible:outline-highlight";
const BEAD_OUTER_CLASS =
  "flex h-[82%] w-[82%] items-center justify-center rounded-full border border-black/25 shadow-inner";
const BEAD_HOLE_CLASS = "h-[28%] w-[28%] rounded-full bg-background/70";
const EMPTY_PEG_CLASS = "h-[18%] w-[18%] rounded-full bg-foreground/25";

interface CellIndexTarget {
  closest(selector: string): { dataset?: { cellIndex?: string } } | null;
}

export interface GridInteractionHandlers {
  onStrokeStart(index: number): void;
  onStrokeMove(index: number): void;
  onStrokeEnd(): void;
  onCellClick(index: number): void;
}

export function getCellIndexFromElement(target: unknown): number | null {
  if (
    target === null ||
    typeof target !== "object" ||
    typeof (target as CellIndexTarget).closest !== "function"
  ) {
    return null;
  }
  const raw = (target as CellIndexTarget).closest(`[${CELL_INDEX_ATTR}]`)?.dataset?.cellIndex;
  if (raw === undefined) return null;
  const index = Number(raw);
  return Number.isInteger(index) ? index : null;
}

export function getCellIndexFromPoint(
  clientX: number,
  clientY: number,
  root?: Pick<Document, "elementFromPoint">,
): number | null {
  const doc = root ?? document;
  return getCellIndexFromElement(doc.elementFromPoint(clientX, clientY));
}

export function getCellLabel(index: number, cell: BeadCell, size: number = GRID_SIZE): string {
  const row = Math.floor(index / size) + 1;
  const col = (index % size) + 1;
  const color = cell ? PALETTE_BY_ID[cell] : null;
  return `Row ${row}, Column ${col}: ${color ? color.name : "Empty"}`;
}

export function renderGrid(
  container: HTMLElement,
  grid: readonly BeadCell[],
  size: number = GRID_SIZE,
): void {
  if (container.children.length !== grid.length) {
    const buttons = grid.map((_, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute(CELL_INDEX_ATTR, String(index));
      button.className = CELL_BUTTON_CLASS;
      return button;
    });
    container.replaceChildren(...buttons);
  }

  for (let index = 0; index < grid.length; index += 1) {
    const button = container.children[index] as HTMLButtonElement;
    const cell = grid[index];
    const nextLabel = getCellLabel(index, cell, size);
    if (button.getAttribute("aria-label") === nextLabel) continue;

    button.setAttribute("aria-label", nextLabel);
    const color = cell ? PALETTE_BY_ID[cell] : null;
    if (color) {
      const outer = document.createElement("span");
      outer.setAttribute("aria-hidden", "true");
      outer.className = BEAD_OUTER_CLASS;
      outer.style.backgroundColor = color.hex;

      const hole = document.createElement("span");
      hole.className = BEAD_HOLE_CLASS;
      outer.appendChild(hole);

      button.replaceChildren(outer);
    } else {
      const peg = document.createElement("span");
      peg.setAttribute("aria-hidden", "true");
      peg.className = EMPTY_PEG_CLASS;

      button.replaceChildren(peg);
    }
  }
}

export function attachGridInteractions(
  container: HTMLElement,
  getHandlers: () => GridInteractionHandlers,
): () => void {
  let isPainting = false;

  const handlePointerDown = (event: PointerEvent) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const index = getCellIndexFromPoint(event.clientX, event.clientY);
    if (index === null) return;
    event.preventDefault();
    isPainting = true;
    getHandlers().onStrokeStart(index);
  };

  const handlePointerMove = (event: PointerEvent) => {
    if (!isPainting) return;
    if (event.pointerType === "mouse" && (event.buttons & 1) === 0) {
      isPainting = false;
      getHandlers().onStrokeEnd();
      return;
    }
    const index = getCellIndexFromPoint(event.clientX, event.clientY);
    if (index !== null) {
      getHandlers().onStrokeMove(index);
    }
  };

  const handleClick = (event: MouseEvent) => {
    const index = getCellIndexFromElement(event.target);
    if (index !== null) {
      getHandlers().onCellClick(index);
    }
  };

  const stopPainting = () => {
    isPainting = false;
    getHandlers().onStrokeEnd();
  };

  container.addEventListener("pointerdown", handlePointerDown);
  container.addEventListener("pointermove", handlePointerMove);
  container.addEventListener("click", handleClick);
  window.addEventListener("pointerup", stopPainting);
  window.addEventListener("pointercancel", stopPainting);

  return () => {
    container.removeEventListener("pointerdown", handlePointerDown);
    container.removeEventListener("pointermove", handlePointerMove);
    container.removeEventListener("click", handleClick);
    window.removeEventListener("pointerup", stopPainting);
    window.removeEventListener("pointercancel", stopPainting);
  };
}
