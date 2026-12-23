
function clampInteger(value, min, max, fallback) {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return fallback;
  }

  return Math.max(
    min,
    Math.min(max, Math.floor(number))
  );
}

function createVertex(x, y, index) {
  return {
    id: `warp_vertex_${index + 1}`,
    x,
    y,
    originalX: x,
    originalY: y,
    locked: false
  };
}

function isValidWarp(warp) {
  return Boolean(
    warp &&
    Array.isArray(warp.vertices) &&
    Number.isInteger(warp.columns) &&
    Number.isInteger(warp.rows) &&
    warp.columns >= 1 &&
    warp.rows >= 1 &&
    warp.vertices.length ===
      (warp.columns + 1) * (warp.rows + 1)
  );
}

export function createWarpDeformer(options = {}) {
  const columns = clampInteger(
    options.columns,
    1,
    30,
    2
  );

  const rows = clampInteger(
    options.rows,
    1,
    30,
    2
  );

  const width = Number.isFinite(options.width)
    ? Math.max(1, options.width)
    : 200;

  const height = Number.isFinite(options.height)
    ? Math.max(1, options.height)
    : 200;

  const vertices = [];

  for (let row = 0; row <= rows; row++) {
    for (let column = 0; column <= columns; column++) {
      const x = (width / columns) * column;
      const y = (height / rows) * row;

      vertices.push(
        createVertex(x, y, vertices.length)
      );
    }
  }

  return {
    type: "warp",
    width,
    height,
    columns,
    rows,
    vertices
  };
}

export function getWarpVertex(warp, index) {
  if (
    !isValidWarp(warp) ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= warp.vertices.length
  ) {
    return null;
  }

  return warp.vertices[index] || null;
}

export function getWarpVertexIndex(warp, column, row) {
  if (
    !warp ||
    !Number.isInteger(column) ||
    !Number.isInteger(row) ||
    column < 0 ||
    row < 0 ||
    column > warp.columns ||
    row > warp.rows
  ) {
    return -1;
  }

  return row * (warp.columns + 1) + column;
}

export function getWarpVertexCoordinates(warp, index) {
  if (
    !isValidWarp(warp) ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= warp.vertices.length
  ) {
    return null;
  }

  return {
    column: index % (warp.columns + 1),
    row: Math.floor(index / (warp.columns + 1))
  };
}

export function moveWarpVertex(warp, index, x, y) {
  const vertex = getWarpVertex(warp, index);

  if (
    !vertex ||
    vertex.locked ||
    !Number.isFinite(x) ||
    !Number.isFinite(y)
  ) {
    return false;
  }

  vertex.x = x;
  vertex.y = y;

  return true;
}

export function moveWarpVertexBy(warp, index, dx, dy) {
  const vertex = getWarpVertex(warp, index);

  if (
    !vertex ||
    vertex.locked ||
    !Number.isFinite(dx) ||
    !Number.isFinite(dy)
  ) {
    return false;
  }

  return moveWarpVertex(
    warp,
    index,
    vertex.x + dx,
    vertex.y + dy
  );
}

export function setWarpVertexPosition(
  warp,
  index,
  position
) {
  if (!position) return false;

  return moveWarpVertex(
    warp,
    index,
    position.x,
    position.y
  );
}

export function resetWarpVertex(warp, index) {
  const vertex = getWarpVertex(warp, index);

  if (!vertex || vertex.locked) {
    return false;
  }

  if (
    !Number.isFinite(vertex.originalX) ||
    !Number.isFinite(vertex.originalY)
  ) {
    return false;
  }

  vertex.x = vertex.originalX;
  vertex.y = vertex.originalY;

  return true;
}

export function resetWarp(warp) {
  if (!isValidWarp(warp)) {
    return false;
  }

  let changed = false;

  for (const vertex of warp.vertices) {
    if (!vertex || vertex.locked) continue;

    if (
      !Number.isFinite(vertex.originalX) ||
      !Number.isFinite(vertex.originalY)
    ) {
      continue;
    }

    vertex.x = vertex.originalX;
    vertex.y = vertex.originalY;

    changed = true;
  }

  return changed;
}

export function setWarpVertexLocked(warp, index, locked) {
  const vertex = getWarpVertex(warp, index);

  if (!vertex) {
    return false;
  }

  vertex.locked = Boolean(locked);

  return true;
}

export function setAllWarpVerticesLocked(warp, locked) {
  if (!isValidWarp(warp)) {
    return false;
  }

  for (const vertex of warp.vertices) {
    if (vertex) {
      vertex.locked = Boolean(locked);
    }
  }

  return true;
}

export function setWarpVertexOriginalPosition(
  warp,
  index,
  x,
  y
) {
  const vertex = getWarpVertex(warp, index);

  if (
    !vertex ||
    !Number.isFinite(x) ||
    !Number.isFinite(y)
  ) {
    return false;
  }

  vertex.originalX = x;
  vertex.originalY = y;

  return true;
}

export function rebuildWarpGrid(
  warp,
  columns,
  rows,
  width = warp?.width,
  height = warp?.height
) {
  if (!warp) return false;

  const nextColumns = clampInteger(
    columns,
    1,
    30,
    warp.columns || 2
  );

  const nextRows = clampInteger(
    rows,
    1,
    30,
    warp.rows || 2
  );

  const nextWidth = Number.isFinite(width)
    ? Math.max(1, width)
    : 200;

  const nextHeight = Number.isFinite(height)
    ? Math.max(1, height)
    : 200;

  const vertices = [];

  for (let row = 0; row <= nextRows; row++) {
    for (
      let column = 0;
      column <= nextColumns;
      column++
    ) {
      const x = (nextWidth / nextColumns) * column;
      const y = (nextHeight / nextRows) * row;

      vertices.push(
        createVertex(x, y, vertices.length)
      );
    }
  }

  warp.columns = nextColumns;
  warp.rows = nextRows;
  warp.width = nextWidth;
  warp.height = nextHeight;
  warp.vertices = vertices;

  return true;
}

export function getWarpGridInfo(warp) {
  if (!isValidWarp(warp)) {
    return null;
  }

  return {
    columns: warp.columns,
    rows: warp.rows,
    vertexCount: warp.vertices.length,
    width: warp.width,
    height: warp.height,
    lockedVertexCount: warp.vertices.filter(
      vertex => vertex?.locked
    ).length
  };
}

export function getWarpVertices(warp) {
  if (!isValidWarp(warp)) {
    return [];
  }

  return warp.vertices.map(vertex => ({
    ...vertex
  }));
}

export function isValidWarpDeformer(warp) {
  return isValidWarp(warp);
}
