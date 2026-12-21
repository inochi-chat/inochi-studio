
import { recordHistory } from "../core/history-manager.js";

const DEFAULT_SETTINGS = {
  color: "#ff6699",
  size: 12,
  opacity: 1,
  eraser: false,
  smoothing: 0.35
  smoothing: 0.35,
  taper: 0.35
};

export function initializePaintManager(state) {
  state.paintManager = {
    ...DEFAULT_SETTINGS,
    nextId: 1,
    currentStroke: null
    smoothing: 0.35,
    taper: 0.35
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
    manager.size = Math.max(
      1,
      Math.min(200, settings.size)
    );
  }

  if (Number.isFinite(settings.opacity)) {
    manager.opacity = Math.max(
      0,
      Math.min(1, settings.opacity)
    );
  }

  if (typeof settings.eraser === "boolean") {
    manager.eraser = settings.eraser;
  }

  if (Number.isFinite(settings.smoothing)) {
    manager.smoothing = Math.max(
      0,
      Math.min(0.9, settings.smoothing)
    );
  }

  if (Number.isFinite(settings.taper)) {
    manager.taper = Math.max(
      0,
      Math.min(1, settings.taper)
    );
  }
  
  state.refreshPaintUI?.();

  return true;
}

export function beginPaintStroke(state, partId, point) {
  const manager = state.paintManager;

  if (!manager || manager.currentStroke) return false;

  const part = state.parts.find(
    item => item.id === partId
  );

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

  const stroke = {
    id: `paint_${manager.nextId++}`,
    color: manager.color,
    size: manager.size,
    opacity: manager.opacity,
    eraser: manager.eraser,
    smoothing: manager.smoothing ?? 0.35,
    taper: manager.taper ?? 0.35,
    points: [{
      x: point.x,
      y: point.y
    }]
  };

  part.paintStrokes.push(stroke);

  manager.currentStroke = {
    partId,
    stroke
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

  const smoothing = Math.max(
    0,
    Math.min(
      0.9,
      current.stroke.smoothing ?? 0
    )
  );

  // 手ブレ補正
  const target = {
    x:
      previous.x +
      (point.x - previous.x) * (1 - smoothing),

    y:
      previous.y +
      (point.y - previous.y) * (1 - smoothing)
  };

  const dx = target.x - previous.x;
  const dy = target.y - previous.y;

  const distance = Math.hypot(dx, dy);

  if (distance < 0.35) {
    return false;
  }

  // ブラシサイズに合わせて補間
  const brushSize = Math.max(
    1,
    current.stroke.size || 1
  );

  const spacing = Math.max(
    0.8,
    Math.min(4, brushSize * 0.2)
  );

  const steps = Math.max(
    1,
    Math.ceil(distance / spacing)
  );

  const safeSteps = Math.min(steps, 1000);

  for (let i = 1; i <= safeSteps; i++) {
    const ratio = i / safeSteps;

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
    part.paintStrokes =
      part.paintStrokes.filter(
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
