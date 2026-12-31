import { renderCanvas } from "../canvas/canvas-renderer.js?v=11600";
import { selectPart } from "../parts/part-manager.js?v=10100";

import {
  findVertexAt,
  selectVertex,
  selectTriangle
} from "../mesh/mesh-editor.js?v=10100";

import {
  beginPaintStroke,
  endPaintStroke,
  fillPartArea
} from "../painting/paint-manager.js?v=10100";

import {
  beginMaskStroke,
  endMaskStroke
} from "../painting/mask-manager.js?v=10100";

import { recordHistory } from "./history-manager.js?v=10100";
import {
  getCanvasPoint,
  screenToPartLocal
} from "./event-coordinates.js?v=10100";

import {
  getWorldTransform,
  inverseTransformPoint
} from "../deformers/deformer-transform.js?v=10100";
import { moveWarpVertex } from "../deformers/warp-deformer.js?v=10100";

import {
  createPartPicker,
  movePartHierarchy,
  isPointInTriangle
} from "./event-part-utils.js?v=10100";

import {
  initializeRotationInteraction
} from "./rotation-interaction.js?v=10100";

import { handlePointerDown } from "./event-pointer-down.js?v=11600";
import { handlePointerMove } from "./event-pointer-move.js?v=11600";
import { handlePointerEnd } from "./event-pointer-end.js?v=10100";
import { createToolManager } from "./event-tool-manager.js?v=10100";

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
    draggingBone: false,
    boneId: null,
    boneJoint: null,
    weightPainting: false,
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
    historyGesture: false,
    pendingBlankPan: null,
    pendingBoneTap: null
  };

  state.canvasInteraction = interaction;
  canvas.style.touchAction = "none";

  function render() {
    renderCanvas(state);
  }

  state.requestRender = render;

  function updateBrushCursor(point) {
    // Stage 4: 手動ウェイトブラシ中もカーソル表示対象にする
    // （実際のブラシ円リングはbone-ui側が描く）。
    let weightBrushActive = false;
    try { weightBrushActive = state.isBoneWeightBrushActive?.() === true; }
    catch { weightBrushActive = false; }
    state.brushCursor = {
      x: point.x,
      y: point.y,
      visible:
        state.activeTool === "brush" ||
        state.activeTool === "mask" ||
        interaction.weightPainting ||
        weightBrushActive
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

    if (event.button !== 0) return;

    // 2本指操作が始まったら、空白ドラッグ候補は破棄する。
    if (interaction.pinching) {
      interaction.pendingBlankPan = null;
      interaction.pendingBoneTap = null;
      return;
    }

    // メッシュ／変形ツールで頂点を掴んでいない場合だけ、
    // 6px以上の空白ドラッグをキャンバス移動として扱う。
    const tool = state.activeTool;
    const isEditTool =
      tool === "mesh" || tool === "deform" || tool === "bone";
    const isEditingVertex =
      interaction.draggingWarp ||
      interaction.draggingBone ||
      interaction.weightPainting ||
      Boolean(state.meshEditor?.dragging);

    if (isEditTool && !isEditingVertex) {
      interaction.pendingBlankPan = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        lastX: event.clientX,
        lastY: event.clientY,
        started: false
      };
    } else {
      interaction.pendingBlankPan = null;
    }
  });

  // capture段階で座標補正と空白パンを処理し、旧ハンドラーの二重処理を防ぐ。
  canvas.addEventListener("pointermove", event => {
    if (interaction.pinching) {
      interaction.pendingBlankPan = null;
      return;
    }

    // Stage 4: 塗り中は空白パンに奪わせない（通常move側で塗りを続ける）。
    if (interaction.weightPainting) {
      interaction.pendingBlankPan = null;
      interaction.pendingBoneTap = null;
      return;
    }

    // 最小修正: 6px以上動いたら配置タップではなくパン。候補を破棄する。
    const boneTap = interaction.pendingBoneTap;
    if (boneTap && boneTap.pointerId === event.pointerId &&
        Math.hypot(event.clientX - boneTap.startX,
                   event.clientY - boneTap.startY) >= 6) {
      interaction.pendingBoneTap = null;
    }

    const pending = interaction.pendingBlankPan;
    if (pending && pending.pointerId === event.pointerId) {
      const totalX = event.clientX - pending.startX;
      const totalY = event.clientY - pending.startY;

      if (!pending.started && Math.hypot(totalX, totalY) < 6) {
        return;
      }

      let deltaX;
      let deltaY;
      if (!pending.started) {
        pending.started = true;
        deltaX = totalX;
        deltaY = totalY;
      } else {
        deltaX = event.clientX - pending.lastX;
        deltaY = event.clientY - pending.lastY;
      }

      pending.lastX = event.clientX;
      pending.lastY = event.clientY;
      state.panX = (state.panX || 0) + deltaX;
      state.panY = (state.panY || 0) + deltaY;

      event.preventDefault();
      event.stopImmediatePropagation();
      render();
      return;
    }

    // partPointToScreenの逆変換を使い、アンカー・ピボット・反転・物理オフセットを含めて
    // 画面座標をパーツローカルへ戻してから、親デフォーマー込みの逆変換を行う。
    if (
      interaction.draggingWarp &&
      interaction.dragging &&
      interaction.pointerId === event.pointerId
    ) {
      const point = getCanvasPoint(event, canvas);
      const deformer = state.deformers?.find(
        item => item.id === interaction.warpDeformerId
      );
      const part = deformer && state.parts.find(
        item => item.id === deformer.partId
      );

      if (deformer?.warp && part) {
        const partLocal = screenToPartLocal(point, part, state);
        const worldTransform = getWorldTransform(state, deformer.id);
        const warpLocal = worldTransform
          ? inverseTransformPoint(partLocal, worldTransform)
          : null;

        if (warpLocal) {
          const moved = moveWarpVertex(
            deformer.warp,
            interaction.warpVertexIndex,
            warpLocal.x,
            warpLocal.y
          );
          if (moved && state.project) state.project.modified = true;
        }
      }

      event.preventDefault();
      event.stopImmediatePropagation();
      render();
    }
  }, true);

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
    // Stage 4: 手動ウェイトはpointerupでのみ確定（Undo1回はbone-ui側）。
    // pointercancel / lostpointercapture / ピンチ中は差分破棄＝無変更。
    // lostpointercaptureがpointerup後に来ても、フラグ済みで二重確定しない。
    if (interaction.weightPainting) {
      interaction.weightPainting = false;
      interaction.pendingBlankPan = null;
      interaction.pendingBoneTap = null;
      try {
        if (event.type === "pointerup" && !interaction.pinching &&
            state.activeTool === "bone") {
          state.finishBoneWeightBrush?.();
        } else {
          state.cancelBoneWeightBrush?.();
        }
      } catch {}
    }

    if (interaction.pendingBlankPan?.pointerId === event.pointerId) {
      interaction.pendingBlankPan = null;
    }

    // 最小修正: 配置タップの確定は pointerup のみ。
    // pointercancel / lostpointercapture / ピンチ中 / 6px以上移動では作らない。
    const boneTap = interaction.pendingBoneTap;
    if (boneTap && boneTap.pointerId === event.pointerId) {
      interaction.pendingBoneTap = null;
      const moved = Math.hypot(
        event.clientX - boneTap.startX,
        event.clientY - boneTap.startY);
      if (event.type === "pointerup" &&
          !interaction.pinching &&
          moved < 6 &&
          state.activeTool === "bone" &&
          state.isBonePlacing?.()) {
        const point = getCanvasPoint(event, canvas);
        const zoom = state.zoom || 1;
        beginHistoryGesture();
        state.handleBonePointerDown?.(
          (point.x - (state.panX || 0)) / zoom,
          (point.y - (state.panY || 0)) / zoom);
        finishHistoryGesture();
        render();
      }
    }

    // グループ移動の終了（履歴は handlePointerEnd 側で確定）
    interaction.draggingMoveGroupId = null;
    interaction.draggingBone = false;
    interaction.boneId = null;
    interaction.boneJoint = null;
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
    if (interaction.painting || interaction.masking ||
        interaction.weightPainting) return;

    if (state.brushCursor) {
      state.brushCursor.visible = false;
    }

    render();
  });

  console.log("Editor events initialized");
}
