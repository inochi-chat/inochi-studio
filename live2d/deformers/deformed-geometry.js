
import {
  getWorldTransform,
  transformPoint,
  inverseTransformPoint
} from "./deformer-transform.js";

// パーツに適用されているワープデフォーマーを取得
export function getPartWarpDeformer(state, partId) {
  return (state.deformers || []).find(
    deformer =>
      deformer.partId === partId &&
      deformer.visible !== false &&
      deformer.type === "warp" &&
      deformer.warp &&
      Array.isArray(deformer.warp.vertices)
  ) || null;
}

// 格子の4頂点から位置を補間
function interpolateGrid(warp, u, v) {
  const columns = warp.columns;
  const rows = warp.rows;

  const gx = Math.max(0, Math.min(columns, u * columns));
  const gy = Math.max(0, Math.min(rows, v * rows));

  const x0 = Math.min(columns - 1, Math.floor(gx));
  const y0 = Math.min(rows - 1, Math.floor(gy));

  const x1 = x0 + 1;
  const y1 = y0 + 1;

  const tx = gx - x0;
  const ty = gy - y0;

  const index = (x, y) =>
    y * (columns + 1) + x;

  const topLeft = warp.vertices[index(x0, y0)];
  const topRight = warp.vertices[index(x1, y0)];
  const bottomLeft = warp.vertices[index(x0, y1)];
  const bottomRight = warp.vertices[index(x1, y1)];

  if (
    !topLeft ||
    !topRight ||
    !bottomLeft ||
    !bottomRight
  ) {
    return null;
  }

  const topX =
    topLeft.x * (1 - tx) +
    topRight.x * tx;

  const topY =
    topLeft.y * (1 - tx) +
    topRight.y * tx;

  const bottomX =
    bottomLeft.x * (1 - tx) +
    bottomRight.x * tx;

  const bottomY =
    bottomLeft.y * (1 - tx) +
    bottomRight.y * tx;

  return {
    x: topX * (1 - ty) + bottomX * ty,
    y: topY * (1 - ty) + bottomY * ty
  };
}

// パーツローカル座標を変形後の座標へ変換
export function getDeformedPartPoint(
  state,
  part,
  point,
  deformer = null
) {
  if (!part || !point) return null;

  const activeDeformer =
    deformer || getPartWarpDeformer(state, part.id);

  if (!activeDeformer) {
    return {
      x: point.x,
      y: point.y
    };
  }

  const warp = activeDeformer.warp;

  if (
    !warp ||
    !Array.isArray(warp.vertices) ||
    !Number.isInteger(warp.columns) ||
    !Number.isInteger(warp.rows) ||
    warp.columns < 1 ||
    warp.rows < 1 ||
    warp.vertices.length !==
      (warp.columns + 1) * (warp.rows + 1)
  ) {
    return {
      x: point.x,
      y: point.y
    };
  }

  const partWidth =
    part.width ||
    part.image?.naturalWidth ||
    part.image?.width ||
    warp.width;

  const partHeight =
    part.height ||
    part.image?.naturalHeight ||
    part.image?.height ||
    warp.height;

  if (!partWidth || !partHeight) {
    return {
      x: point.x,
      y: point.y
    };
  }

  const u = Math.max(
    0,
    Math.min(1, point.x / partWidth)
  );

  const v = Math.max(
    0,
    Math.min(1, point.y / partHeight)
  );

  const warpPoint = interpolateGrid(warp, u, v);

  if (!warpPoint) {
    return {
      x: point.x,
      y: point.y
    };
  }

  const transform = getWorldTransform(
    state,
    activeDeformer.id
  );

  if (!transform) {
    return {
      x: point.x,
      y: point.y
    };
  }

  const worldPoint = transformPoint(
    warpPoint,
    transform
  );

  if (!worldPoint) {
    return {
      x: point.x,
      y: point.y
    };
  }

  return {
    x: worldPoint.x - (part.x || 0),
    y: worldPoint.y - (part.y || 0)
  };
}

// メッシュ全頂点にワープ変形を適用
export function getDeformedMeshVertices(
  state,
  part,
  mesh,
  deformer = null
) {
  if (!mesh || !Array.isArray(mesh.vertices)) {
    return [];
  }

  return mesh.vertices.map(vertex => {
    const point = getDeformedPartPoint(
      state,
      part,
      vertex,
      deformer
    );

    return {
      ...vertex,
      x: point.x,
      y: point.y
    };
  });
}
