
import { recordHistory } from "../core/history-manager.js";

const DEFAULT_SETTINGS = {
  color: "#ff6699",
  size: 12,
  opacity: 1,
  eraser: false,
  smoothing: 0.35,
  taper: 0.35
};

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function initializePaintManager(state) {
  state.paintManager = {
    ...DEFAULT_SETTINGS,
    nextId: 1,
    currentStroke: null
  };

  state.parts.forEach(part => {
    if (!Array.isArray(part.paintStrokes)) {
      part.paintStrokes = [];
    }
  });

  state.refreshPaintUI?.();

  console.log("Paint Manager: Ready");
}

export function setPaintSettings(state, settings = {}) {
  const manager = state.paintManager;
  if (!manager) return false;

  if (typeof settings.color === "string") {
    manager.color = settings.color;
  }

  if (Number.isFinite(settings.size)) {
    manager.size = clamp(settings.size, 1, 200);
  }

  if (Number.isFinite(settings.opacity)) {
    manager.opacity = clamp(settings.opacity, 0, 1);
  }

  if (typeof settings.eraser === "boolean") {
    manager.eraser = settings.eraser;
  }

  if (Number.isFinite(settings.smoothing)) {
    manager.smoothing = clamp(settings.smoothing, 0, 0.9);
  }

  if (Number.isFinite(settings.taper)) {
    manager.taper = clamp(settings.taper, 0, 1);
  }

  state.refreshPaintUI?.();
  state.requestRender?.();

  return true;
}

export function beginPaintStroke(state, partId, point) {
  const manager = state.paintManager;

  if (!manager || manager.currentStroke) return false;

  const part = state.parts.find(item => item.id === partId);

  if (!part || part.locked || !part.visible || !part.image) {
    return false;
  }

  if (!Array.isArray(part.paintStrokes)) {
    part.paintStrokes = [];
  }

  if (
    !Number.isFinite(point?.x) ||
    !Number.isFinite(point?.y)
  ) {
    return false;
  }

  recordHistory(state);

  const firstPoint = {
    x: point.x,
    y: point.y
  };

  const stroke = {
    id: `paint_${manager.nextId++}`,
    color: manager.color,
    size: manager.size,
    opacity: manager.opacity,
    eraser: manager.eraser,
    smoothing: manager.smoothing ?? 0.35,
    taper: manager.taper ?? 0.35,
    points: [firstPoint]
  };

  part.paintStrokes.push(stroke);

  manager.currentStroke = {
    partId,
    stroke,
    rawPoints: [firstPoint],
    lastRawPoint: firstPoint
  };

  state.project.modified = true;
  state.requestRender?.();

  return true;
}

export function appendPaintPoint(state, point) {
  const manager = state.paintManager;
  const current = manager?.currentStroke;

  if (!current) return false;

  if (
    !Number.isFinite(point?.x) ||
    !Number.isFinite(point?.y)
  ) {
    return false;
  }

  const points = current.stroke.points;
  const previous = points[points.length - 1];

  if (!previous) return false;

  const lastRaw = current.lastRawPoint || previous;

  const rawDistance = Math.hypot(
    point.x - lastRaw.x,
    point.y - lastRaw.y
  );

  if (rawDistance < 0.15) return false;

  // 直近3点を使って細かな揺れを平均化
  current.rawPoints.push({
    x: point.x,
    y: point.y
  });

  if (current.rawPoints.length > 3) {
    current.rawPoints.shift();
  }

  current.lastRawPoint = {
    x: point.x,
    y: point.y
  };

  const recent = current.rawPoints;

  let totalWeight = 0;
  let averageX = 0;
  let averageY = 0;

  recent.forEach((item, index) => {
    const weight = index + 1;

    averageX += item.x * weight;
    averageY += item.y * weight;
    totalWeight += weight;
  });

  averageX /= totalWeight;
  averageY /= totalWeight;

  const smoothing = clamp(
    current.stroke.smoothing ?? 0.35,
    0,
    0.9
  );

  const brushSize = Math.max(
    1,
    current.stroke.size || 1
  );

  // 動きが速いときは追従を速くする
  const speedFactor = clamp(
    rawDistance / Math.max(brushSize * 1.5, 8),
    0,
    1
  );

  const follow = clamp(
    (1 - smoothing) * 0.75 +
    speedFactor * 0.25,
    0.12,
    0.9
  );

  const target = {
    x: previous.x +
      (averageX - previous.x) * follow,

    y: previous.y +
      (averageY - previous.y) * follow
  };

  const dx = target.x - previous.x;
  const dy = target.y - previous.y;

  const distance = Math.hypot(dx, dy);

  if (distance < 0.25) return false;

  // ブラシサイズに合わせて点を補間
  const spacing = clamp(
    brushSize * 0.18,
    0.7,
    3.5
  );

  const steps = Math.min(
    1000,
    Math.max(1, Math.ceil(distance / spacing))
  );

  for (let i = 1; i <= steps; i++) {
    const ratio = i / steps;

    points.push({
      x: previous.x + dx * ratio,
      y: previous.y + dy * ratio
    });
  }

  state.project.modified = true;
  state.requestRender?.();

  return true;
}

export function endPaintStroke(state) {
  const manager = state.paintManager;

  if (!manager?.currentStroke) return false;

  manager.currentStroke = null;

  recordHistory(state);

  state.project.modified = true;
  state.requestRender?.();

  return true;
}

export function cancelPaintStroke(state) {
  const manager = state.paintManager;
  const current = manager?.currentStroke;

  if (!current) return false;

  const part = state.parts.find(
    item => item.id === current.partId
  );

  if (part) {
    part.paintStrokes = part.paintStrokes.filter(
      stroke => stroke.id !== current.stroke.id
    );
  }

  manager.currentStroke = null;

  state.requestRender?.();

  return true;
}

export function clearPartPaint(state, partId) {
  const part = state.parts.find(
    item => item.id === partId
  );

  if (!part || !part.paintStrokes?.length) {
    return false;
  }

  recordHistory(state);

  part.paintStrokes = [];

  recordHistory(state);

  state.project.modified = true;
  state.requestRender?.();

  return true;
}

export function getPartPaintStrokes(state, partId) {
  const part = state.parts.find(
    item => item.id === partId
  );

  return [...(part?.paintStrokes || [])];
}
