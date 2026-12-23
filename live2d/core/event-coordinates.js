
export function getCanvasPoint(event, canvas) {
  const rect = canvas.getBoundingClientRect();

  return {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top
  };
}

export function getPartSize(part) {
  return {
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
}

export function getPartCenter(part) {
  const { width, height } = getPartSize(part);

  return {
    x: (part.x || 0) + width / 2,
    y: (part.y || 0) + height / 2
  };
}

export function screenToWorld(point, state) {
  const zoom = state.zoom || 1;

  return {
    x: (point.x - (state.panX || 0)) / zoom,
    y: (point.y - (state.panY || 0)) / zoom
  };
}

export function screenToPartLocal(point, part, state) {
  const world = screenToWorld(point, state);

  const { width, height } = getPartSize(part);

  const centerX = (part.x || 0) + width / 2;
  const centerY = (part.y || 0) + height / 2;

  const dx = world.x - centerX;
  const dy = world.y - centerY;

  const angle =
    -(part.rotation || 0) * Math.PI / 180;

  const rotatedX =
    dx * Math.cos(angle) -
    dy * Math.sin(angle);

  const rotatedY =
    dx * Math.sin(angle) +
    dy * Math.cos(angle);

  return {
    x:
      rotatedX / (part.scaleX || 1) +
      width / 2,

    y:
      rotatedY / (part.scaleY || 1) +
      height / 2
  };
}

export function screenToPaintLocal(point, part, state) {
  const world = screenToWorld(point, state);

  const { width, height } = getPartSize(part);

  const centerX = (part.x || 0) + width / 2;
  const centerY = (part.y || 0) + height / 2;

  const dx = world.x - centerX;
  const dy = world.y - centerY;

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

  return {
    x:
      rotatedX / (part.scaleX || 1) +
      width / 2,

    y:
      rotatedY / (part.scaleY || 1) +
      height / 2
  };
}

export function isPointInPart(point, part, state) {
  const { width, height } = getPartSize(part);

  if (!width || !height) return false;

  const local = screenToPartLocal(
    point,
    part,
    state
  );

  return (
    local.x >= 0 &&
    local.x <= width &&
    local.y >= 0 &&
    local.y <= height
  );
}

export function distance(a, b) {
  return Math.hypot(
    a.x - b.x,
    a.y - b.y
  );
}

export function midpoint(a, b) {
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2
  };
}
