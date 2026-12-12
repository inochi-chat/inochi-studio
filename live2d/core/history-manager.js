
// live2d/core/history-manager.js

// 編集履歴の管理

const MAX_HISTORY = 50;

// データを複製
function cloneValue(value) {
  if (value === null || typeof value !== "object") {
    return value;
  }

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
    selectedParameterId: state.selectedParameterId,

    // アニメーション管理状態
    animationManager: cloneValue(
      state.animationManager || null
    ),

    currentAnimationId: state.currentAnimationId,
    currentFrame: state.currentFrame,
    playback: false,

    // キャンバス状態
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
    state.history = [];
    state.historyIndex = -1;
  }

  const snapshot = createSnapshot(state);

  // Undo後に編集した場合は未来の履歴を削除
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

// IDの次の番号を取得
function getNextId(items, prefix) {
  let maxId = 0;

  for (const item of items || []) {
    const match = String(item.id).match(
      new RegExp(`^${prefix}(\\d+)$`)
    );

    if (match) {
      maxId = Math.max(
        maxId,
        Number(match[1])
      );
    }
  }

  return maxId + 1;
}

// アニメーション管理状態を整える
function restoreAnimationManager(state, snapshot) {
  const saved = cloneValue(
    snapshot.animationManager
  );

  if (!saved) {
    state.animationManager = {
      nextId: 1,
      selectedAnimationId: null,
      currentTime: 0,
      duration: 5,
      playing: false,
      loop: true
    };
  } else {
    state.animationManager = {
      nextId: saved.nextId || 1,
      selectedAnimationId: saved.selectedAnimationId,
      currentTime: saved.currentTime || 0,
      duration: saved.duration || 5,
      playing: false,
      loop: saved.loop !== false
    };
  }

  const selected = state.animations.find(
    animation =>
      animation.id ===
      state.animationManager.selectedAnimationId
  );

  // 選択中のアニメーションが存在しない場合
  if (!selected) {
    const fallback = state.animations[0] || null;

    state.animationManager.selectedAnimationId =
      fallback?.id || null;

    state.animationManager.currentTime = 0;

    state.animationManager.duration =
      fallback?.duration || 5;

    state.animationManager.loop =
      fallback?.loop !== false;

    return;
  }

  state.animationManager.duration =
    selected.duration;

  state.animationManager.currentTime = Math.max(
    0,
    Math.min(
      selected.duration,
      state.animationManager.currentTime
    )
  );

  state.animationManager.loop =
    selected.loop !== false;

  // アニメーションIDの重複を防ぐ
  const maxId = state.animations.reduce(
    (max, animation) => {
      const match = String(animation.id).match(
        /^animation_(\d+)$/
      );

      return match
        ? Math.max(max, Number(match[1]))
        : max;
    },
    0
  );

  state.animationManager.nextId = Math.max(
    state.animationManager.nextId,
    maxId + 1
  );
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
  state.selectedParameterId =
    snapshot.selectedParameterId;

  state.currentAnimationId =
    snapshot.currentAnimationId;

  state.currentFrame =
    snapshot.currentFrame ?? 0;

  // 再生中の状態は復元せず停止する
  state.playback = false;

  restoreAnimationManager(state, snapshot);

  state.zoom = snapshot.zoom;
  state.panX = snapshot.panX;
  state.panY = snapshot.panY;

  state.project = cloneValue(snapshot.project);

  // 各マネージャーのIDを更新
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

  // 選択状態と画面を更新
  state.refreshPartList?.();
  state.refreshAnimationSelect?.();

  state.requestRender?.();
  state.requestTimelineRender?.();

  updateHistoryButtons(state);
}

// 元に戻す
export function undo(state) {
  if (
    !Array.isArray(state.history) ||
    state.historyIndex <= 0
  ) {
    return false;
  }

  state.historyIndex--;

  restoreSnapshot(
    state,
    state.history[state.historyIndex]
  );

  return true;
}

// やり直す
export function redo(state) {
  if (
    !Array.isArray(state.history) ||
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
      !Array.isArray(state.history) ||
      state.historyIndex <= 0;
  }

  if (redoButton) {
    redoButton.disabled =
      !Array.isArray(state.history) ||
      state.historyIndex >=
        state.history.length - 1;
  }
}
