
import {
  drawBackground,
  drawGrid
} from "./background-renderer.js";

import {
  drawParts
} from "./part-renderer.js";

import {
  drawPaintStrokes
} from "./paint-renderer.js";

import {
  drawMeshes,
  drawSelection,
  drawResizeHandles,
  drawDeformers,
  drawSymmetryGuides,
  drawBrushCursor
} from "./overlay-renderer.js";

import {
  getDeformedMeshVertices
} from "../deformers/deformed-geometry.js";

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

  // パーツ
  drawParts(state, context);

  // ペイント
  drawPaintStrokes(state, context);

  // 対称ガイド
  drawSymmetryGuides(state, context);

  // メッシュ
  drawMeshes(state, context);

  // 変形コントローラー
  drawDeformers(state, context);

  // 選択表示
  drawSelection(state, context);

  // リサイズハンドル
  drawResizeHandles(state, context);

  // ブラシカーソル
  drawBrushCursor(state, context);

  context.restore();
}
