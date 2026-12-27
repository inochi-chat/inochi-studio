
import {
  drawBackground,
  drawGrid
} from "./background-renderer.js";

import {
  drawParts
} from "./part-renderer.js?v=9400";

import {
  drawPaintStrokes
} from "./paint-renderer.js";

import {
  drawMeshes,
  drawSelection,
  drawResizeHandles,
  drawDeformers,
  drawRotationDeformers,
  drawSymmetryGuides,
  drawBrushCursor
} from "./overlay-renderer.js?v=9400";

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

  // ペイントは drawParts 内でパーツごとに描画済み

  // 対称ガイド
  drawSymmetryGuides(state, context);

  // メッシュ
  drawMeshes(state, context);

  // ワープデフォーマー
  drawDeformers(state, context);

  // 回転デフォーマー
  drawRotationDeformers(state, context);

  // 選択表示
  drawSelection(state, context);

  // リサイズハンドル
  drawResizeHandles(state, context);

  // ブラシカーソル
  drawBrushCursor(state, context);

  context.restore();
}
