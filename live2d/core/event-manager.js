
import { renderCanvas } from "../canvas/canvas-renderer.js";
import { selectPart } from "../parts/part-manager.js";

import {
  findVertexAt,
  selectVertex,
  moveSelectedVertex,
  selectTriangle
} from "../mesh/mesh-editor.js";

import {
  recordHistory
} from "./history-manager.js";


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
    resizeAnchorX: 0,
    resizeAnchorY: 0,
    resizeCorner: -1,
    lastX: 0,
    lastY: 0,
    pointers: new Map(),
    pinching: false,
    pinchStartDistance: 0,
    pinchStartZoom: 1,
    pinchAnchorX: 0,
    pinchAnchorY: 0,
    historyGesture: false
  };

  state.canvasInteraction = interaction;
  canvas.style.touchAction = "none";

  function getDistance(a, b) {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    return Math.hypot(dx, dy);
  }

  function getMidpoint(a, b) {
    return {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2
    };
  }

  // 点が三角形の内側にあるか判定
function isPointInTriangle(px, py, a, b, c) {
  const cross = (p1, p2, p3) =>
    (p2.x - p1.x) * (p3.y - p1.y) -
    (p2.y - p1.y) * (p3.x - p1.x);

  const p = { x: px, y: py };

  const d1 = cross(a, b, p);
  const d2 = cross(b, c, p);
  const d3 = cross(c, a, p);

  const hasNegative =
    d1 < 0 || d2 < 0 || d3 < 0;

  const hasPositive =
    d1 > 0 || d2 > 0 || d3 > 0;

  return !(hasNegative && hasPositive);
}

  
  // 履歴付き編集を開始
  function beginHistoryGesture() {
    if (interaction.historyGesture) return;

    recordHistory(state);
    interaction.historyGesture = true;
  }

  // 履歴付き編集を終了
  function finishHistoryGesture() {
    if (!interaction.historyGesture) return;

    recordHistory(state);
    interaction.historyGesture = false;
  }

  // 親パーツとすべての子孫パーツを移動
  function movePartHierarchy(partId, dx, dy) {
    const visited = new Set();

    function moveRecursive(currentId) {
      if (visited.has(currentId)) return;

      visited.add(currentId);

      const part = state.parts.find(
        item => item.id === currentId
      );

      if (!part) return;

      part.x = (part.x || 0) + dx;
      part.y = (part.y || 0) + dy;

      const children = state.parts.filter(
        item => item.parentId === currentId
      );

      children.forEach(child => {
        moveRecursive(child.id);
      });
    }

    moveRecursive(partId);
  }

  // 操作開始
  canvas.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;

    const rect = canvas.getBoundingClientRect();

    const point = {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top
    };

    interaction.pointers.set(event.pointerId, point);

    canvas.setPointerCapture(event.pointerId);

    // 2本指ズーム
    if (interaction.pointers.size === 2) {
      finishHistoryGesture();
      const points = [...interaction.pointers.values()];
      const midpoint = getMidpoint(points[0], points[1]);
      const distance = getDistance(points[0], points[1]);

      interaction.pinching = true;
      interaction.dragging = false;
      interaction.draggingPart = false;
      interaction.resizingPart = false;
      interaction.pointerId = null;

      interaction.pinchStartDistance = Math.max(distance, 1);
      interaction.pinchStartZoom = state.zoom || 1;

      interaction.pinchAnchorX =
        (midpoint.x - state.panX) / interaction.pinchStartZoom;

      interaction.pinchAnchorY =
        (midpoint.y - state.panY) / interaction.pinchStartZoom;

      return;
    }

    if (interaction.pointers.size > 1) return;

    const x = point.x;
    const y = point.y;
    const zoom = state.zoom || 1;

    // メッシュ編集
    if (
      state.meshEditor?.enabled &&
      state.activeTool === "mesh"
    ) {
      const mesh = state.meshes.find(
        item => item.id === state.meshManager.selectedMeshId
      );

      if (mesh) {
        const part = state.parts.find(
          item => item.id === mesh.partId
        );

        if (part) {
          const localX =
            (x - state.panX) / zoom - part.x;

          const localY =
            (y - state.panY) / zoom - part.y;

          const found = findVertexAt(
            state,
            localX,
            localY,
            20 / zoom
          );

                    // 頂点が見つからなければ三角形を選択
          if (!found) {
            const triangles = mesh.triangles || [];

            for (const triangle of triangles) {
              const [ia, ib, ic] = triangle.vertices;

              const a = mesh.vertices[ia];
              const b = mesh.vertices[ib];
              const c = mesh.vertices[ic];

              if (!a || !b || !c) continue;

              if (
                isPointInTriangle(
                  localX,
                  localY,
                  a,
                  b,
                  c
                )
              ) {
                selectTriangle(state, triangle.id);

                state.meshEditor.selectedVertexIndex = null;

                renderCanvas(state);
                return;
              }
            }

            state.meshEditor.selectedTriangleId = null;
          }

          if (found) {
            // 移動前の状態を保存
            beginHistoryGesture();

            selectVertex(state, found.index);

            state.meshEditor.dragging = true;

            interaction.pointerId = event.pointerId;
            interaction.dragging = true;
            interaction.draggingPart = false;
            interaction.resizingPart = false;
            interaction.lastX = event.clientX;
            interaction.lastY = event.clientY;

            renderCanvas(state);
            return;
          }
        }
      }
    }

    const selectedPart = state.parts.find(
      item => item.id === state.selectedPartId
    );

    let resizeCorner = -1;

    // 選択中パーツの四隅を確認
    if (
      selectedPart &&
      selectedPart.visible &&
      selectedPart.image
    ) {
      const partX =
        (selectedPart.x || 0) * zoom + state.panX;

      const partY =
        (selectedPart.y || 0) * zoom + state.panY;

      const width =
        (selectedPart.width || selectedPart.image.width) * zoom;

      const height =
        (selectedPart.height || selectedPart.image.height) * zoom;

      const corners = [
        [partX, partY],
        [partX + width, partY],
        [partX, partY + height],
        [partX + width, partY + height]
      ];

      for (let i = 0; i < corners.length; i++) {
        const [cx, cy] = corners[i];

        if (
          Math.abs(x - cx) <= 18 &&
          Math.abs(y - cy) <= 18
        ) {
          resizeCorner = i;
          break;
        }
      }

      // サイズ変更
      if (resizeCorner !== -1 && !selectedPart.locked) {
        beginHistoryGesture();

        interaction.pointerId = event.pointerId;
        interaction.dragging = true;
        interaction.draggingPart = true;
        interaction.resizingPart = true;

        const partWidth =
          selectedPart.width || selectedPart.image.width;

        const partHeight =
          selectedPart.height || selectedPart.image.height;

        interaction.resizeAnchorX =
          selectedPart.x +
          (resizeCorner % 2 === 0 ? partWidth : 0);

        interaction.resizeAnchorY =
          selectedPart.y +
          (resizeCorner < 2 ? partHeight : 0);

        interaction.resizeCorner = resizeCorner;
        interaction.lastX = event.clientX;
        interaction.lastY = event.clientY;

        return;
      }
    }

    let hitPart = null;

    // 手前のパーツから調べる
    for (let i = state.parts.length - 1; i >= 0; i--) {
      const part = state.parts[i];

      if (!part.visible || !part.image) continue;

      const partX =
        (part.x || 0) * zoom + state.panX;

      const partY =
        (part.y || 0) * zoom + state.panY;

      const width =
        (part.width || part.image.width) * zoom;

      const height =
        (part.height || part.image.height) * zoom;

      if (
        x >= partX &&
        x <= partX + width &&
        y >= partY &&
        y <= partY + height
      ) {
        hitPart = part;
        break;
      }
    }

    interaction.pointerId = event.pointerId;
    interaction.lastX = event.clientX;
    interaction.lastY = event.clientY;
    interaction.resizingPart = false;

    if (hitPart) {
      selectPart(state, hitPart.id);

      interaction.draggingPart = true;
      interaction.dragging = !hitPart.locked;

      // ロックされていないパーツだけ履歴を開始
      if (!hitPart.locked) {
        beginHistoryGesture();
      }

      state.refreshPartList?.();

      if (typeof state.onPartSelected === "function") {
        state.onPartSelected(hitPart);
      }
    } else {
      interaction.draggingPart = false;
      interaction.dragging = true;
    }

    renderCanvas(state);
  });

  // 操作中
  canvas.addEventListener("pointermove", event => {
    const rect = canvas.getBoundingClientRect();

    // ピンチズーム
    if (interaction.pinching) {
      if (!interaction.pointers.has(event.pointerId)) return;

      interaction.pointers.set(event.pointerId, {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top
      });

      if (interaction.pointers.size < 2) return;

      const points = [...interaction.pointers.values()];
      const midpoint = getMidpoint(points[0], points[1]);
      const distance = getDistance(points[0], points[1]);

      const ratio =
        distance / interaction.pinchStartDistance;

      const newZoom = Math.min(
        8,
        Math.max(0.1, interaction.pinchStartZoom * ratio)
      );

      state.zoom = newZoom;

      state.panX =
        midpoint.x - interaction.pinchAnchorX * newZoom;

      state.panY =
        midpoint.y - interaction.pinchAnchorY * newZoom;

      renderCanvas(state);
      return;
    }

    if (interaction.pointerId !== event.pointerId) return;
    if (!interaction.dragging) return;

    const deltaX = event.clientX - interaction.lastX;
    const deltaY = event.clientY - interaction.lastY;

    interaction.lastX = event.clientX;
    interaction.lastY = event.clientY;

    // メッシュ頂点の移動
    if (
      state.meshEditor?.enabled &&
      state.meshEditor.dragging &&
      state.activeTool === "mesh"
    ) {
      const zoom = state.zoom || 1;

      const localX =
        (event.clientX - rect.left - state.panX) / zoom;

      const localY =
        (event.clientY - rect.top - state.panY) / zoom;

      const mesh = state.meshes.find(
        item => item.id === state.meshManager.selectedMeshId
      );

      const part = mesh && state.parts.find(
        item => item.id === mesh.partId
      );

      if (part) {
        moveSelectedVertex(
          state,
          localX - part.x,
          localY - part.y
        );
      }

      renderCanvas(state);
      return;
    }

    // サイズ変更
    if (interaction.resizingPart) {
      const part = state.parts.find(
        item => item.id === state.selectedPartId
      );

      if (!part || part.locked || !part.image) return;

      const zoom = state.zoom || 1;

      const pointerX =
        (event.clientX - rect.left - state.panX) / zoom;

      const pointerY =
        (event.clientY - rect.top - state.panY) / zoom;

      const anchorX = interaction.resizeAnchorX;
      const anchorY = interaction.resizeAnchorY;

      part.x = Math.min(pointerX, anchorX);
      part.y = Math.min(pointerY, anchorY);

      part.width = Math.max(
        10,
        Math.abs(pointerX - anchorX)
      );

      part.height = Math.max(
        10,
        Math.abs(pointerY - anchorY)
      );

    } else if (interaction.draggingPart) {
      const part = state.parts.find(
        item => item.id === state.selectedPartId
      );

      if (!part || part.locked) return;

      const zoom = state.zoom || 1;

      const moveX = deltaX / zoom;
      const moveY = deltaY / zoom;

      movePartHierarchy(
        part.id,
        moveX,
        moveY
      );

    } else {
      // キャンバス移動
      state.panX = (state.panX || 0) + deltaX;
      state.panY = (state.panY || 0) + deltaY;
    }

    renderCanvas(state);
  });

  // 操作終了
  function stopDragging(event) {
    interaction.pointers.delete(event.pointerId);

    if (interaction.pinching) {
      if (interaction.pointers.size < 2) {
        interaction.pinching = false;
        interaction.pointerId = null;
        interaction.dragging = false;
        interaction.draggingPart = false;
        interaction.resizingPart = false;
      }

      return;
    }

    if (interaction.pointerId !== event.pointerId) return;

    // 編集後の状態を保存
    finishHistoryGesture();

    interaction.dragging = false;
    interaction.draggingPart = false;
    interaction.resizingPart = false;
    interaction.pointerId = null;

    if (state.meshEditor) {
      state.meshEditor.dragging = false;
    }

    state.refreshPartList?.();
    renderCanvas(state);
  }

  canvas.addEventListener("pointerup", stopDragging);
  canvas.addEventListener("pointercancel", stopDragging);
  canvas.addEventListener("lostpointercapture", stopDragging);

  state.requestRender = () => {
    renderCanvas(state);
  };

  console.log("Editor events initialized");
}
