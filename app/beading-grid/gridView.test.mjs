import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import {
  PALETTE,
  beginStroke,
  buildBeadCountExport,
  commitGrid,
  createHistory,
  endStroke,
  paintCell,
  paintInStroke,
} from "./beading.ts";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "./beading" && context.parentURL?.endsWith("/gridView.ts")) {
      return nextResolve("./beading.ts", context);
    }
    return nextResolve(specifier, context);
  },
});

const { getCellIndexFromElement, getCellIndexFromPoint, getCellLabel } = await import(
  "./gridView.ts"
);

function makeElement(cellIndex) {
  const button = {
    dataset: cellIndex === undefined ? {} : { cellIndex },
    closest(selector) {
      return selector === "[data-cell-index]" && cellIndex !== undefined ? button : null;
    },
  };
  return button;
}

function makeNestedSpan(parentButton) {
  return {
    closest(selector) {
      return parentButton.closest(selector);
    },
  };
}

test("getCellLabel formats row, column, and color name for corner indices", () => {
  assert.equal(getCellLabel(0, null), "Row 1, Column 1: Empty");
  assert.equal(getCellLabel(15, null), "Row 1, Column 16: Empty");
  assert.equal(getCellLabel(240, null), "Row 16, Column 1: Empty");
  assert.equal(getCellLabel(255, null), "Row 16, Column 16: Empty");

  assert.equal(getCellLabel(0, "red"), "Row 1, Column 1: Red");
  assert.equal(getCellLabel(15, "blue"), "Row 1, Column 16: Blue");
  assert.equal(getCellLabel(240, "green"), "Row 16, Column 1: Green");
  assert.equal(getCellLabel(255, "purple"), "Row 16, Column 16: Purple");
});

test("getCellIndexFromElement resolves cell buttons, nested spans, and rejects invalid targets", () => {
  const button = makeElement("42");
  const nestedSpan = makeNestedSpan(button);

  assert.equal(getCellIndexFromElement(button), 42);
  assert.equal(getCellIndexFromElement(nestedSpan), 42);
  assert.equal(getCellIndexFromElement(makeElement(undefined)), null);
  assert.equal(getCellIndexFromElement(makeElement("1.5")), null);
  assert.equal(getCellIndexFromElement(makeElement("abc")), null);
  assert.equal(getCellIndexFromElement(null), null);
  assert.equal(getCellIndexFromElement("not an element"), null);
  assert.equal(getCellIndexFromElement({}), null);
});

test("getCellIndexFromPoint delegates to elementFromPoint and returns index or null", () => {
  const button = makeElement("17");
  const root = {
    elementFromPoint(x, y) {
      if (x === 10 && y === 20) return button;
      if (x === 12 && y === 22) return makeNestedSpan(button);
      return null;
    },
  };

  assert.equal(getCellIndexFromPoint(10, 20, root), 17);
  assert.equal(getCellIndexFromPoint(12, 22, root), 17);
  assert.equal(getCellIndexFromPoint(99, 99, root), null);
});

test("stroke and click sequence produces exact pre-refactor bead count baseline", () => {
  let history = createHistory();
  assert.equal(buildBeadCountExport(history.present).totalBeads, 0);

  // Red drag across 0..3
  history = beginStroke(history);
  for (const index of [0, 1, 2, 3]) {
    history = paintInStroke(history, index, "red");
  }
  history = endStroke(history);

  // Blue drag across 16..17
  history = beginStroke(history);
  for (const index of [16, 17]) {
    history = paintInStroke(history, index, "blue");
  }
  history = endStroke(history);

  // Green overwrite on cell 1
  history = commitGrid(history, paintCell(history.present, 1, "green"));

  // Eraser click on cell 0
  history = commitGrid(history, paintCell(history.present, 0, null));

  const exported = buildBeadCountExport(history.present);
  assert.equal(exported.totalBeads, 5);
  assert.equal(exported.counts.red, 2);
  assert.equal(exported.counts.blue, 2);
  assert.equal(exported.counts.green, 1);

  for (const color of PALETTE) {
    if (color.id !== "red" && color.id !== "blue" && color.id !== "green") {
      assert.equal(exported.counts[color.id], 0);
    }
  }
});
