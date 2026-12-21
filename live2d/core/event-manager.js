
import { renderCanvas } from "../canvas/canvas-renderer.js";
import { selectPart } from "../parts/part-manager.js";

import {
  findVertexAt,
  selectVertex,
  moveSelectedVertex,
  selectTriangle
} from "../mesh/mesh-editor.js";

import {
  moveWarpVertex
} from "../deformers/warp-deformer.js";

import {
  beginPaintStroke,
  appendPaintPoint,
  endPaintStroke,
  fillPartArea
} from "../painting/paint-manager.js";

import {
  beginMaskStroke,
  appendMaskPoint,
  endMaskStroke
} from "../painting/mask-manager.js";

import { recordHistory } from "./history-manager.js";
import { candidatesAt, cycleCandidate } from "../ui/part-select.js";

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

  function distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function midpoint(a, b) {
    return {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2
    };
  }

  function getCanvasPoint(event) {
    const rect = canvas.getBoundingClientRect();

    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top
    };
  }

  function getPartSize(part) {
    return {
      width:
        part.width ||
        part.image?.naturalWidth ||
        part.image?.width ||
        0,

      height:
        part.height ||
        part.image?.naturalHeight ||
        part.image?.height ||
        0
    };
  }

  function getPartCenter(part) {
    const { width, height } = getPartSize(part);

    return {
      x: (part.x || 0) + width / 2,
      y: (part.y || 0) + height / 2
    };
  }

  function screenToPartLocal(point, part, zoom) {
    const safeZoom = zoom || 1;

    const worldX =
      (point.x - (state.panX || 0)) / safeZoom;

    const worldY =
      (point.y - (state.panY || 0)) / safeZoom;

    const { width, height } = getPartSize(part);

    const centerX = (part.x || 0) + width / 2;
    const centerY = (part.y || 0) + height / 2;

    const dx = worldX - centerX;
    const dy = worldY - centerY;

    const angle =
      -(part.rotation || 0) * Math.PI / 180;

    const rotatedX =
      dx * Math.cos(angle) -
      dy * Math.sin(angle);

    const rotatedY =
      dx * Math.sin(angle) +
      dy * Math.cos(angle);

    return {
      x:
        rotatedX / (part.scaleX || 1) +
        width / 2,

      y:
        rotatedY / (part.scaleY || 1) +
        height / 2
    };
  }

  function screenToPaintLocal(point, part, zoom) {
    const safeZoom = zoom || 1;

    const worldX =
      (point.x - (state.panX || 0)) / safeZoom;

    const worldY =
      (point.y - (state.panY || 0)) / safeZoom;

    const { width, height } = getPartSize(part);

    const centerX = (part.x || 0) + width / 2;
    const centerY = (part.y || 0) + height / 2;

    const dx = worldX - centerX;
    const dy = worldY - centerY;

    const angle =
      -(
        (part.rotation || 0) +
        (part.physicsRotation || 0)
      ) * Math.PI / 180;

    const rotatedX =
      dx * Math.cos(angle) -
      dy * Math.sin(angle);

    const rotatedY =
      dx * Math.sin(angle) +
      dy * Math.cos(angle);

    return {
      x:
        rotatedX / (part.scaleX || 1) +
        width / 2,

      y:
        rotatedY / (part.scaleY || 1) +
        height / 2
    };
  }

  function isPointInPart(point, part, zoom) {
    const { width, height } = getPartSize(part);

    if (!width || !height) return false;

    const local = screenToPartLocal(
      point,
      part,
      zoom
    );

    return (
      local.x >= 0 &&
      local.x <= width &&
      local.y >= 0 &&
      local.y <= height
    );
  }

  function findPartAt(point, zoom) {
    const candidates = candidatesAt(state, point, zoom, {
      includeLocked: true
    });

    return candidates[0] || null;
  }

  let lastTap = {
    x: -9999,
    y: -9999,
    time: 0
  };

  function pickPartAt(point, zoom, tool) {
    const candidates = candidatesAt(state, point, zoom, {
      includeLocked: tool !== "select"
    });

    if (!candidates.length) return null;

    const now = Date.now();

    const sameSpot =
      Math.hypot(
        point.x - lastTap.x,
        point.y - lastTap.y
      ) <= 28 &&
      now - lastTap.time <= 3000;

    lastTap = {
      x: point.x,
      y: point.y,
      time: now
    };

    if (
      tool === "select" &&
      candidates.length > 1 &&
      sameSpot
    ) {
      const picked = cycleCandidate(
        candidates,
        state.selectedPartId
      );

      state.partSelectToast?.(
        `${picked.part.name || "パーツ"} ${picked.index + 1}/${picked.total}` +
        "（もう一度タップで次のパーツ）"
      );

      return picked.part;
    }

    if (
      tool === "select" &&
      candidates.length > 1
    ) {
      state.partSelectToast?.(
        `${candidates[0].name || "パーツ"} 1/${candidates.length}` +
        "（もう一度タップで奥のパーツ）"
      );
    }

    return candidates[0];
  }

  function movePartHierarchy(partId, dx, dy) {
    const visited = new Set();

    function moveRecursive(id) {
      if (visited.has(id)) return;

      visited.add(id);

      const part = state.parts.find(
        item => item.id === id
      );

      if (!part) return;

      part.x = (part.x || 0) + dx;
      part.y = (part.y || 0) + dy;

      state.deformers
        ?.filter(deformer => deformer.partId === id)
        .forEach(deformer => {
          deformer.x = (deformer.x || 0) + dx;
          deformer.y = (deformer.y || 0) + dy;
        });

      if (!state.soloLock) {
        state.parts
          .filter(item => item.parentId === id)
          .forEach(child => {
            moveRecursive(child.id);
          });
      }
    }

    moveRecursive(partId);
  }

  function isPointInTriangle(px, py, a, b, c) {
    const cross = (p1, p2, p3) =>
      (p2.x - p1.x) * (p3.y - p1.y) -
      (p2.y - p1.y) * (p3.x - p1.x);

    const point = {
      x: px,
      y: py
    };

    const d1 = cross(a, b, point);
    const d2 = cross(b, c, point);
    const d3 = cross(c, a, point);

    const negative =
      d1 < 0 || d2 < 0 || d3 < 0;

    const positive =
      d1 > 0 || d2 > 0 || d3 > 0;

    return !(negative && positive);
  }

  function selectTool(tool) {
    if (interaction.painting) {
      finishPainting();
    }

    if (interaction.masking) {
      finishMasking();
    }

    finishHistoryGesture();

    state.activeTool = tool;

    document
      .querySelectorAll(".tool-button")
      .forEach(button => {
        button.classList.toggle(
          "active",
          button.dataset.tool === tool
        );
      });

    if (
      tool !== "mesh" &&
      tool !== "deform" &&
      state.meshEditor
    ) {
      state.meshEditor.dragging = false;
    }

    state.refreshPaintUI?.();
    render();
  }

  document
    .querySelectorAll(".tool-button")
    .forEach(button => {
      button.addEventListener("click", () => {
        const tool = button.dataset.tool;

        if (!tool) return;

        selectTool(tool);
      });
    });

  canvas.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;

    const point = getCanvasPoint(event);

    updateBrushCursor(point);
    render();

    interaction.pointers.set(
      event.pointerId,
      point
    );

    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {}

    // 2本指ズーム
    if (interaction.pointers.size === 2) {
      finishPainting();
      finishMasking();
      finishHistoryGesture();

      interaction.draggingWarp = false;
      interaction.warpDeformerId = null;
      interaction.warpVertexIndex = null;

      if (state.meshEditor) {
        state.meshEditor.dragging = false;
      }

      const points = [
        ...interaction.pointers.values()
      ];

      const middle = midpoint(
        points[0],
        points[1]
      );

      interaction.pinching = true;
      interaction.dragging = false;
      interaction.draggingPart = false;
      interaction.resizingPart = false;
      interaction.rotatingPart = false;
      interaction.pointerId = null;

      interaction.pinchStartDistance = Math.max(
        distance(points[0], points[1]),
        1
      );

      interaction.pinchStartZoom =
        state.zoom || 1;

      interaction.pinchAnchorX =
        (middle.x - (state.panX || 0)) /
        interaction.pinchStartZoom;

      interaction.pinchAnchorY =
        (middle.y - (state.panY || 0)) /
        interaction.pinchStartZoom;

      return;
    }

    if (interaction.pointers.size > 1) return;

    const zoom = state.zoom || 1;

    const activeButton = document.querySelector(
      ".tool-button.active"
    );

    const brushButton = document.querySelector(
      '.tool-button[data-tool="brush"]'
    );

    const tool =
      state.activeTool === "brush" ||
      brushButton?.classList.contains("active")
        ? "brush"
        : activeButton?.dataset.tool ||
          state.activeTool ||
          "select";

    state.activeTool = tool;

    interaction.pointerId = event.pointerId;
    interaction.lastX = event.clientX;
    interaction.lastY = event.clientY;

    // バケツ塗りつぶし
    if (tool === "fill") {
      event.preventDefault();

      const part = state.parts.find(
        item => item.id === state.selectedPartId
      );

      if (
        !part ||
        !part.visible ||
        part.locked ||
        !part.image
      ) {
        interaction.pointerId = null;
        interaction.dragging = false;
        return;
      }

      const local = screenToPaintLocal(
        point,
        part,
        zoom
      );

      const size = getPartSize(part);

      if (
        local.x < 0 ||
        local.y < 0 ||
        local.x >= size.width ||
        local.y >= size.height
      ) {
        interaction.pointerId = null;
        interaction.dragging = false;
        return;
      }

      fillPartArea(
        state,
        part.id,
        local,
        state.fillTolerance ?? 32
      );

      interaction.pointerId = null;
      interaction.dragging = false;

      state.refreshPaintUI?.();
      render();
      return;
    }

    // マスク専用処理
    if (tool === "mask") {
      event.preventDefault();

      const part = state.parts.find(
        item => item.id === state.selectedPartId
      );

      if (
        !part ||
        !part.visible ||
        part.locked ||
        !part.image
      ) {
        interaction.pointerId = null;
        interaction.dragging = false;
        return;
      }

      const local = screenToPaintLocal(
        point,
        part,
        zoom
      );

      const size = getPartSize(part);

      if (
        local.x < 0 ||
        local.y < 0 ||
        local.x > size.width ||
        local.y > size.height
      ) {
        interaction.pointerId = null;
        interaction.dragging = false;
        return;
      }

      const started = beginMaskStroke(
        state,
        part.id,
        local
      );

      if (started) {
        interaction.masking = true;
        interaction.maskPartId = part.id;
        interaction.dragging = true;
      } else {
        interaction.pointerId = null;
        interaction.dragging = false;
      }

      render();
      return;
    }

    // ブラシ専用処理
    if (tool === "brush") {
      event.preventDefault();

      const part = state.parts.find(
        item => item.id === state.selectedPartId
      );

      if (
        !part ||
        !part.visible ||
        part.locked ||
        !part.image
      ) {
        interaction.pointerId = null;
        interaction.dragging = false;
        return;
      }

      const local = screenToPaintLocal(
        point,
        part,
        zoom
      );

      const size = getPartSize(part);

      if (
        local.x < 0 ||
        local.y < 0 ||
        local.x > size.width ||
        local.y > size.height
      ) {
        interaction.pointerId = null;
        interaction.dragging = false;
        return;
      }

      const started = beginPaintStroke(
        state,
        part.id,
        {
          ...local,
          pressure: event.pressure > 0 ? event.pressure : 1
        }
      );

      if (started) {
        interaction.painting = true;
        interaction.paintPartId = part.id;
        interaction.dragging = true;
      } else {
        interaction.pointerId = null;
        interaction.dragging = false;
      }

      render();
      return;
    }

    // デフォーマ頂点選択
    if (tool === "deform") {
      const deformer = state.deformers?.find(
        item =>
          item.id === state.deformerManager?.selectedDeformerId
      );

      const part = deformer && state.parts.find(
        item => item.id === deformer.partId
      );

      if (
        !deformer ||
        !part ||
        (state.soloLock && part.id !== state.selectedPartId) ||
        !part.visible ||
        !deformer.visible ||
        deformer.locked ||
        part.locked ||
        !deformer.warp
      ) {
        interaction.pointerId = null;
        return;
      }

      const local = screenToPartLocal(
        point,
        part,
        zoom
      );

      const offsetX = deformer.x - part.x;
      const offsetY = deformer.y - part.y;

      let nearestIndex = -1;
      let nearestDistance = 18 / zoom;

      for (
        let i = 0;
        i < deformer.warp.vertices.length;
        i++
      ) {
        const vertex = deformer.warp.vertices[i];

        if (!vertex || vertex.locked) continue;

        const currentDistance = Math.hypot(
          local.x - (offsetX + vertex.x),
          local.y - (offsetY + vertex.y)
        );

        if (currentDistance < nearestDistance) {
          nearestDistance = currentDistance;
          nearestIndex = i;
        }
      }

      if (nearestIndex === -1) {
        interaction.pointerId = null;
        return;
      }

      beginHistoryGesture();

      interaction.draggingWarp = true;
      interaction.warpDeformerId = deformer.id;
      interaction.warpVertexIndex = nearestIndex;
      interaction.dragging = true;

      render();
      return;
    }

    // メッシュ編集
    if (
      tool === "mesh" &&
      state.meshEditor?.enabled
    ) {
      const mesh = state.meshes?.find(
        item =>
          item.id === state.meshManager?.selectedMeshId
      );

      const part = mesh && state.parts.find(
        item => item.id === mesh.partId
      );

      if (
        mesh &&
        part &&
        state.soloLock &&
        part.id !== state.selectedPartId
      ) {
        state.soloLockToast?.(
          "🔒 選択中パーツのメッシュだけ編集できます"
        );

        interaction.pointerId = null;
        return;
      }

      if (mesh && part) {
        const local = screenToPartLocal(
          point,
          part,
          zoom
        );

        const found = findVertexAt(
          state,
          local.x,
          local.y,
          22 / zoom
        );

        if (found) {
          beginHistoryGesture();

          selectVertex(state, found.index);

          state.meshEditor.dragging = true;
          interaction.dragging = true;

          render();
          return;
        }

        for (const triangle of mesh.triangles || []) {
          const [ia, ib, ic] = triangle.vertices;

          const a = mesh.vertices[ia];
          const b = mesh.vertices[ib];
          const c = mesh.vertices[ic];

          if (!a || !b || !c) continue;

          if (
            isPointInTriangle(
              local.x,
              local.y,
              a,
              b,
              c
            )
          ) {
            selectTriangle(state, triangle.id);

            state.meshEditor.selectedVertexIndex = null;

            render();
            return;
          }
        }

        state.meshEditor.selectedTriangleId = null;
        state.meshEditor.selectedVertexIndex = null;

        render();
        return;
      }
    }

    const selectedPart = state.parts.find(
      item => item.id === state.selectedPartId
    );

    // 選択ツールの四隅ハンドル
    if (
      tool === "select" &&
      selectedPart &&
      selectedPart.visible &&
      selectedPart.image &&
      !selectedPart.locked
    ) {
      const { width, height } =
        getPartSize(selectedPart);

      const center = getPartCenter(selectedPart);

      const angle =
        (selectedPart.rotation || 0) *
        Math.PI / 180;

      const corners = [
        [-width / 2, -height / 2],
        [width / 2, -height / 2],
        [-width / 2, height / 2],
        [width / 2, height / 2]
      ];

      const handleIndex = corners.findIndex(
        ([cx, cy]) => {
          const rx =
            cx * Math.cos(angle) -
            cy * Math.sin(angle);

          const ry =
            cx * Math.sin(angle) +
            cy * Math.cos(angle);

          const hx =
            (center.x + rx) * zoom +
            (state.panX || 0);

          const hy =
            (center.y + ry) * zoom +
            (state.panY || 0);

          return (
            Math.abs(point.x - hx) <= 18 &&
            Math.abs(point.y - hy) <= 18
          );
        }
      );

      if (handleIndex !== -1) {
        beginHistoryGesture();

        const opposite = [
          3, 2, 1, 0
        ][handleIndex];

        const anchor = corners[opposite];

        const rotatedX =
          anchor[0] * Math.cos(angle) -
          anchor[1] * Math.sin(angle);

        const rotatedY =
          anchor[0] * Math.sin(angle) +
          anchor[1] * Math.cos(angle);

        interaction.resizeAnchorX =
          center.x + rotatedX;

        interaction.resizeAnchorY =
          center.y + rotatedY;

        interaction.resizingPart = true;
        interaction.dragging = true;

        return;
      }
    }

    const hitPart = pickPartAt(
      point,
      zoom,
      tool
    );

    if (hitPart) {
      const wasSelected =
        hitPart.id === state.selectedPartId;

      selectPart(state, hitPart.id);

      state.refreshPartList?.();
      state.onPartSelected?.(hitPart);
      state.refreshPaintUI?.();

      if (tool === "select") {
        interaction.dragging = false;
        render();
        return;
      }

      if (hitPart.locked) {
        interaction.dragging = false;
        render();
        return;
      }

      if (state.soloLock && !wasSelected) {
        interaction.dragging = false;

        state.soloLockToast?.(
          `「${hitPart.name || "パーツ"}」を選択しました。もう一度ドラッグで動きます`
        );

        render();
        return;
      }

      // パーツ移動
      if (tool === "move") {
        beginHistoryGesture();

        interaction.dragging = true;
        interaction.draggingPart = true;

        render();
        return;
      }

      // パーツ回転
      if (tool === "rotate") {
        beginHistoryGesture();

        const center = getPartCenter(hitPart);

        const worldX =
          (point.x - (state.panX || 0)) / zoom;

        const worldY =
          (point.y - (state.panY || 0)) / zoom;

        interaction.rotateStartAngle = Math.atan2(
          worldY - center.y,
          worldX - center.x
        );

        interaction.rotateStartValue =
          hitPart.rotation || 0;

        interaction.rotatingPart = true;
        interaction.dragging = true;

        render();
        return;
      }

      render();
      return;
    }

    // 空白部分はキャンバス移動
    interaction.dragging = true;
    interaction.draggingPart = false;
    interaction.resizingPart = false;
    interaction.rotatingPart = false;
  });

  canvas.addEventListener("pointermove", event => {
    const point = getCanvasPoint(event);

    updateBrushCursor(point);

    if (
      (
        state.activeTool === "brush" ||
        state.activeTool === "mask"
      ) &&
      !interaction.dragging
    ) {
      render();
    }

    // ピンチズーム
    if (interaction.pinching) {
      if (!interaction.pointers.has(event.pointerId)) {
        return;
      }

      interaction.pointers.set(
        event.pointerId,
        point
      );

      if (interaction.pointers.size < 2) return;

      const points = [
        ...interaction.pointers.values()
      ];

      const middle = midpoint(
        points[0],
        points[1]
      );

      const ratio =
        distance(points[0], points[1]) /
        interaction.pinchStartDistance;

      const newZoom = Math.min(
        8,
        Math.max(
          0.1,
          interaction.pinchStartZoom * ratio
        )
      );

      state.zoom = newZoom;

      state.panX =
        middle.x -
        interaction.pinchAnchorX * newZoom;

      state.panY =
        middle.y -
        interaction.pinchAnchorY * newZoom;

      render();
      return;
    }

    if (interaction.pointerId !== event.pointerId) {
      return;
    }

    if (!interaction.dragging) return;

    const deltaX =
      event.clientX - interaction.lastX;

    const deltaY =
      event.clientY - interaction.lastY;

    interaction.lastX = event.clientX;
    interaction.lastY = event.clientY;

    const zoom = state.zoom || 1;

    // ブラシ描画
    if (interaction.painting) {
      const part = state.parts.find(
        item => item.id === interaction.paintPartId
      );

      if (part) {
        const local = screenToPaintLocal(
          point,
          part,
          zoom
        );

        appendPaintPoint(state, {
          ...local,
          pressure: event.pressure > 0 ? event.pressure : 1
        });
      }

      return;
    }

    // マスク描画
    if (interaction.masking) {
      const part = state.parts.find(
        item => item.id === interaction.maskPartId
      );

      if (part) {
        const local = screenToPaintLocal(
          point,
          part,
          zoom
        );

        appendMaskPoint(state, local);
      }

      return;
    }

    // デフォーマ頂点移動
    if (interaction.draggingWarp) {
      const deformer = state.deformers?.find(
        item => item.id === interaction.warpDeformerId
      );

      const part = deformer && state.parts.find(
        item => item.id === deformer.partId
      );

      if (deformer && part && deformer.warp) {
        const local = screenToPartLocal(
          point,
          part,
          zoom
        );

        moveWarpVertex(
          deformer.warp,
          interaction.warpVertexIndex,
          local.x - (deformer.x - part.x),
          local.y - (deformer.y - part.y)
        );

        state.project.modified = true;
      }

      render();
      return;
    }

    // メッシュ頂点移動
    if (
      state.meshEditor?.enabled &&
      state.meshEditor.dragging &&
      state.activeTool === "mesh"
    ) {
      const mesh = state.meshes?.find(
        item =>
          item.id === state.meshManager?.selectedMeshId
      );

      const part = mesh && state.parts.find(
        item => item.id === mesh.partId
      );

      if (part) {
        const local = screenToPartLocal(
          point,
          part,
          zoom
        );

        moveSelectedVertex(
          state,
          local.x,
          local.y
        );
      }

      render();
      return;
    }

    // パーツサイズ変更
    if (interaction.resizingPart) {
      const part = state.parts.find(
        item => item.id === state.selectedPartId
      );

      if (!part || part.locked || !part.image) {
        return;
      }

      const pointerX =
        (point.x - (state.panX || 0)) / zoom;

      const pointerY =
        (point.y - (state.panY || 0)) / zoom;

      part.x = Math.min(
        pointerX,
        interaction.resizeAnchorX
      );

      part.y = Math.min(
        pointerY,
        interaction.resizeAnchorY
      );

      part.width = Math.max(
        10,
        Math.abs(
          pointerX - interaction.resizeAnchorX
        )
      );

      part.height = Math.max(
        10,
        Math.abs(
          pointerY - interaction.resizeAnchorY
        )
      );

      render();
      return;
    }

    // パーツ回転
    if (interaction.rotatingPart) {
      const part = state.parts.find(
        item => item.id === state.selectedPartId
      );

      if (!part || part.locked) return;

      const center = getPartCenter(part);

      const worldX =
        (point.x - (state.panX || 0)) / zoom;

      const worldY =
        (point.y - (state.panY || 0)) / zoom;

      const currentAngle = Math.atan2(
        worldY - center.y,
        worldX - center.x
      );

      const difference =
        (currentAngle - interaction.rotateStartAngle) *
        180 / Math.PI;

      part.rotation =
        interaction.rotateStartValue + difference;

      render();
      return;
    }

    // パーツ移動
    if (interaction.draggingPart) {
      const part = state.parts.find(
        item => item.id === state.selectedPartId
      );

      if (!part || part.locked) return;

      movePartHierarchy(
        part.id,
        deltaX / zoom,
        deltaY / zoom
      );

      render();
      return;
    }

    // キャンバス移動
    state.panX =
      (state.panX || 0) + deltaX;

    state.panY =
      (state.panY || 0) + deltaY;

    render();
  });

  function stopDragging(event) {
    interaction.pointers.delete(event.pointerId);

    if (interaction.pinching) {
      if (interaction.pointers.size < 2) {
        interaction.pinching = false;
        interaction.pointerId = null;
        interaction.dragging = false;
      }

      return;
    }

    if (interaction.pointerId !== event.pointerId) {
      return;
    }

    finishPainting();
    finishMasking();
    finishHistoryGesture();

    interaction.dragging = false;
    interaction.draggingPart = false;
    interaction.resizingPart = false;
    interaction.rotatingPart = false;

    interaction.draggingWarp = false;
    interaction.warpDeformerId = null;
    interaction.warpVertexIndex = null;

    interaction.pointerId = null;

    if (state.meshEditor) {
      state.meshEditor.dragging = false;
    }

    state.refreshPartList?.();
    state.refreshDeformerList?.();
    state.refreshPaintUI?.();

    render();
  }

  canvas.addEventListener("pointerup", stopDragging);
  canvas.addEventListener("pointercancel", stopDragging);
  canvas.addEventListener("lostpointercapture", stopDragging);

  canvas.addEventListener("pointerleave", () => {
    if (interaction.painting || interaction.masking) return;

    if (state.brushCursor) {
      state.brushCursor.visible = false;
    }

    render();
  });

  state.requestRender = render;

  console.log("Editor events initialized");
}
