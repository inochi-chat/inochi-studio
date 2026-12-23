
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


// 変形後の座標から元のパーツ座標を復元
export function getOriginalPartPointFromDeformed(
  state,
  part,
  point,
  deformer = null
) {
  if (!part || !point) return null;

  const activeDeformer =
    deformer || getPartWarpDeformer(state, part.id);

  if (!activeDeformer?.warp) {
    return { x: point.x, y: point.y };
  }

  const warp = activeDeformer.warp;
  const { columns, rows, vertices } = warp;

  if (
    !Array.isArray(vertices) ||
    !Number.isInteger(columns) ||
    !Number.isInteger(rows) ||
    columns < 1 ||
    rows < 1 ||
    vertices.length !== (columns + 1) * (rows + 1)
  ) {
    return null;
  }

  const partWidth =
    part.width || part.image?.naturalWidth ||
    part.image?.width || warp.width;

  const partHeight =
    part.height || part.image?.naturalHeight ||
    part.image?.height || warp.height;

  if (!partWidth || !partHeight) return null;

  const transform = getWorldTransform(
    state,
    activeDeformer.id
  );

  if (!transform) return null;

  const worldPoint = {
    x: point.x + (part.x || 0),
    y: point.y + (part.y || 0)
  };

  const localPoint = inverseTransformPoint(
    worldPoint,
    transform
  );

  if (!localPoint) return null;

  const index = (x, y) =>
    y * (columns + 1) + x;

  const cross = (a, b, p) =>
    (b.x - a.x) * (p.y - a.y) -
    (b.y - a.y) * (p.x - a.x);

  const interpolateTriangle = (a, b, c, p, source) => {
    const denominator = cross(a, b, c);

    if (Math.abs(denominator) < 0.000001) {
      return null;
    }

    const wa = cross(b, c, p) / denominator;
    const wb = cross(c, a, p) / denominator;
    const wc = cross(a, b, p) / denominator;

    const epsilon = 0.0001;

    if (
      wa < -epsilon ||
      wb < -epsilon ||
      wc < -epsilon ||
      wa > 1 + epsilon ||
      wb > 1 + epsilon ||
      wc > 1 + epsilon
    ) {
      return null;
    }

    return {
      x: source[0].x * wa +
         source[1].x * wb +
         source[2].x * wc,
      y: source[0].y * wa +
         source[1].y * wb +
         source[2].y * wc
    };
  };

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const tl = vertices[index(x, y)];
      const tr = vertices[index(x + 1, y)];
      const bl = vertices[index(x, y + 1)];
      const br = vertices[index(x + 1, y + 1)];

      if (!tl || !tr || !bl || !br) continue;

      const sourceTL = {
        x: (x / columns) * partWidth,
        y: (y / rows) * partHeight
      };

      const sourceTR = {
        x: ((x + 1) / columns) * partWidth,
        y: (y / rows) * partHeight
      };

      const sourceBL = {
        x: (x / columns) * partWidth,
        y: ((y + 1) / rows) * partHeight
      };

      const sourceBR = {
        x: ((x + 1) / columns) * partWidth,
        y: ((y + 1) / rows) * partHeight
      };

      const first = interpolateTriangle(
        tl, tr, br, localPoint,
        [sourceTL, sourceTR, sourceBR]
      );

      if (first) return first;

      const second = interpolateTriangle(
        tl, br, bl, localPoint,
        [sourceTL, sourceBR, sourceBL]
      );

      if (second) return second;
    }
  }

  return null;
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
