
import {
  getPartSize,
  partPointToScreen,
  getWarpDeformer,
  shouldShowMeshPoints
} from "./render-utils.js?v=10100";

import {
  getWorldTransform,
  transformPoint
} from "../deformers/deformer-transform.js?v=10100";

import {
  getDeformedMeshVertices
} from "../deformers/deformed-geometry.js?v=10100";

// ?v=8900: 複数選択の土台
import {
  isMultiSelectMode,
  getMultiSelectedIds
} from "../parts/part-multiselect.js?v=10100";

// ?v=9000: 選択中グループのメンバー枠
import {
  getSelectedMoveGroup,
  getMoveGroupCenter
} from "../parts/part-move-groups.js?v=10100";

// ========================================
// メッシュ点の表示
// ========================================

export function drawMeshes(state, context) {
  if (!state.meshes) return;
  if (!shouldShowMeshPoints(state)) return;

  context.save();

  for (const mesh of state.meshes) {
    if (mesh.visible === false) continue;

    const part = state.parts.find(
      item => item.id === mesh.partId
    );

    if (!part || !part.visible || !part.image) continue;
    if (state.selectedPartId && part.id !== state.selectedPartId) continue;
    if (!state.selectedPartId) continue;

    let vertices = mesh.vertices || [];

    const deformer = getWarpDeformer(state, part.id);

    if (deformer) {
      vertices = getDeformedMeshVertices(
        state,
        part,
        mesh,
        deformer
      );
    }

    const triangles = mesh.triangles || [];

    context.strokeStyle = "rgba(68,229,255,0.35)";
    context.lineWidth = 1;
    context.beginPath();

    for (const triangle of triangles) {
      const indices = triangle.vertices;
      if (!indices || indices.length !== 3) continue;

      const a = vertices[indices[0]];
      const b = vertices[indices[1]];
      const c = vertices[indices[2]];

      if (!a || !b || !c) continue;

      const pa = partPointToScreen(state, part, a.x, a.y);
      const pb = partPointToScreen(state, part, b.x, b.y);
      const pc = partPointToScreen(state, part, c.x, c.y);

      context.moveTo(pa.x, pa.y);
      context.lineTo(pb.x, pb.y);
      context.lineTo(pc.x, pc.y);
      context.closePath();
    }

    context.stroke();

    const selectedSet = new Set(state.meshEditor?.selectedVertexIndices || []);
    if (state.meshEditor?.selectedVertexIndex != null) selectedSet.add(state.meshEditor.selectedVertexIndex);
    vertices.forEach((vertex, vi) => {
      if (!vertex) return;

      const point = partPointToScreen(
        state,
        part,
        vertex.x,
        vertex.y
      );

      const sel = selectedSet.has(vi);
      context.beginPath();
      context.arc(point.x, point.y, sel ? 6 : 3.2, 0, Math.PI * 2);
      context.fillStyle = sel ? "#ff4d8d" : "rgba(255,255,255,0.9)";
      context.fill();
      context.strokeStyle = sel ? "#fff" : "rgba(139,92,246,0.8)";
      context.lineWidth = sel ? 2 : 1;
      context.stroke();
    });
  }

  context.restore();
}

// ========================================
// 選択表示
// ========================================

export function drawSelection(state, context) {
  // マスクツール中は選択枠を表示しない
  if (state.activeTool === "mask") return;

  // ?v=8900: 複数選択モードでは、入っているパーツ全部に
  // ピンクの実線枠＋✓を描く（単一選択の紫の破線は下で従来どおり）
  if (isMultiSelectMode(state)) {
    for (const id of getMultiSelectedIds(state)) {
      const multiPart = state.parts.find(item => item.id === id);
      if (!multiPart || !multiPart.image) continue;

      const size = getPartSize(multiPart);
      const corners = [
        partPointToScreen(state, multiPart, 0, 0),
        partPointToScreen(state, multiPart, size.width, 0),
        partPointToScreen(state, multiPart, size.width, size.height),
        partPointToScreen(state, multiPart, 0, size.height)
      ];

      context.save();
      context.strokeStyle = "#ff5fd2";
      context.lineWidth = 3;
      context.setLineDash([]);
      context.beginPath();
      context.moveTo(corners[0].x, corners[0].y);
      for (let i = 1; i < corners.length; i++) {
        context.lineTo(corners[i].x, corners[i].y);
      }
      context.closePath();
      context.stroke();

      const badgeX = Math.max(11, corners[0].x);
      const badgeY = Math.max(11, corners[0].y);
      context.fillStyle = "#ff5fd2";
      context.beginPath();
      context.arc(badgeX, badgeY, 11, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = "#ffffff";
      context.font = "bold 13px sans-serif";
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText("✓", badgeX, badgeY + 1);
      context.restore();
    }
  }

  // ?v=9000: 選択中グループはメンバー全部に水色枠＋名前。
  // 非表示グループは破線で示す（ドラッグでは動かせない）。
  const moveGroup = getSelectedMoveGroup(state);
  if (moveGroup) {
    let minX = Infinity, minY = Infinity;
    for (const id of moveGroup.memberIds) {
      const member = state.parts.find(item => item.id === id);
      if (!member || !member.image) continue;
      const size = getPartSize(member);
      const corners = [
        partPointToScreen(state, member, 0, 0),
        partPointToScreen(state, member, size.width, 0),
        partPointToScreen(state, member, size.width, size.height),
        partPointToScreen(state, member, 0, size.height)
      ];
      for (const corner of corners) {
        minX = Math.min(minX, corner.x);
        minY = Math.min(minY, corner.y);
      }
      context.save();
      context.strokeStyle = "#00b8c9";
      context.lineWidth = 3;
      context.setLineDash(
        moveGroup.visible === false ? [8, 6] : []);
      context.beginPath();
      context.moveTo(corners[0].x, corners[0].y);
      for (let i = 1; i < corners.length; i++) {
        context.lineTo(corners[i].x, corners[i].y);
      }
      context.closePath();
      context.stroke();
      context.restore();
    }
    // ?v=9100: 大きさ・回転の基準になるグループ中心マーカー
    const groupCenter = getMoveGroupCenter(state, moveGroup.id);
    if (groupCenter) {
      const zoom = state.zoom || 1;
      const cx = groupCenter.x * zoom + (state.panX || 0);
      const cy = groupCenter.y * zoom + (state.panY || 0);
      context.save();
      context.strokeStyle = "#00b8c9";
      context.lineWidth = 2;
      context.beginPath();
      context.arc(cx, cy, 9, 0, Math.PI * 2);
      context.moveTo(cx - 14, cy);
      context.lineTo(cx + 14, cy);
      context.moveTo(cx, cy - 14);
      context.lineTo(cx, cy + 14);
      context.stroke();
      context.restore();
    }
    if (Number.isFinite(minX)) {
      const label =
        `🧩 ${moveGroup.name}（${moveGroup.memberIds.length}個）`
        + (moveGroup.visible === false ? " 非表示" : "");
      context.save();
      context.font = "bold 12px sans-serif";
      const w = context.measureText(label).width + 12;
      const lx = Math.max(2, minX);
      const ly = Math.max(2, minY - 22);
      context.fillStyle = "rgba(0, 140, 160, 0.9)";
      context.beginPath();
      context.roundRect(lx, ly, w, 18, 9);
      context.fill();
      context.fillStyle = "#ffffff";
      context.fillText(label, lx + 6, ly + 13);
      context.restore();
    }
  }

  const part = state.parts.find(
    item => item.id === state.selectedPartId
  );

  if (!part || !part.image) return;

  const { width, height } = getPartSize(part);

  const points = [
    partPointToScreen(state, part, 0, 0),
    partPointToScreen(state, part, width, 0),
    partPointToScreen(state, part, width, height),
    partPointToScreen(state, part, 0, height)
  ];

  context.save();
  context.strokeStyle = "#a78bfa";
  context.lineWidth = 2;
  context.setLineDash([6, 4]);
  context.beginPath();
  context.moveTo(points[0].x, points[0].y);

  for (let i = 1; i < points.length; i++) {
    context.lineTo(points[i].x, points[i].y);
  }

  context.closePath();
  context.stroke();

  const label = part.name || "";

  if (label) {
    context.font = "12px sans-serif";

    const w = context.measureText(label).width + 12;
    const lx = Math.max(2, points[0].x);
    const ly = Math.max(2, points[0].y - 22);

    context.fillStyle = "rgba(88, 60, 180, 0.85)";
    context.beginPath();
    context.roundRect(lx, ly, w, 18, 9);
    context.fill();

    context.fillStyle = "#ffffff";
    context.fillText(label, lx + 6, ly + 13);
  }

  context.restore();
}

// ========================================
// リサイズハンドル
// ========================================

export function drawResizeHandles(state, context) {
  // マスクツール中はリサイズハンドルを表示しない
  if (state.activeTool === "mask") return;

  const part = state.parts.find(
    item => item.id === state.selectedPartId
  );

  if (!part || !part.image) return;

  const { width, height } = getPartSize(part);
  const handleSize = 12;

  const points = [
    partPointToScreen(state, part, 0, 0),
    partPointToScreen(state, part, width, 0),
    partPointToScreen(state, part, 0, height),
    partPointToScreen(state, part, width, height)
  ];

  context.save();
  context.fillStyle = "#ffffff";
  context.strokeStyle = "#8b5cf6";
  context.lineWidth = 2;

  for (const point of points) {
    context.beginPath();
    context.rect(
      point.x - handleSize / 2,
      point.y - handleSize / 2,
      handleSize,
      handleSize
    );

    context.fill();
    context.stroke();
  }

  context.restore();
}

// ========================================
// ワープデフォーマー表示
// ========================================

export function drawDeformers(state, context) {
  // deformツールではオレンジ格子だけ (meshでは出さない)
  if (state.meshPointsMode === "never") return;
  if (state.meshPointsMode !== "always" && state.activeTool !== "deform") return;

  const deformers = state.deformers || [];
  const selectedId = state.deformerManager?.selectedDeformerId;

  for (const deformer of deformers) {
    if (deformer.visible === false || !deformer.warp) continue;
    if (deformer.id !== selectedId) continue;

    const part = state.parts?.find(
      item => item.id === deformer.partId
    );

    if (!part || !part.visible) continue;

    const warp = deformer.warp;
    const columns = warp.columns;
    const rows = warp.rows;

    if (
      !Number.isInteger(columns) ||
      !Number.isInteger(rows) ||
      columns < 1 ||
      rows < 1 ||
      !Array.isArray(warp.vertices)
    ) {
      continue;
    }

    if (
      warp.vertices.length !==
      (columns + 1) * (rows + 1)
    ) {
      continue;
    }

    const worldTransform = getWorldTransform(
      state,
      deformer.id
    );

    if (!worldTransform) continue;

    const toScreen = vertex => {
      if (!vertex) return null;

      const worldPoint = transformPoint(
        {
          x: vertex.x,
          y: vertex.y
        },
        worldTransform
      );

      if (!worldPoint) return null;

      return partPointToScreen(
        state,
        part,
        worldPoint.x - (part.x || 0),
        worldPoint.y - (part.y || 0)
      );
    };

    context.save();
    context.strokeStyle = "#ffb347";
    context.lineWidth = 2;

    for (let row = 0; row <= rows; row++) {
      context.beginPath();

      let started = false;

      for (let column = 0; column <= columns; column++) {
        const index = row * (columns + 1) + column;
        const vertex = warp.vertices[index];

        if (!vertex) continue;

        const point = toScreen(vertex);
        if (!point) continue;

        if (!started) {
          context.moveTo(point.x, point.y);
          started = true;
        } else {
          context.lineTo(point.x, point.y);
        }
      }

      context.stroke();
    }

    for (let column = 0; column <= columns; column++) {
      context.beginPath();

      let started = false;

      for (let row = 0; row <= rows; row++) {
        const index = row * (columns + 1) + column;
        const vertex = warp.vertices[index];

        if (!vertex) continue;

        const point = toScreen(vertex);
        if (!point) continue;

        if (!started) {
          context.moveTo(point.x, point.y);
          started = true;
        } else {
          context.lineTo(point.x, point.y);
        }
      }

      context.stroke();
    }

    for (const vertex of warp.vertices) {
      const point = toScreen(vertex);
      if (!point) continue;

      context.beginPath();
      context.arc(point.x, point.y, 4, 0, Math.PI * 2);

      context.fillStyle = vertex.locked
        ? "rgba(136,136,136,0.85)"
        : "rgba(255,255,255,0.9)";

      context.fill();

      context.strokeStyle = "#ff8c42";
      context.lineWidth = 2;
      context.stroke();
    }

    context.restore();
  }
}

// ========================================
// 回転デフォーマーの中心・ハンドル表示
// ========================================

export function drawRotationDeformers(state, context) {
  const deformers = state.deformers || [];
  const selectedId = state.deformerManager?.selectedDeformerId;

  const deformer = deformers.find(
    item =>
      item.id === selectedId &&
      item.type === "rotation" &&
      item.visible !== false
  );

  if (!deformer) return;

  const part = state.parts?.find(
    item => item.id === deformer.partId
  );

  if (!part || !part.visible) return;

  const { width, height } = getPartSize(part);

  // 回転中心はデフォーマーの座標を使用
  const center = {
    x: (deformer.x || 0) * (state.zoom || 1) +
      (state.panX || 0),

    y: (deformer.y || 0) * (state.zoom || 1) +
      (state.panY || 0)
  };

  const zoom = Math.max(0.1, state.zoom || 1);

  const radius = Math.max(
    35,
    Math.min(width, height) * zoom * 0.35
  );

  const angle =
    (deformer.rotation || 0) * Math.PI / 180;

  const handleAngle = angle - Math.PI / 2;

  const handle = {
    x: center.x + Math.cos(handleAngle) * radius,
    y: center.y + Math.sin(handleAngle) * radius
  };

  context.save();

  // 円形ガイド
  context.beginPath();
  context.arc(
    center.x,
    center.y,
    radius,
    0,
    Math.PI * 2
  );

  context.strokeStyle = "rgba(255,180,70,0.55)";
  context.lineWidth = 1.5;
  context.setLineDash([5, 5]);
  context.stroke();

  context.setLineDash([]);

  // 中心からハンドルへの線
  context.beginPath();
  context.moveTo(center.x, center.y);
  context.lineTo(handle.x, handle.y);

  context.strokeStyle = "#ffb347";
  context.lineWidth = 2.5;
  context.stroke();

  // 中心点
  context.beginPath();
  context.arc(center.x, center.y, 7, 0, Math.PI * 2);
  context.fillStyle = "#ffffff";
  context.fill();
  context.strokeStyle = "#ff8c42";
  context.lineWidth = 3;
  context.stroke();

  // 中心点の十字
  context.beginPath();
  context.moveTo(center.x - 12, center.y);
  context.lineTo(center.x + 12, center.y);
  context.moveTo(center.x, center.y - 12);
  context.lineTo(center.x, center.y + 12);

  context.strokeStyle = "#ff8c42";
  context.lineWidth = 1.5;
  context.stroke();

  // 回転ハンドル
  context.beginPath();
  context.arc(handle.x, handle.y, 8, 0, Math.PI * 2);
  context.fillStyle = "#ffb347";
  context.fill();
  context.strokeStyle = "#ffffff";
  context.lineWidth = 2;
  context.stroke();

  // 回転角度表示
  const label = `${Math.round(deformer.rotation || 0)}°`;

  context.font = "bold 12px sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";

  const labelWidth = context.measureText(label).width + 14;
  const labelX = handle.x;
  const labelY = handle.y - 22;

  context.fillStyle = "rgba(40,30,20,0.85)";
  context.beginPath();
  context.roundRect(
    labelX - labelWidth / 2,
    labelY - 9,
    labelWidth,
    18,
    8
  );
  context.fill();

  context.fillStyle = "#ffffff";
  context.fillText(label, labelX, labelY);

  // ロック表示
  if (deformer.locked) {
    context.font = "12px sans-serif";
    context.fillStyle = "#ff7777";
    context.fillText(
      "LOCK",
      center.x,
      center.y + 25
    );
  }

  context.restore();
}

// ========================================
// 対称ガイド線
// ========================================

export function drawSymmetryGuides(state, context) {
  if (state.showSymmetryGuides === false) return;

  const part = state.parts?.find(
    item => item.id === state.selectedPartId
  );

  if (!part || !part.visible || !part.image) return;

  const horizontal = !!state.symmetryHorizontal;
  const vertical = !!state.symmetryVertical;

  if (!horizontal && !vertical) return;

  const { width, height } = getPartSize(part);
  if (!width || !height) return;

  const centerX = state.symmetryCenterX ?? width / 2;
  const centerY = state.symmetryCenterY ?? height / 2;

  context.save();
  context.strokeStyle = "rgba(80, 220, 255, 0.85)";
  context.lineWidth = 1.5;
  context.setLineDash([7, 5]);

  if (horizontal) {
    const top = partPointToScreen(
      state,
      part,
      centerX,
      0
    );

    const bottom = partPointToScreen(
      state,
      part,
      centerX,
      height
    );

    context.beginPath();
    context.moveTo(top.x, top.y);
    context.lineTo(bottom.x, bottom.y);
    context.stroke();
  }

  if (vertical) {
    const left = partPointToScreen(
      state,
      part,
      0,
      centerY
    );

    const right = partPointToScreen(
      state,
      part,
      width,
      centerY
    );

    context.beginPath();
    context.moveTo(left.x, left.y);
    context.lineTo(right.x, right.y);
    context.stroke();
  }

  context.restore();
}

// ========================================
// ブラシカーソル
// ========================================

export function drawBrushCursor(state, context) {
  const cursor = state.brushCursor;

  if (!cursor || !cursor.visible) return;
  if (state.activeTool !== "brush") return;

  const manager = state.paintManager;
  if (!manager) return;

  const zoom = state.zoom || 1;

  const radius = Math.max(
    2,
    (manager.size || 1) * zoom / 2
  );

  const eraser = !!manager.eraser;

  context.save();

  context.beginPath();
  context.arc(
    cursor.x,
    cursor.y,
    radius,
    0,
    Math.PI * 2
  );

  context.fillStyle = eraser
    ? "rgba(255, 180, 60, 0.12)"
    : "rgba(255, 255, 255, 0.10)";

  context.fill();

  context.strokeStyle = eraser ? "#ffb347" : "#ffffff";
  context.lineWidth = 1.5;
  context.setLineDash(eraser ? [4, 3] : []);
  context.stroke();

  context.beginPath();
  context.arc(cursor.x, cursor.y, 2, 0, Math.PI * 2);

  context.fillStyle = eraser ? "#ffb347" : "#ff6699";
  context.fill();

  context.restore();
}
