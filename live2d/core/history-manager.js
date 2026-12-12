// 編集履歴の管理

const MAX_HISTORY = 50;

// データを複製する
function cloneValue(value) {
  if (value === null || typeof value !== "object") {
    return value;
  }

  // 画像などのDOMオブジェクトは参照を維持
  if (
    typeof HTMLImageElement !== "undefined" &&
    value instanceof HTMLImageElement
  ) {
    return value;
  }

  if (
    typeof HTMLCanvasElement !== "undefined" &&
    value instanceof HTMLCanvasElement
  ) {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map(cloneValue);
  }

  const result = {};

  for (const key of Object.keys(value)) {
    result[key] = cloneValue(value[key]);
  }

  return result;
}

// 現在の状態を保存
function createSnapshot(state) {
  return {
    parts: cloneValue(state.parts || []),
    images: cloneValue(state.images || []),
    meshes: cloneValue(state.meshes || []),
    deformers: cloneValue(state.deformers || []),
    parameters: cloneValue(state.parameters || []),
    bindings: cloneValue(state.bindings || []),
    animations: cloneValue(state.animations || []),

    selectedPartId: state.selectedPartId,

    zoom: state.zoom,
    panX: state.panX,
    panY: state.panY,

    project: cloneValue(state.project)
  };
}

// 履歴を初期化
export function initializeHistory(state) {
  state.history = [];
  state.historyIndex = -1;

  recordHistory(state);

  console.log("History Manager: Ready");
}

// 履歴を記録
export function recordHistory(state) {
  if (!Array.isArray(state.history)) {
    initializeHistory(state);
    return;
  }

  const snapshot = createSnapshot(state);

  // Undo後に編集した場合、未来の履歴を削除
  state.history = state.history.slice(
    0,
    state.historyIndex + 1
  );

  state.history.push(snapshot);

  // 履歴数を制限
  if (state.history.length > MAX_HISTORY) {
    state.history.shift();
  }

  state.historyIndex = state.history.length - 1;

  if (state.project) {
    state.project.modified = true;
  }

  updateHistoryButtons(state);
}

// 保存状態を復元
function restoreSnapshot(state, snapshot) {
  state.parts = cloneValue(snapshot.parts);
  state.images = cloneValue(snapshot.images);
  state.meshes = cloneValue(snapshot.meshes);
  state.deformers = cloneValue(snapshot.deformers);
  state.parameters = cloneValue(snapshot.parameters);
  state.bindings = cloneValue(snapshot.bindings);
  state.animations = cloneValue(snapshot.animations);

  state.selectedPartId = snapshot.selectedPartId;

  state.zoom = snapshot.zoom;
  state.panX = snapshot.panX;
  state.panY = snapshot.panY;

  state.project = cloneValue(snapshot.project);

  if (state.partManager) {
    state.partManager.selectedPartId =
      state.selectedPartId;

    state.partManager.nextId =
      getNextId(state.parts, "part_");
  }

  if (state.meshManager) {
    state.meshManager.nextId =
      getNextId(state.meshes, "mesh_");
  }

  if (state.imageManager) {
    state.imageManager.nextId =
      getNextId(state.images, "image_");
  }

  state.refreshPartList?.();
  state.requestRender?.();
  state.requestTimelineRender?.();
}

// IDの次の番号を取得
function getNextId(items, prefix) {
  let maxId = 0;

  for (const item of items || []) {
    const match = String(item.id).match(
      new RegExp(`^${prefix}(\\d+)$`)
    );

    if (match) {
      maxId = Math.max(maxId, Number(match[1]));
    }
  }

  return maxId + 1;
}

// 元に戻す
export function undo(state) {
  if (state.historyIndex <= 0) {
    return false;
  }

  state.historyIndex--;

  restoreSnapshot(
    state,
    state.history[state.historyIndex]
  );

  updateHistoryButtons(state);

  return true;
}

// やり直す
export function redo(state) {
  if (
    state.historyIndex >=
    state.history.length - 1
  ) {
    return false;
  }

  state.historyIndex++;

  restoreSnapshot(
    state,
    state.history[state.historyIndex]
  );

  updateHistoryButtons(state);

  return true;
}

// ボタン状態を更新
export function updateHistoryButtons(state) {
  const undoButton =
    document.getElementById("undoButton");

  const redoButton =
    document.getElementById("redoButton");

  if (undoButton) {
    undoButton.disabled =
      state.historyIndex <= 0;
  }

  if (redoButton) {
    redoButton.disabled =
      state.historyIndex >=
      state.history.length - 1;
  }
}
