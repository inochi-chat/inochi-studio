
import {
  getWorldTransform,
  transformPoint,
  inverseTransformPoint
} from "../deformers/deformer-transform.js?v=10100";

import {
  moveWarpVertex
} from "../deformers/warp-deformer.js?v=10100";

import {
  screenToWorld
} from "./event-coordinates.js?v=10100";

import {
  partPointToScreen
} from "../canvas/render-utils.js?v=10100";

// ========================================
// ワープ頂点の画面座標を取得
// ========================================

export function getWarpVertexScreenPoint(
  state,
  deformer,
  part,
  vertex
) {
  if (!deformer || !part || !vertex) return null;

  const transform = getWorldTransform(
    state,
    deformer.id
  );

  if (!transform) return null;

  const worldPoint = transformPoint(
    {
      x: vertex.x,
      y: vertex.y
    },
    transform
  );

  if (!worldPoint) return null;

  return partPointToScreen(
    state,
    part,
    worldPoint.x - (part.x || 0),
    worldPoint.y - (part.y || 0)
  );
}

// ========================================
// 画面座標からワープ頂点ローカル座標へ
// ========================================

export function screenToWarpLocal(
  point,
  state,
  deformer,
  part
) {
  if (!point || !deformer || !part) return null;

  const screenWorld = screenToWorld(
    point,
    state
  );

  const { width, height } = {
    width:
      part.width ||
      part.image?.naturalWidth ||
      part.image?.width ||
      0,

    height:
      part.height ||
      part.image?.naturalHeight ||
      part.image?.height ||
      0
  };

  const centerX = width / 2;
  const centerY = height / 2;

  const dx =
    screenWorld.x - (part.x || 0) - centerX;

  const dy =
    screenWorld.y - (part.y || 0) - centerY;

  const angle =
    -(
      (part.rotation || 0) +
      (part.physicsRotation || 0)
    ) * Math.PI / 180;

  const rotatedX =
    dx * Math.cos(angle) -
    dy * Math.sin(angle);

  const rotatedY =
    dx * Math.sin(angle) +
    dy * Math.cos(angle);

  const partLocal = {
    x:
      rotatedX / (part.scaleX ?? 1) +
      centerX +
      (part.x || 0),

    y:
      rotatedY / (part.scaleY ?? 1) +
      centerY +
      (part.y || 0)
  };

  const transform = getWorldTransform(
    state,
    deformer.id
  );

  if (!transform) return null;

  return inverseTransformPoint(
    partLocal,
    transform
  );
}

// ========================================
// 最も近いワープ頂点を探す
// ========================================

export function findNearestWarpVertex(
  state,
  deformer,
  part,
  point,
  radius = 18
) {
  if (
    !deformer?.warp?.vertices ||
    !part ||
    !point
  ) {
    return -1;
  }

  let nearestIndex = -1;
  let nearestDistance = radius;

  for (
    let i = 0;
    i < deformer.warp.vertices.length;
    i++
  ) {
    const vertex = deformer.warp.vertices[i];

    if (!vertex || vertex.locked) continue;

    const screenPoint = getWarpVertexScreenPoint(
      state,
      deformer,
      part,
      vertex
    );

    if (!screenPoint) continue;

    const currentDistance = Math.hypot(
      point.x - screenPoint.x,
      point.y - screenPoint.y
    );

    if (currentDistance < nearestDistance) {
      nearestDistance = currentDistance;
      nearestIndex = i;
    }
  }

  return nearestIndex;
}

// ========================================
// ワープ頂点を画面位置へ移動
// ========================================

export function moveWarpVertexFromScreen(
  state,
  deformer,
  part,
  index,
  point
) {
  if (
    !deformer?.warp ||
    !part ||
    !Number.isInteger(index)
  ) {
    return false;
  }

  const local = screenToWarpLocal(
    point,
    state,
    deformer,
    part
  );

  if (!local) return false;

  const moved = moveWarpVertex(
    deformer.warp,
    index,
    local.x,
    local.y
  );

  if (moved && state.project) {
    state.project.modified = true;
  }

  return moved;
}
