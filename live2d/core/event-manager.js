
import { renderCanvas } from "../canvas/canvas-renderer.js";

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
  getCanvasPoint
} from "./event-coordinates.js";

import {
  createPartPicker,
  movePartHierarchy,
  isPointInTriangle
} from "./event-part-utils.js";

import {
  handlePointerDown
} from "./event-pointer-down.js";

import {
  handlePointerMove
} from "./event-pointer-move.js";

import {
  handlePointerEnd
} from "./event-pointer-end.js";

import {
  createToolManager
} from "./event-tool-manager.js";

// ========================================
// エディターイベント初期化
// ========================================

export function initializeEditorEvents(state) {
  const canvas = state.canvas;

  if (!canvas) {
    console.warn("Canvasが見つかりません");
    return;
  }

  // --------------------------------------
  // 操作状態
  // --------------------------------------

  const interaction = {
    pointerId: null,

    dragging: false,
    draggingPart: false,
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

  // --------------------------------------
  // 描画
  // --------------------------------------

  function render() {
    renderCanvas(state);
  }

  state.requestRender = render;

  // --------------------------------------
  // ブラシカーソル
  // --------------------------------------

  function updateBrushCursor(point) {
    state.brushCursor = {
      x: point.x,
      y: point.y,
      visible:
        state.activeTool === "brush" ||
        state.activeTool === "mask"
    };
  }

  // --------------------------------------
  // 履歴管理
  // --------------------------------------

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

  // --------------------------------------
  // ブラシ終了
  // --------------------------------------

  function finishPainting() {
    if (!interaction.painting) return;

    endPaintStroke(state);

    interaction.painting = false;
    interaction.paintPartId = null;
  }

  // --------------------------------------
  // マスク終了
  // --------------------------------------

  function finishMasking() {
    if (!interaction.masking) return;

    endMaskStroke(state);

    interaction.masking = false;
    interaction.maskPartId = null;
  }

  // --------------------------------------
  // パーツ選択
  // --------------------------------------

  const pickPartAt = createPartPicker(state);

  // --------------------------------------
  // ツール管理
  // --------------------------------------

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

  // --------------------------------------
  // Pointer Down
  // --------------------------------------

  canvas.addEventListener(
    "pointerdown",
    event => {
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
    }
  );

  // --------------------------------------
  // Pointer Move
  // --------------------------------------

  canvas.addEventListener(
    "pointermove",
    event => {
      handlePointerMove(event, {
        state,
        canvas,
        interaction,
        updateBrushCursor,
        movePartHierarchy,
        render
      });
    }
  );

  // --------------------------------------
  // Pointer End
  // --------------------------------------

  function stopDragging(event) {
    handlePointerEnd(event, {
      state,
      interaction,
      finishPainting,
      finishMasking,
      finishHistoryGesture,
      render
    });
  }

  canvas.addEventListener(
    "pointerup",
    stopDragging
  );

  canvas.addEventListener(
    "pointercancel",
    stopDragging
  );

  canvas.addEventListener(
    "lostpointercapture",
    stopDragging
  );

  // --------------------------------------
  // キャンバス外へ移動
  // --------------------------------------

  canvas.addEventListener(
    "pointerleave",
    () => {
      if (
        interaction.painting ||
        interaction.masking
      ) {
        return;
      }

      if (state.brushCursor) {
        state.brushCursor.visible = false;
      }

      render();
    }
  );

  // --------------------------------------
  // 初期化完了
  // --------------------------------------

  console.log("Editor events initialized");
}
