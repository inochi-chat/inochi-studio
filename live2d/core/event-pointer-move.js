
import {
  getCanvasPoint,
  getPartCenter,
  screenToPaintLocal,
  distance,
  midpoint
} from "./event-coordinates.js?v=10100";

import {
  moveWarpVertexFromScreen
} from "./event-deformer.js?v=10100";

import {
  getOriginalPartPointFromDeformed
} from "../deformers/deformed-geometry.js?v=10100";

import {
  moveSelectedVertex
} from "../mesh/mesh-editor.js?v=10100";

import {
  appendPaintPoint
} from "../painting/paint-manager.js?v=10100";

import {
  appendMaskPoint
} from "../painting/mask-manager.js?v=10100";

// ?v=9000: グループ移動（メンバー全員に同じ差分。🔒は動かない）
import {
  moveMoveGroupBy
} from "../parts/part-move-groups.js?v=10100";

export function handlePointerMove(
  event,
  {
    state,
    canvas,
    interaction,
    updateBrushCursor,
    movePartHierarchy,
    render
  }
) {
  const point = getCanvasPoint(event, canvas);

  updateBrushCursor(point);

  // ブラシ・マスクのカーソル表示
  if (
    (
      state.activeTool === "brush" ||
      state.activeTool === "mask" ||
      interaction.weightPainting
    ) &&
    !interaction.dragging
  ) {
    render();
  }

  // 2本指ズーム
  if (interaction.pinching) {
    if (!interaction.pointers.has(event.pointerId)) {
      return;
    }

    interaction.pointers.set(event.pointerId, point);

    if (interaction.pointers.size < 2) return;

    const points = [...interaction.pointers.values()];
    const middle = midpoint(points[0], points[1]);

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
        state
      );

      appendPaintPoint(state, {
        ...local,
        pressure: event.pointerType === "pen" && event.pressure > 0
          ? event.pressure
          : 1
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
        state
      );

      appendMaskPoint(state, local);
    }

    return;
  }

  // Stage 4: 手動ウェイトブラシ（差分更新のみ、確定はpointerup）
  if (interaction.weightPainting) {
    if (state.activeTool !== "bone") {
      // ツール切替後はストロークを破棄して残さない。
      interaction.weightPainting = false;
      try { state.cancelBoneWeightBrush?.(); } catch {}
      render();
      return;
    }
    const worldX = (point.x - (state.panX || 0)) / zoom;
    const worldY = (point.y - (state.panY || 0)) / zoom;
    try {
      state.moveBoneWeightBrush?.({
        screenX: point.x, screenY: point.y, worldX, worldY
      });
    } catch {}
    render();
    return;
  }

  // ボーン Stage 1: 関節ドラッグ
  if (interaction.draggingBone) {
    const worldX = (point.x - (state.panX || 0)) / zoom;
    const worldY = (point.y - (state.panY || 0)) / zoom;
    state.handleBoneDrag?.(
      interaction.boneId, interaction.boneJoint, worldX, worldY);
    render();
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
      moveWarpVertexFromScreen(
        state,
        deformer,
        part,
        interaction.warpVertexIndex,
        point
      );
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
      const paintLocal = screenToPaintLocal(
        point,
        part,
        state
      );

      const local = getOriginalPartPointFromDeformed(
        state,
        part,
        paintLocal
      );

      if (local) {
        const ed = state.meshEditor;
        const last = interaction.meshLastLocal;
        if (last && mesh) {
          const dx = local.x - last.x, dy = local.y - last.y;
          if (ed.brushMode) {
            const r = ed.brushRadius || 60;
            for (const v of mesh.vertices || []) {
              if (v.locked) continue;
              const d = Math.hypot(v.x - local.x, v.y - local.y);
              if (d < r) { const f = (1 - d / r) ** 2; v.x += dx * f; v.y += dy * f; }
            }
          } else {
            const idxs = ed.selectedVertexIndices?.length
              ? ed.selectedVertexIndices
              : [ed.selectedVertexIndex];
            for (const i of idxs) {
              const v = mesh.vertices?.[i];
              if (v && !v.locked) { v.x += dx; v.y += dy; }
            }
          }
          interaction.meshLastLocal = { x: local.x, y: local.y };
        } else {
          moveSelectedVertex(state, local.x, local.y);
          interaction.meshLastLocal = { x: local.x, y: local.y };
        }
      }
    }

    render();
    return;
  }

  // グループ移動 (?v=9000)
  if (interaction.draggingMoveGroupId) {
    moveMoveGroupBy(
      state,
      interaction.draggingMoveGroupId,
      deltaX / zoom,
      deltaY / zoom
    );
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
}
