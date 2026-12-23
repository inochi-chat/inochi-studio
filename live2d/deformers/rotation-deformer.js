
function isFiniteNumber(value) {
  return Number.isFinite(Number(value));
}

function getNumber(value, fallback = 0) {
  return isFiniteNumber(value)
    ? Number(value)
    : fallback;
}

function clampRotation(deformer, rotation) {
  const min = getNumber(deformer.minRotation, -180);
  const max = getNumber(deformer.maxRotation, 180);

  return Math.max(
    min,
    Math.min(max, rotation)
  );
}

export function createRotationDeformer(options = {}) {
  const minRotation = getNumber(
    options.minRotation,
    -180
  );

  const maxRotation = Math.max(
    minRotation,
    getNumber(options.maxRotation, 180)
  );

  const deformer = {
    type: "rotation",

    x: getNumber(options.x),
    y: getNumber(options.y),

    rotation: 0,

    minRotation,
    maxRotation,

    scaleX: getNumber(options.scaleX, 1),
    scaleY: getNumber(options.scaleY, 1),

    locked: Boolean(options.locked),

    originalX: getNumber(options.x),
    originalY: getNumber(options.y),
    originalRotation: 0
  };

  deformer.rotation = clampRotation(
    deformer,
    getNumber(options.rotation)
  );

  deformer.originalRotation = deformer.rotation;

  return deformer;
}

export function setRotation(deformer, rotation) {
  if (
    !deformer ||
    deformer.locked ||
    !Number.isFinite(rotation)
  ) {
    return false;
  }

  deformer.rotation = clampRotation(
    deformer,
    rotation
  );

  return true;
}

export function rotateBy(deformer, delta) {
  if (
    !deformer ||
    deformer.locked ||
    !Number.isFinite(delta)
  ) {
    return false;
  }

  return setRotation(
    deformer,
    getNumber(deformer.rotation) + delta
  );
}

export function setRotationCenter(deformer, x, y) {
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

  return true;
}

export function moveRotationCenterBy(deformer, dx, dy) {
  if (
    !deformer ||
    deformer.locked ||
    !Number.isFinite(dx) ||
    !Number.isFinite(dy)
  ) {
    return false;
  }

  return setRotationCenter(
    deformer,
    getNumber(deformer.x) + dx,
    getNumber(deformer.y) + dy
  );
}

export function setRotationLimits(
  deformer,
  minRotation,
  maxRotation
) {
  if (
    !deformer ||
    !Number.isFinite(minRotation) ||
    !Number.isFinite(maxRotation) ||
    minRotation > maxRotation
  ) {
    return false;
  }

  deformer.minRotation = minRotation;
  deformer.maxRotation = maxRotation;

  deformer.rotation = clampRotation(
    deformer,
    getNumber(deformer.rotation)
  );

  return true;
}

export function resetRotation(deformer) {
  if (!deformer || deformer.locked) {
    return false;
  }

  const originalRotation = getNumber(
    deformer.originalRotation,
    0
  );

  deformer.rotation = clampRotation(
    deformer,
    originalRotation
  );

  return true;
}

export function resetRotationCenter(deformer) {
  if (!deformer || deformer.locked) {
    return false;
  }

  deformer.x = getNumber(deformer.originalX);
  deformer.y = getNumber(deformer.originalY);

  return true;
}

export function resetRotationDeformer(deformer) {
  if (!deformer || deformer.locked) {
    return false;
  }

  resetRotation(deformer);
  resetRotationCenter(deformer);

  return true;
}

export function setRotationLocked(deformer, locked) {
  if (!deformer) {
    return false;
  }

  deformer.locked = Boolean(locked);

  return true;
}

export function getRotationMatrix(deformer) {
  if (!deformer) {
    return null;
  }

  const radians =
    getNumber(deformer.rotation) * Math.PI / 180;

  const cos = Math.cos(radians);
  const sin = Math.sin(radians);

  return {
    a: cos,
    b: sin,
    c: -sin,
    d: cos,
    e: getNumber(deformer.x),
    f: getNumber(deformer.y)
  };
}

export function rotatePoint(point, deformer) {
  if (
    !point ||
    !deformer ||
    !isFiniteNumber(point.x) ||
    !isFiniteNumber(point.y)
  ) {
    return null;
  }

  const radians =
    getNumber(deformer.rotation) * Math.PI / 180;

  const cos = Math.cos(radians);
  const sin = Math.sin(radians);

  const centerX = getNumber(deformer.x);
  const centerY = getNumber(deformer.y);

  const deltaX = Number(point.x) - centerX;
  const deltaY = Number(point.y) - centerY;

  return {
    x: centerX + deltaX * cos - deltaY * sin,
    y: centerY + deltaX * sin + deltaY * cos
  };
}

export function inverseRotatePoint(point, deformer) {
  if (
    !point ||
    !deformer ||
    !isFiniteNumber(point.x) ||
    !isFiniteNumber(point.y)
  ) {
    return null;
  }

  const radians =
    -getNumber(deformer.rotation) * Math.PI / 180;

  const cos = Math.cos(radians);
  const sin = Math.sin(radians);

  const centerX = getNumber(deformer.x);
  const centerY = getNumber(deformer.y);

  const deltaX = Number(point.x) - centerX;
  const deltaY = Number(point.y) - centerY;

  return {
    x: centerX + deltaX * cos - deltaY * sin,
    y: centerY + deltaX * sin + deltaY * cos
  };
}

export function getRotationInfo(deformer) {
  if (!deformer) {
    return null;
  }

  return {
    x: getNumber(deformer.x),
    y: getNumber(deformer.y),
    rotation: getNumber(deformer.rotation),
    minRotation: getNumber(deformer.minRotation, -180),
    maxRotation: getNumber(deformer.maxRotation, 180),
    locked: Boolean(deformer.locked),
    scaleX: getNumber(deformer.scaleX, 1),
    scaleY: getNumber(deformer.scaleY, 1)
  };
}
