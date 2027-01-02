
import { recordHistory } from "../core/history-manager.js?v=11700";

const DEFAULT_SETTINGS = {
  color: "#ff6699",
  size: 12,
  opacity: 1,
  eraser: false,
  smoothing: 0.35,
  taper: 0.35,
  brushShape: "round",
  pressureSensitivity: 1
};

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function getPressure(point) {
  return clamp(
    Number.isFinite(point?.pressure) && point.pressure > 0
      ? point.pressure
      : 1,
    0.1,
    1
  );
}

function getSymmetrySettings(state) {
  return {
    horizontal: Boolean(state.symmetryHorizontal),
    vertical: Boolean(state.symmetryVertical),
    centerX: Number.isFinite(state.symmetryCenterX)
      ? state.symmetryCenterX
      : 0,
    centerY: Number.isFinite(state.symmetryCenterY)
      ? state.symmetryCenterY
      : 0
  };
}

export function initializePaintManager(state) {
  state.paintManager = {
    ...DEFAULT_SETTINGS,
    nextId: 1,
    currentStroke: null
  };

  state.fillTolerance = clamp(
    Number(state.fillTolerance ?? 32),
    0,
    255
  );

  state.fillExpand = clamp(
    Number(state.fillExpand ?? 1),
    0,
    3
  );

  state.symmetryHorizontal = Boolean(state.symmetryHorizontal);
  state.symmetryVertical = Boolean(state.symmetryVertical);

  state.symmetryCenterX = Number.isFinite(state.symmetryCenterX) && state.symmetryCenterX !== 0
    ? state.symmetryCenterX
    : null;
  state.symmetryCenterY = Number.isFinite(state.symmetryCenterY) && state.symmetryCenterY !== 0
    ? state.symmetryCenterY
    : null;

  state.showSymmetryGuides = state.showSymmetryGuides !== false;

  state.parts.forEach(part => {
    if (!Array.isArray(part.paintStrokes)) {
      part.paintStrokes = [];
    }
  });

  state.refreshPaintUI?.();
  state.refreshSymmetryUI?.();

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

  if (
    settings.brushShape === "round" ||
    settings.brushShape === "square"
  ) {
    manager.brushShape = settings.brushShape;
  }

  if (Number.isFinite(settings.pressureSensitivity)) {
    manager.pressureSensitivity = clamp(
      settings.pressureSensitivity,
      0,
      1
    );
  }

  state.refreshPaintUI?.();
  state.requestRender?.();

  return true;
}

export function setSymmetrySettings(state, settings = {}) {
  if (typeof settings.horizontal === "boolean") {
    state.symmetryHorizontal = settings.horizontal;
  }

  if (typeof settings.vertical === "boolean") {
    state.symmetryVertical = settings.vertical;
  }

  if (Number.isFinite(settings.centerX)) {
    state.symmetryCenterX = clamp(
      settings.centerX,
      -100000,
      100000
    );
  }

  if (Number.isFinite(settings.centerY)) {
    state.symmetryCenterY = clamp(
      settings.centerY,
      -100000,
      100000
    );
  }

  if (typeof settings.showGuides === "boolean") {
    state.showSymmetryGuides = settings.showGuides;
  }

  state.refreshSymmetryUI?.();
  state.requestRender?.();

  return true;
}

export function getSymmetrySettingsForRender(state) {
  return getSymmetrySettings(state);
}

function createStrokePoint(point) {
  return {
    x: point.x,
    y: point.y,
    pressure: getPressure(point)
  };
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

  const firstPoint = createStrokePoint(point);
  const symmetry = getSymmetrySettings(state);

  const stroke = {
    layerId: state.activePaintLayerId || state.paintLayers?.[0]?.id || "paint_layer_1",
    id: `paint_${manager.nextId++}`,
    color: manager.color,
    size: manager.size,
    opacity: manager.opacity,
    eraser: manager.eraser,
    smoothing: manager.smoothing ?? 0.35,
    taper: manager.taper ?? 0.35,
    brushShape: manager.brushShape || "round",
    pressureSensitivity: manager.pressureSensitivity ?? 1,
    symmetry,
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

  const rawPoint = createStrokePoint(point);

  current.rawPoints.push(rawPoint);

  if (current.rawPoints.length > 3) {
    current.rawPoints.shift();
  }

  current.lastRawPoint = rawPoint;

  const recent = current.rawPoints;

  let totalWeight = 0;
  let averageX = 0;
  let averageY = 0;
  let averagePressure = 0;

  recent.forEach((item, index) => {
    const weight = index + 1;

    averageX += item.x * weight;
    averageY += item.y * weight;
    averagePressure += item.pressure * weight;
    totalWeight += weight;
  });

  averageX /= totalWeight;
  averageY /= totalWeight;
  averagePressure /= totalWeight;

  const smoothing = clamp(
    current.stroke.smoothing ?? 0.35,
    0,
    0.9
  );

  const brushSize = Math.max(
    1,
    current.stroke.size || 1
  );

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
      (averageY - previous.y) * follow,

    pressure: previous.pressure +
      (averagePressure - previous.pressure) * follow
  };

  const dx = target.x - previous.x;
  const dy = target.y - previous.y;
  const distance = Math.hypot(dx, dy);

  if (distance < 0.25) return false;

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
      y: previous.y + dy * ratio,
      pressure: clamp(
        previous.pressure +
        (target.pressure - previous.pressure) * ratio,
        0.1,
        1
      )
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

// ========================================
// 塗りつぶし（バケツ）
// ========================================

export function fillPartArea(
  state,
  partId,
  point,
  tolerance = 32
) {
  const manager = state.paintManager;
  const part = state.parts.find(item => item.id === partId);

  if (
    !manager ||
    !part ||
    !part.image ||
    part.locked ||
    !part.visible
  ) {
    return false;
  }

  const width = Math.floor(
    part.width ||
    part.image.naturalWidth ||
    part.image.width
  );

  const height = Math.floor(
    part.height ||
    part.image.naturalHeight ||
    part.image.height
  );

  if (!width || !height || width * height > 8000000) {
    return false;
  }

  const startX = Math.floor(point?.x);
  const startY = Math.floor(point?.y);

  if (
    !Number.isFinite(startX) ||
    !Number.isFinite(startY) ||
    startX < 0 ||
    startY < 0 ||
    startX >= width ||
    startY >= height
  ) {
    return false;
  }

  try {
    const sourceCanvas = document.createElement("canvas");
    sourceCanvas.width = width;
    sourceCanvas.height = height;

    const sourceContext = sourceCanvas.getContext("2d", {
      willReadFrequently: true
    });

    if (!sourceContext) return false;

    sourceContext.drawImage(
      part.image,
      0,
      0,
      width,
      height
    );

    const imageData = sourceContext.getImageData(
      0,
      0,
      width,
      height
    );

    const pixels = imageData.data;
    const total = width * height;
    const startIndex = startY * width + startX;
    const startOffset = startIndex * 4;

    const targetR = pixels[startOffset];
    const targetG = pixels[startOffset + 1];
    const targetB = pixels[startOffset + 2];
    const targetA = pixels[startOffset + 3];

    if (targetA < 16) return false;

    const limit = clamp(Number(tolerance), 0, 255);
    const limitSquared = limit * limit * 3;

    const visited = new Uint8Array(total);
    const queue = new Int32Array(total);

    let head = 0;
    let tail = 0;

    function matches(index) {
      const offset = index * 4;

      if (pixels[offset + 3] < 16) {
        return false;
      }

      const dr = pixels[offset] - targetR;
      const dg = pixels[offset + 1] - targetG;
      const db = pixels[offset + 2] - targetB;

      return (
        dr * dr +
        dg * dg +
        db * db <= limitSquared
      );
    }

    const matched = new Uint8Array(total);
    visited[startIndex] = 1;
    matched[startIndex] = 1;
    queue[tail++] = startIndex;

    while (head < tail) {
      const index = queue[head++];
      const x = index % width;
      const y = Math.floor(index / width);

      const neighbors = [];

      if (x > 0) neighbors.push(index - 1);
      if (x < width - 1) neighbors.push(index + 1);
      if (y > 0) neighbors.push(index - width);
      if (y < height - 1) neighbors.push(index + width);

      for (const next of neighbors) {
        if (visited[next]) continue;

        visited[next] = 1;

        if (matches(next)) {
          matched[next] = 1;
          queue[tail++] = next;
        }
      }
    }

    if (!tail) return false;

    const expand = clamp(
      Number(state.fillExpand ?? 1),
      0,
      3
    );

    let expanded = new Uint8Array(matched);

    for (let step = 0; step < expand; step++) {
      const next = new Uint8Array(expanded);

      for (let i = 0; i < total; i++) {
        if (!expanded[i]) continue;

        const x = i % width;
        const y = Math.floor(i / width);

        const neighbors = [];

        if (x > 0) neighbors.push(i - 1);
        if (x < width - 1) neighbors.push(i + 1);
        if (y > 0) neighbors.push(i - width);
        if (y < height - 1) neighbors.push(i + width);

        for (const neighbor of neighbors) {
          if (pixels[neighbor * 4 + 3] >= 16) {
            next[neighbor] = 1;
          }
        }
      }

      expanded = next;
    }

    visited.set(expanded);

    const runs = [];
    let runStart = -1;

    for (let i = 0; i <= total; i++) {
      const filled = i < total && visited[i] === 1;

      if (filled && runStart === -1) {
        runStart = i;
      }

      if (!filled && runStart !== -1) {
        runs.push(runStart, i - runStart);
        runStart = -1;
      }
    }

    if (!Array.isArray(part.paintStrokes)) {
      part.paintStrokes = [];
    }

    recordHistory(state);

    part.paintStrokes.push({
      layerId: state.activePaintLayerId || state.paintLayers?.[0]?.id || "paint_layer_1",
      id: `paint_${manager.nextId++}`,
      type: "fill",
      color: manager.color,
      opacity: manager.opacity,
      width,
      height,
      runs
    });

    state.project.modified = true;
    state.requestRender?.();

    recordHistory(state);

    return true;
  } catch (error) {
    console.error("塗りつぶしに失敗しました:", error);
    return false;
  }
}
