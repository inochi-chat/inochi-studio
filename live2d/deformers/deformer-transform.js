
import { getDeformerById } from "./deformer-manager.js?v=10100";
import { getDeformerAncestors } from "./deformer-hierarchy.js?v=10100";

const DEG_TO_RAD = Math.PI / 180;

function isFiniteNumber(value) {
  return Number.isFinite(Number(value));
}

function getNumber(value, fallback = 0) {
  return isFiniteNumber(value)
    ? Number(value)
    : fallback;
}

// ローカル変換を取得
export function getLocalTransform(deformer) {
  if (!deformer) {
    return createIdentityTransform();
  }

  return {
    x: getNumber(deformer.x),
    y: getNumber(deformer.y),
    rotation: getNumber(deformer.rotation) * DEG_TO_RAD,
    scaleX: getNumber(deformer.scaleX, 1),
    scaleY: getNumber(deformer.scaleY, 1)
  };
}

// ワールド変換を取得
export function getWorldTransform(state, deformerId) {
  const deformer = getDeformerById(
    state,
    deformerId
  );

  if (!deformer) {
    return null;
  }

  const ancestors = getDeformerAncestors(
    state,
    deformerId
  ).reverse();

  let result = createIdentityTransform();

  for (const item of [...ancestors, deformer]) {
    result = combineTransforms(
      result,
      getLocalTransform(item)
    );
  }

  return result;
}

// 親と子の変換を合成
export function combineTransforms(parent, child) {
  if (!parent || !child) {
    return createIdentityTransform();
  }

  const parentRotation = getNumber(parent.rotation);
  const childRotation = getNumber(child.rotation);

  const parentScaleX = getNumber(parent.scaleX, 1);
  const parentScaleY = getNumber(parent.scaleY, 1);

  const childX = getNumber(child.x);
  const childY = getNumber(child.y);

  const cos = Math.cos(parentRotation);
  const sin = Math.sin(parentRotation);

  const scaledX = childX * parentScaleX;
  const scaledY = childY * parentScaleY;

  return {
    x:
      getNumber(parent.x) +
      scaledX * cos -
      scaledY * sin,

    y:
      getNumber(parent.y) +
      scaledX * sin +
      scaledY * cos,

    rotation: parentRotation + childRotation,

    scaleX:
      parentScaleX *
      getNumber(child.scaleX, 1),

    scaleY:
      parentScaleY *
      getNumber(child.scaleY, 1)
  };
}

// 点をワールド座標へ変換
export function transformPoint(point, transform) {
  if (
    !point ||
    !transform ||
    !isFiniteNumber(point.x) ||
    !isFiniteNumber(point.y)
  ) {
    return null;
  }

  const scaleX = getNumber(transform.scaleX, 1);
  const scaleY = getNumber(transform.scaleY, 1);

  const rotation = getNumber(transform.rotation);

  const scaledX = Number(point.x) * scaleX;
  const scaledY = Number(point.y) * scaleY;

  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);

  const result = {
    x:
      getNumber(transform.x) +
      scaledX * cos -
      scaledY * sin,

    y:
      getNumber(transform.y) +
      scaledX * sin +
      scaledY * cos
  };

  if (
    !Number.isFinite(result.x) ||
    !Number.isFinite(result.y)
  ) {
    return null;
  }

  return result;
}

// ワールド座標をローカル座標へ戻す
export function inverseTransformPoint(point, transform) {
  if (
    !point ||
    !transform ||
    !isFiniteNumber(point.x) ||
    !isFiniteNumber(point.y)
  ) {
    return null;
  }

  const scaleX = getNumber(transform.scaleX, 1);
  const scaleY = getNumber(transform.scaleY, 1);

  // ゼロ除算を防止
  if (
    Math.abs(scaleX) < 0.000001 ||
    Math.abs(scaleY) < 0.000001
  ) {
    return null;
  }

  const rotation = getNumber(transform.rotation);

  const deltaX =
    Number(point.x) - getNumber(transform.x);

  const deltaY =
    Number(point.y) - getNumber(transform.y);

  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);

  const rotatedX =
    deltaX * cos + deltaY * sin;

  const rotatedY =
    -deltaX * sin + deltaY * cos;

  const result = {
    x: rotatedX / scaleX,
    y: rotatedY / scaleY
  };

  if (
    !Number.isFinite(result.x) ||
    !Number.isFinite(result.y)
  ) {
    return null;
  }

  return result;
}

// 単位変換
export function createIdentityTransform() {
  return {
    x: 0,
    y: 0,
    rotation: 0,
    scaleX: 1,
    scaleY: 1
  };
}

// 変更を画面に反映
function updateDeformerState(state) {
  if (state.project) {
    state.project.modified = true;
  }

  state.requestRender?.();
  state.refreshDeformerList?.();
}

// デフォーマーの位置を設定
export function setDeformerPosition(
  state,
  deformerId,
  x,
  y
) {
  const deformer = getDeformerById(
    state,
    deformerId
  );

  if (
    !deformer ||
    deformer.locked ||
    !Number.isFinite(x) ||
    !Number.isFinite(y)
  ) {
    return false;
  }

  deformer.x = x;
  deformer.y = y;

  updateDeformerState(state);

  return true;
}

// デフォーマーの回転を設定
export function setDeformerRotation(
  state,
  deformerId,
  rotation
) {
  const deformer = getDeformerById(
    state,
    deformerId
  );

  if (
    !deformer ||
    deformer.locked ||
    !Number.isFinite(rotation)
  ) {
    return false;
  }

  deformer.rotation = rotation;

  updateDeformerState(state);

  return true;
}

// デフォーマーの拡大縮小を設定
export function setDeformerScale(
  state,
  deformerId,
  scaleX,
  scaleY
) {
  const deformer = getDeformerById(
    state,
    deformerId
  );

  if (
    !deformer ||
    deformer.locked ||
    !Number.isFinite(scaleX) ||
    !Number.isFinite(scaleY) ||
    Math.abs(scaleX) < 0.000001 ||
    Math.abs(scaleY) < 0.000001
  ) {
    return false;
  }

  deformer.scaleX = scaleX;
  deformer.scaleY = scaleY;

  updateDeformerState(state);

  return true;
}
