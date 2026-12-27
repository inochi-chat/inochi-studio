
import { renderCanvas } from "../canvas/canvas-renderer.js?v=9100";
import { selectPart } from "../parts/part-manager.js";

import {
  findVertexAt,
  selectVertex,
  selectTriangle
} from "../mesh/mesh-editor.js";

import {
  beginPaintStroke,
  endPaintStroke,
  fillPartArea
} from "../painting/paint-manager.js";

import {
  beginMaskStroke,
  endMaskStroke
} from "../painting/mask-manager.js";

import { recordHistory } from "./history-manager.js";

import {
  createPartPicker,
  movePartHierarchy,
  isPointInTriangle
} from "./event-part-utils.js?v=6300";

import {
  initializeRotationInteraction
} from "./rotation-interaction.js";

import { handlePointerDown } from "./event-pointer-down.js?v=9100";
import { handlePointerMove } from "./event-pointer-move.js?v=9100";
import { handlePointerEnd } from "./event-pointer-end.js";
import { createToolManager } from "./event-tool-manager.js";

export function initializeEditorEvents(state) {
  const canvas = state.canvas;

  if (!canvas) {
    console.warn("Canvasが見つかりません");
    return;
  }

  const interaction = {
    pointerId: null,
    dragging: false,
    draggingPart: false,
    draggingMoveGroupId: null,
    resizingPart: false,
    rotatingPart: false,
    draggingWarp: false,
    warpDeformerId: null,
    warpVertexIndex: null,
    painting: false,
    paintPartId: null,
    masking: false,
    maskPartId: null,
    rotateStartAngle: 0,
    rotateStartValue: 0,
    resizeAnchorX: 0,
    resizeAnchorY: 0,
    pointers: new Map(),
    pinching: false,
    pinchStartDistance: 0,
    pinchStartZoom: 1,
    pinchAnchorX: 0,
    pinchAnchorY: 0,
    lastX: 0,
    lastY: 0,
    historyGesture: false
  };

  state.canvasInteraction = interaction;
  canvas.style.touchAction = "none";

  function render() {
    renderCanvas(state);
  }

  state.requestRender = render;

  function updateBrushCursor(point) {
    state.brushCursor = {
      x: point.x,
      y: point.y,
      visible:
        state.activeTool === "brush" ||
        state.activeTool === "mask"
    };
  }

  function beginHistoryGesture() {
    if (interaction.historyGesture) return;

    recordHistory(state);
    interaction.historyGesture = true;
  }

  function finishHistoryGesture() {
    if (!interaction.historyGesture) return;

    recordHistory(state);
    interaction.historyGesture = false;
  }

    initializeRotationInteraction(
    state,
    canvas,
    beginHistoryGesture,
    finishHistoryGesture,
    render
  );
  
  function finishPainting() {
    if (!interaction.painting) return;

    endPaintStroke(state);
    interaction.painting = false;
    interaction.paintPartId = null;
  }

  function finishMasking() {
    if (!interaction.masking) return;

    endMaskStroke(state);
    interaction.masking = false;
    interaction.maskPartId = null;
  }

  const pickPartAt = createPartPicker(state);

  // stateを渡すパーツ移動用の関数
  function movePart(partId, dx, dy) {
    movePartHierarchy(state, partId, dx, dy);
  }

  const toolManager = createToolManager(
    state,
    interaction,
    {
      finishPainting,
      finishMasking,
      finishHistoryGesture,
      render
    }
  );

  toolManager.initializeToolButtons();

  canvas.addEventListener("pointerdown", event => {
    handlePointerDown(event, {
      state,
      canvas,
      interaction,
      render,
      updateBrushCursor,
      finishPainting,
      finishMasking,
      finishHistoryGesture,
      beginHistoryGesture,
      fillPartArea,
      beginMaskStroke,
      beginPaintStroke,
      findVertexAt,
      selectVertex,
      selectTriangle,
      isPointInTriangle,
      pickPartAt,
      selectPart
    });
  });

  canvas.addEventListener("pointermove", event => {
    handlePointerMove(event, {
      state,
      canvas,
      interaction,
      updateBrushCursor,
      movePartHierarchy: movePart,
      render
    });
  });

  function stopDragging(event) {
    // グループ移動の終了（履歴は handlePointerEnd 側で確定）
    interaction.draggingMoveGroupId = null;
    handlePointerEnd(event, {
      state,
      interaction,
      finishPainting,
      finishMasking,
      finishHistoryGesture,
      render
    });
  }

  canvas.addEventListener("pointerup", stopDragging);
  canvas.addEventListener("pointercancel", stopDragging);
  canvas.addEventListener("lostpointercapture", stopDragging);

  canvas.addEventListener("pointerleave", () => {
    if (interaction.painting || interaction.masking) {
      return;
    }

    if (state.brushCursor) {
      state.brushCursor.visible = false;
    }

    render();
  });

  console.log("Editor events initialized");
}
