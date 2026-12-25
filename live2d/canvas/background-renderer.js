
 // ========================================
 // 背景描画
 // ========================================

export function drawBackground(context, width, height) {
  context.save();
  // 淡いピンクの市松（モック画像風）。白いパーツも見分けやすい薄さ
  const cell = 28;
  context.fillStyle = "#fff7f9";
  context.fillRect(0, 0, width, height);
  context.fillStyle = "#fdeef3";
  for (let y = 0; y < height; y += cell) {
    for (let x = ((y / cell) % 2) * cell; x < width; x += cell * 2) {
      context.fillRect(x, y, cell, cell);
    }
  }
  context.restore();
}

// ========================================
// グリッド描画
// ========================================

export function drawGrid(state, context, width, height) {
  const gridSize = 24 * (state.zoom || 1);
  if (gridSize < 4) return;

  const offsetX = width / 2 + (state.panX || 0);
  const offsetY = height / 2 + (state.panY || 0);

  context.save();
  context.strokeStyle = "rgba(244,91,140,0.10)";
  context.lineWidth = 1;
  context.beginPath();

  const startX = ((offsetX % gridSize) + gridSize) % gridSize;
  const startY = ((offsetY % gridSize) + gridSize) % gridSize;

  for (let x = startX; x < width; x += gridSize) {
    context.moveTo(x, 0);
    context.lineTo(x, height);
  }

  for (let y = startY; y < height; y += gridSize) {
    context.moveTo(0, y);
    context.lineTo(width, y);
  }

  context.stroke();
  context.restore();
}
