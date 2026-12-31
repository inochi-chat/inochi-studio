import {
  drawBackground,
  drawGrid
} from "./background-renderer.js?v=10100";

import {
  drawParts
} from "./part-renderer.js?v=11600";

import {
  drawPaintStrokes
} from "./paint-renderer.js?v=10100";

import {
  drawMeshes,
  drawSelection,
  drawResizeHandles,
  drawDeformers,
  drawRotationDeformers,
  drawSymmetryGuides,
  drawBrushCursor
} from "./overlay-renderer.js?v=10100";

// ボーン Stage 1: 骨オーバーレイ（骨ツール中だけ表示）
import { drawBones } from "../bones/bone-ui.js?v=11600";

// パーツの三角形が削除されている場合、part-rendererの通常画像高速描画へ
// 戻らないようにする。描画中だけメッシュ情報に一時的な目印を付け、
// drawParts終了後に必ず元へ戻す（保存データ・Undo履歴は変更しない）。
function prepareMeshRenderFallbacks(state) {
  const restore = [];

  for (const mesh of state.meshes || []) {
    if (!Array.isArray(mesh?.vertices) || mesh.vertices.length === 0) continue;

    const part = (state.parts || []).find(item => item.id === mesh.partId);
    if (!part) continue;

    const originalTriangles = mesh.triangles;
    const triangles = Array.isArray(originalTriangles) ? originalTriangles : [];
    const hadTrianglesProperty = Object.prototype.hasOwnProperty.call(mesh, "triangles");

    if (triangles.length === 0) {
      try {
        mesh.triangles = [{
          id: "__render_only_empty_mesh__",
          vertices: [0, 0, 0]
        }];
        restore.push(() => {
          if (hadTrianglesProperty) mesh.triangles = originalTriangles;
          else delete mesh.triangles;
        });
      } catch {
        continue;
      }
    }

    const hasVisibleWarp = (state.deformers || []).some(deformer =>
      deformer.partId === part.id &&
      deformer.visible !== false &&
      deformer.warp &&
      Array.isArray(deformer.warp.vertices)
    );

    // ワープ＋メッシュは、三角形が1つでもあれば通常のメッシュ描画経路に入る。
    if (hasVisibleWarp) continue;

    const isUndeformed = mesh.vertices.every(vertex =>
      Math.abs(vertex.x - vertex.originalX) < 0.001 &&
      Math.abs(vertex.y - vertex.originalY) < 0.001
    );

    if (!isUndeformed) continue;

    let coveredArea = 0;
    for (const triangle of triangles) {
      const indices = triangle?.vertices;
      if (!Array.isArray(indices) || indices.length !== 3) continue;

      const a = mesh.vertices[indices[0]];
      const b = mesh.vertices[indices[1]];
      const c = mesh.vertices[indices[2]];
      if (!a || !b || !c) continue;
      if (![a.x, a.y, b.x, b.y, c.x, c.y].every(Number.isFinite)) continue;

      coveredArea += Math.abs(
        (b.x - a.x) * (c.y - a.y) -
        (c.x - a.x) * (b.y - a.y)
      ) / 2;
    }

    const baseVertices = mesh.vertices.filter(vertex =>
      vertex && Number.isFinite(vertex.originalX) && Number.isFinite(vertex.originalY)
    );
    if (!baseVertices.length) continue;

    const minX = Math.min(...baseVertices.map(vertex => vertex.originalX));
    const maxX = Math.max(...baseVertices.map(vertex => vertex.originalX));
    const minY = Math.min(...baseVertices.map(vertex => vertex.originalY));
    const maxY = Math.max(...baseVertices.map(vertex => vertex.originalY));
    const expectedArea = (maxX - minX) * (maxY - minY);
    const hasMissingArea = !expectedArea ||
      Math.abs(coveredArea - expectedArea) > Math.max(0.001, expectedArea * 0.001);

    if (!hasMissingArea) continue;

    // isUndeformed判定だけを一時的に外す。描画座標x/yは変えない。
    const marker = mesh.vertices.find(vertex =>
      vertex && Number.isFinite(vertex.x) && Number.isFinite(vertex.originalX)
    );

    if (marker) {
      try {
        const originalX = marker.originalX;
        marker.originalX = originalX + 0.002;
        restore.push(() => {
          marker.originalX = originalX;
        });
      } catch {}
    }
  }

  return () => {
    for (let i = restore.length - 1; i >= 0; i--) {
      try { restore[i](); } catch {}
    }
  };
}

// ========================================
// メイン描画
// ========================================

export function renderCanvas(state) {
  const canvas = state.canvas;
  const context = state.context;

  if (!canvas || !context) return;

  const width = state.canvasWidth || canvas.clientWidth;
  const height = state.canvasHeight || canvas.clientHeight;

  context.save();

  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";

  context.clearRect(0, 0, width, height);

  // 背景
  drawBackground(context, width, height);

  // グリッド
  if (state.gridEnabled) {
    drawGrid(state, context, width, height);
  }

  // パーツ（描画時だけメッシュ高速描画の判定を補助する）
  const restoreMeshState = prepareMeshRenderFallbacks(state);
  try {
    drawParts(state, context);
  } finally {
    restoreMeshState();
  }

  // ペイントは drawParts 内でパーツごとに描画済み
  // 対称ガイド
  drawSymmetryGuides(state, context);

  // メッシュ
  drawMeshes(state, context);

  // ワープデフォーマー
  drawDeformers(state, context);

  // 回転デフォーマー
  drawRotationDeformers(state, context);

  // 骨（ボーンツール中のみ）
  drawBones(state, context);

  // 選択表示
  drawSelection(state, context);

  // リサイズハンドル
  drawResizeHandles(state, context);

  // ブラシカーソル
  drawBrushCursor(state, context);

  context.restore();
}
