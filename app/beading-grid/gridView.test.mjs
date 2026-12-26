import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import {
  DEFAULT_ACTIVE_PANELS,
  DEFAULT_PRESET_PALETTE,
  PANEL_SIZE,
  computeBoardLayout,
  createPanels,
  paintPanelCell,
  parseHexColor,
} from "./beading.ts";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "./beading" && context.parentURL?.endsWith("/gridView.ts")) {
      return nextResolve("./beading.ts", context);
    }
    return nextResolve(specifier, context);
  },
});

const {
  attachCanvasInteractions,
  computeCanvasMetrics,
  getCellDescription,
  interpolateGridLine,
  pointToViewCoord,
} = await import("./gridView.ts");

function mustHex(raw) {
  const parsed = parseHexColor(raw);
  assert.notEqual(parsed, null);
  return parsed;
}

test("interpolateGridLine handles same point, horizontal, vertical, diagonal, and steep reverse slopes", () => {
  assert.deepEqual(interpolateGridLine({ col: 4, row: 7 }, { col: 4, row: 7 }), [
    { col: 4, row: 7 },
  ]);

  assert.deepEqual(interpolateGridLine({ col: 1, row: 5 }, { col: 4, row: 5 }), [
    { col: 1, row: 5 },
    { col: 2, row: 5 },
    { col: 3, row: 5 },
    { col: 4, row: 5 },
  ]);

  assert.deepEqual(interpolateGridLine({ col: 3, row: 4 }, { col: 3, row: 1 }), [
    { col: 3, row: 4 },
    { col: 3, row: 3 },
    { col: 3, row: 2 },
    { col: 3, row: 1 },
  ]);

  assert.deepEqual(interpolateGridLine({ col: 0, row: 0 }, { col: 3, row: 3 }), [
    { col: 0, row: 0 },
    { col: 1, row: 1 },
    { col: 2, row: 2 },
    { col: 3, row: 3 },
  ]);

  const steepReverse = interpolateGridLine({ col: 5, row: 6 }, { col: 3, row: 1 });
  assert.deepEqual(steepReverse[0], { col: 5, row: 6 });
  assert.deepEqual(steepReverse[steepReverse.length - 1], { col: 3, row: 1 });
  assert.equal(steepReverse.length, 6);
  for (let i = 1; i < steepReverse.length; i += 1) {
    const dc = Math.abs(steepReverse[i].col - steepReverse[i - 1].col);
    const dr = Math.abs(steepReverse[i].row - steepReverse[i - 1].row);
    assert.ok(Math.max(dc, dr) === 1, "consecutive points must be adjacent");
  }
});

test("pointToViewCoord maps corners and rejects out-of-bounds, empty layouts, and zero rects", () => {
  const layout2x2 = computeBoardLayout("2x2", DEFAULT_ACTIVE_PANELS, { kind: "full" });
  const rect = { left: 100, top: 50, width: 600, height: 600 };

  assert.deepEqual(pointToViewCoord(layout2x2, rect, 100, 50), { col: 0, row: 0 });
  assert.deepEqual(pointToViewCoord(layout2x2, rect, 699.9, 50), { col: 59, row: 0 });
  assert.deepEqual(pointToViewCoord(layout2x2, rect, 100, 649.9), { col: 0, row: 59 });
  assert.deepEqual(pointToViewCoord(layout2x2, rect, 699.9, 649.9), { col: 59, row: 59 });
  assert.deepEqual(pointToViewCoord(layout2x2, rect, 400, 350), { col: 30, row: 30 });

  assert.equal(pointToViewCoord(layout2x2, rect, 99.9, 50), null);
  assert.equal(pointToViewCoord(layout2x2, rect, 100, 49.9), null);
  assert.equal(pointToViewCoord(layout2x2, rect, 700, 50), null);
  assert.equal(pointToViewCoord(layout2x2, rect, 100, 650), null);

  const emptyLayout = computeBoardLayout("2x2", [false, false, false, false], {
    kind: "full",
  });
  assert.equal(pointToViewCoord(emptyLayout, rect, 200, 200), null);
  assert.equal(
    pointToViewCoord(layout2x2, { left: 0, top: 0, width: 0, height: 600 }, 0, 0),
    null,
  );
  assert.equal(
    pointToViewCoord(layout2x2, { left: 0, top: 0, width: 600, height: 0 }, 0, 0),
    null,
  );
});

test("computeCanvasMetrics sizes 2x2, 4x1, 1x4, single panel, and empty layouts", () => {
  const layout2x2 = computeBoardLayout("2x2", DEFAULT_ACTIVE_PANELS, { kind: "full" });
  const layout4x1 = computeBoardLayout("4x1", DEFAULT_ACTIVE_PANELS, { kind: "full" });
  const layout1x4 = computeBoardLayout("1x4", DEFAULT_ACTIVE_PANELS, { kind: "full" });
  const singlePanel = computeBoardLayout("2x2", DEFAULT_ACTIVE_PANELS, {
    kind: "panel",
    panel: 0,
  });
  const emptyLayout = computeBoardLayout("2x2", [false, false, false, false], {
    kind: "full",
  });

  assert.deepEqual(computeCanvasMetrics(layout2x2, 800), {
    cssWidth: 660,
    cssHeight: 660,
    cellSize: 11,
  });
  assert.deepEqual(computeCanvasMetrics(layout2x2, 400), {
    cssWidth: 600,
    cssHeight: 600,
    cellSize: 10,
  });

  assert.deepEqual(computeCanvasMetrics(layout4x1, 800), {
    cssWidth: 1200,
    cssHeight: 300,
    cellSize: 10,
  });
  assert.deepEqual(computeCanvasMetrics(layout1x4, 800), {
    cssWidth: 300,
    cssHeight: 1200,
    cellSize: 10,
  });

  assert.deepEqual(computeCanvasMetrics(singlePanel, 800), {
    cssWidth: 660,
    cssHeight: 660,
    cellSize: 22,
  });
  assert.deepEqual(computeCanvasMetrics(singlePanel, 450), {
    cssWidth: 450,
    cssHeight: 450,
    cellSize: 15,
  });

  assert.deepEqual(computeCanvasMetrics(emptyLayout, 800), {
    cssWidth: 0,
    cssHeight: 0,
    cellSize: 0,
  });
});

test("getCellDescription reports empty, palette match, off-palette hex, and inactive areas", () => {
  const palette = DEFAULT_PRESET_PALETTE.colors;
  const redSwatch = palette.find((swatch) => swatch.id === "red");
  assert.ok(redSwatch);
  const customHex = mustHex("#12abef");

  const layoutWithGap = computeBoardLayout("2x2", [true, true, true, false], {
    kind: "full",
  });

  let panels = createPanels();
  panels = paintPanelCell(panels, 0, 0, redSwatch.hex);
  panels = paintPanelCell(panels, 1, PANEL_SIZE * 2 + 4, customHex);

  assert.equal(
    getCellDescription(panels, layoutWithGap, { col: 0, row: 0 }, palette),
    "Panel 1 · Row 1, Col 1: Red (#E03131)",
  );
  assert.equal(
    getCellDescription(panels, layoutWithGap, { col: 1, row: 0 }, palette),
    "Panel 1 · Row 1, Col 2: Empty",
  );
  assert.equal(
    getCellDescription(panels, layoutWithGap, { col: 34, row: 2 }, palette),
    "Panel 2 · Row 3, Col 5: #12ABEF",
  );
  assert.equal(
    getCellDescription(panels, layoutWithGap, { col: 30, row: 30 }, palette),
    "Inactive area",
  );
  assert.equal(
    getCellDescription(panels, layoutWithGap, { col: 99, row: 99 }, palette),
    "Inactive area",
  );
});

test("attachCanvasInteractions handles paint interpolation, fill gating, hover, and cleanup", () => {
  const canvasListeners = new Map();
  const windowListeners = new Map();

  const makeDispatcher = (map) => ({
    addEventListener(type, fn) {
      map.set(type, fn);
    },
    removeEventListener(type, fn) {
      if (map.get(type) === fn) {
        map.delete(type);
      }
    },
    dispatch(type, event) {
      map.get(type)?.(event);
    },
  });

  const canvasHub = makeDispatcher(canvasListeners);
  const windowHub = makeDispatcher(windowListeners);

  const fakeCanvas = {
    addEventListener: canvasHub.addEventListener,
    removeEventListener: canvasHub.removeEventListener,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 600, height: 600 }),
    setPointerCapture() {},
    hasPointerCapture: () => false,
    releasePointerCapture() {},
  };

  const previousWindow = globalThis.window;
  globalThis.window = {
    addEventListener: windowHub.addEventListener,
    removeEventListener: windowHub.removeEventListener,
  };

  try {
    const layout = computeBoardLayout("2x2", [true, true, true, false], { kind: "full" });
    const events = [];
    let mode = "paint";

    const detach = attachCanvasInteractions(fakeCanvas, () => ({
      layout,
      mode,
      onStrokeStart: (coords) => events.push({ type: "start", coords }),
      onStrokeMove: (coords) => events.push({ type: "move", coords }),
      onStrokeEnd: () => events.push({ type: "end" }),
      onFill: (coord) => events.push({ type: "fill", coord }),
      onHover: (coord) => events.push({ type: "hover", coord }),
    }));

    // Secondary mouse button is ignored
    canvasHub.dispatch("pointerdown", {
      pointerType: "mouse",
      button: 2,
      buttons: 2,
      pointerId: 1,
      clientX: 5,
      clientY: 5,
      preventDefault() {},
    });
    assert.equal(events.length, 0);

    // Primary paint drag interpolates from (0, 0) to (3, 0)
    canvasHub.dispatch("pointerdown", {
      pointerType: "mouse",
      button: 0,
      buttons: 1,
      pointerId: 1,
      clientX: 5,
      clientY: 5,
      preventDefault() {},
    });
    canvasHub.dispatch("pointermove", {
      pointerType: "mouse",
      button: 0,
      buttons: 1,
      pointerId: 1,
      clientX: 35,
      clientY: 5,
    });
    windowHub.dispatch("pointerup", { pointerId: 1 });

    assert.deepEqual(events, [
      { type: "hover", coord: { col: 0, row: 0 } },
      { type: "start", coords: [{ col: 0, row: 0 }] },
      { type: "hover", coord: { col: 3, row: 0 } },
      {
        type: "move",
        coords: [
          { col: 0, row: 0 },
          { col: 1, row: 0 },
          { col: 2, row: 0 },
          { col: 3, row: 0 },
        ],
      },
      { type: "end" },
    ]);

    events.length = 0;
    mode = "fill";

    // Fill on inactive quadrant (col 35, row 35) does not trigger fill
    canvasHub.dispatch("pointerdown", {
      pointerType: "mouse",
      button: 0,
      buttons: 1,
      pointerId: 2,
      clientX: 355,
      clientY: 355,
      preventDefault() {},
    });
    // Fill on active cell (col 2, row 1) triggers fill without stroke
    canvasHub.dispatch("pointerdown", {
      pointerType: "mouse",
      button: 0,
      buttons: 1,
      pointerId: 2,
      clientX: 25,
      clientY: 15,
      preventDefault() {},
    });
    canvasHub.dispatch("pointerleave", {});

    assert.deepEqual(events, [
      { type: "hover", coord: { col: 35, row: 35 } },
      { type: "hover", coord: { col: 2, row: 1 } },
      { type: "fill", coord: { col: 2, row: 1 } },
      { type: "hover", coord: null },
    ]);

    detach();
    assert.equal(canvasListeners.size, 0);
    assert.equal(windowListeners.size, 0);
  } finally {
    globalThis.window = previousWindow;
  }
});
