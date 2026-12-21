
 // ========================================
 // 背景描画
 // ========================================

export function drawBackground(context, width, height) {
  context.save();
  context.fillStyle = "#151620";
  context.fillRect(0, 0, width, height);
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
  context.strokeStyle = "rgba(255,255,255,0.06)";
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
