import { recordHistory } from "../core/history-manager.js?v=11700";

export function initializeMaskManager(state) {
  state.maskManager = {
    size: 20,
    mode: "hide",
    nextId: 1,
    currentStroke: null
  };

  for (const part of state.parts || []) {
    if (!Array.isArray(part.maskStrokes)) {
      part.maskStrokes = [];
    }
  }
}

// マスク設定
export function setMaskSettings(state, settings = {}) {
  const manager = state.maskManager;
  if (!manager) return false;

  if (Number.isFinite(settings.size)) {
    manager.size = Math.max(1, Math.min(200, settings.size));
  }

  if (settings.mode === "hide" || settings.mode === "reveal") {
    manager.mode = settings.mode;
  }

  return true;
}

// マスク描画開始
export function beginMaskStroke(state, partId, point) {
  const manager = state.maskManager;
  const part = state.parts.find(item => item.id === partId);

  if (
    !manager ||
    manager.currentStroke ||
    !part ||
    !part.image ||
    !part.visible ||
    part.locked
  ) {
    return false;
  }

  if (!Array.isArray(part.maskStrokes)) {
    part.maskStrokes = [];
  }

  if (
    !Number.isFinite(point?.x) ||
    !Number.isFinite(point?.y)
  ) {
    return false;
  }

  recordHistory(state);

  const stroke = {
    id: `mask_${manager.nextId++}`,
    mode: manager.mode,
    size: manager.size,
    points: [{ x: point.x, y: point.y }]
  };

  part.maskStrokes.push(stroke);
  manager.currentStroke = { partId, stroke };

  state.project.modified = true;
  state.requestRender?.();

  return true;
}

// マスク描画中
export function appendMaskPoint(state, point) {
  const current = state.maskManager?.currentStroke;
  if (!current) return false;

  if (
    !Number.isFinite(point?.x) ||
    !Number.isFinite(point?.y)
  ) {
    return false;
  }

  const points = current.stroke.points;
  const previous = points[points.length - 1];

  if (
    Math.hypot(
      point.x - previous.x,
      point.y - previous.y
    ) < 0.5
  ) {
    return false;
  }

  points.push({
    x: point.x,
    y: point.y
  });

  state.project.modified = true;
  state.requestRender?.();

  return true;
}

// マスク描画終了
export function endMaskStroke(state) {
  const manager = state.maskManager;
  if (!manager?.currentStroke) return false;

  manager.currentStroke = null;

  recordHistory(state);
  state.project.modified = true;
  state.requestRender?.();

  return true;
}

// 選択パーツのマスクを全消去
export function clearPartMask(state, partId) {
  const part = state.parts.find(item => item.id === partId);

  if (!part || !part.maskStrokes?.length) {
    return false;
  }

  recordHistory(state);
  part.maskStrokes = [];
  recordHistory(state);

  state.project.modified = true;
  state.requestRender?.();

  return true;
}
