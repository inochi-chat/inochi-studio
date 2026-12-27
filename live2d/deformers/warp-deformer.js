const MIN_GRID = 1;
const MAX_GRID = 12;

function clampGrid(value, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(MIN_GRID, Math.min(MAX_GRID, Math.floor(number)));
}

function isValidGrid(warp) {
  return Boolean(
    warp &&
    Array.isArray(warp.vertices) &&
    Number.isInteger(warp.columns) &&
    Number.isInteger(warp.rows) &&
    warp.columns >= 1 &&
    warp.rows >= 1 &&
    warp.vertices.length === (warp.columns + 1) * (warp.rows + 1)
  );
}

// 格子を変更しても、元の格子が持つ変位を正規化座標上で補間して引き継ぐ。
// 頂点IDとロック状態は格子再構築で変わるため、呼び出し側で事前確認する。
export function resizeWarpGridPreservingDeformation(warp, columns, rows) {
  if (!isValidGrid(warp)) {
    return { success: false, changed: false, reason: "invalid-grid" };
  }

  const nextColumns = clampGrid(columns, warp.columns);
  const nextRows = clampGrid(rows, warp.rows);
  const oldColumns = warp.columns;
  const oldRows = warp.rows;
  const width = Number.isFinite(warp.width) && warp.width > 0 ? warp.width : 200;
  const height = Number.isFinite(warp.height) && warp.height > 0 ? warp.height : 200;
  const lockedVertexCount = warp.vertices.filter(vertex => vertex?.locked).length;

  if (nextColumns === oldColumns && nextRows === oldRows) {
    return { success: true, changed: false, lockedVertexCount };
  }

  const getDisplacement = (column, row) => {
    const vertex = warp.vertices[row * (oldColumns + 1) + column];
    if (!vertex || !Number.isFinite(vertex.x) || !Number.isFinite(vertex.y)) {
      return null;
    }

    const baseX = Number.isFinite(vertex.originalX)
      ? vertex.originalX
      : width * column / oldColumns;
    const baseY = Number.isFinite(vertex.originalY)
      ? vertex.originalY
      : height * row / oldRows;

    return { x: vertex.x - baseX, y: vertex.y - baseY };
  };

  const sampleDisplacement = (u, v) => {
    const gx = Math.max(0, Math.min(oldColumns, u * oldColumns));
    const gy = Math.max(0, Math.min(oldRows, v * oldRows));
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const x1 = Math.min(oldColumns, x0 + 1);
    const y1 = Math.min(oldRows, y0 + 1);
    const tx = gx - x0;
    const ty = gy - y0;

    const a = getDisplacement(x0, y0);
    const b = getDisplacement(x1, y0);
    const c = getDisplacement(x0, y1);
    const d = getDisplacement(x1, y1);
    if (![a, b, c, d].every(Boolean)) return null;

    const interpolate = key => {
      const top = a[key] * (1 - tx) + b[key] * tx;
      const bottom = c[key] * (1 - tx) + d[key] * tx;
      return top * (1 - ty) + bottom * ty;
    };

    return { x: interpolate("x"), y: interpolate("y") };
  };

  // 先に全頂点を生成し、途中で失敗した場合は元データを変更しない。
  const nextVertices = [];
  for (let row = 0; row <= nextRows; row++) {
    for (let column = 0; column <= nextColumns; column++) {
      const originalX = width * column / nextColumns;
      const originalY = height * row / nextRows;
      const displacement = sampleDisplacement(
        column / nextColumns,
        row / nextRows
      );

      if (!displacement) {
        return { success: false, changed: false, reason: "invalid-vertex" };
      }

      nextVertices.push({
        id: `warp_vertex_${nextVertices.length + 1}`,
        x: originalX + displacement.x,
        y: originalY + displacement.y,
        originalX,
        originalY,
        locked: false
      });
    }
  }

  warp.columns = nextColumns;
  warp.rows = nextRows;
  warp.width = width;
  warp.height = height;
  warp.vertices = nextVertices;

  return { success: true, changed: true, lockedVertexCount };
}
