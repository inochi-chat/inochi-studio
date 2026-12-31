
// live2d/core/history-manager.js

// ?v=9000: グループ作成・解除・移動・表示切替をUndo対象にする
import {
  normalizeMoveGroups
} from "../parts/part-move-groups.js?v=11700";

// ボーン Stage 1: 骨もUndo対象にする
// ボーン Stage 2: 角度（rotation）もスナップショット・復元を通る
// （normalizeBones が角度を正規化する。旧スナップショットは0°として読む）。
// ボーン Stage 3: 頂点ウェイトもメッシュ複製でスナップショットを通り、
// 復元時に normalizeMeshesBoneWeights で孤児・不正値を正規化する。
// 自身のURLは参照側 ?v=10100 据え置き（bone-ui がマーカーで反映確認）。
import {
  normalizeBones
} from "../bones/bone-model.js?v=11700";
import {
  normalizeMeshesBoneWeights
} from "../bones/bone-skinning.js?v=11700";

export const BONE_STAGE1 = true;
export const BONE_STAGE2 = true;
export const BONE_STAGE3 = true;

const MAX_HISTORY = 50;

// データを複製
function cloneValue(value, seen = new WeakMap()) {
  if (value === null || typeof value !== "object") {
    return value;
  }

  // 循環参照で履歴記録ごと落ちないようにする
  if (seen.has(value)) return seen.get(value);

  // 型付き配列はそのまま複製（通常オブジェクト化すると壊れる）
  if (ArrayBuffer.isView(value)) {
    return value.slice();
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
    const result = [];
    seen.set(value, result);
    for (const item of value) result.push(cloneValue(item, seen));
    return result;
  }

  const result = {};
  seen.set(value, result);

  for (const key of Object.keys(value)) {
    result[key] = cloneValue(value[key], seen);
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
    expressions: cloneValue(state.expressions || []),
    bindings: cloneValue(state.bindings || []),
    animations: cloneValue(state.animations || []),
    partGroups: cloneValue(state.partGroups || []),
    moveGroups: cloneValue(state.moveGroups || []),
    selectedMoveGroupId: state.selectedMoveGroupId ?? null,
    bones: cloneValue(state.bones || []),
    selectedBoneId: state.selectedBoneId ?? null,

    // レイヤーの全設定を保存
    paintLayers: cloneValue(state.paintLayers || []),
    activePaintLayerId: state.activePaintLayerId,

    selectedPartId: state.selectedPartId,
    selectedParameterId:
      state.parameterManager?.selectedParameterId ?? null,
    selectedMeshId:
      state.meshManager?.selectedMeshId ?? null,
    selectedImageId:
      state.imageManager?.selectedImageId ?? null,
    selectedDeformerId:
      state.deformerManager?.selectedDeformerId ?? null,

    animationManager: cloneValue(
      state.animationManager || null
    ),

    currentAnimationId: state.currentAnimationId,
    currentFrame: state.currentFrame,

    zoom: state.zoom,
    panX: state.panX,
    panY: state.panY,

    project: cloneValue(state.project)
  };
}

// 次のID番号を取得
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

// 再生処理を停止
function stopPlayback(state) {
  const controller = state.playbackController;

  if (controller) {
    controller.playing = false;
    controller.lastTimestamp = null;

    if (controller.animationFrameId !== null) {
      cancelAnimationFrame(controller.animationFrameId);
      controller.animationFrameId = null;
    }
  }

  state.playback = false;

  if (state.animationManager) {
    state.animationManager.playing = false;
  }
}

// アニメーション管理状態を復元
function restoreAnimationManager(state, snapshot) {
  const saved = cloneValue(snapshot.animationManager);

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

  if (!selected) {
    const fallback = state.animations[0] || null;

    state.animationManager.selectedAnimationId =
      fallback?.id || null;

    state.animationManager.currentTime = 0;
    state.animationManager.duration =
      fallback?.duration || 5;
    state.animationManager.loop =
      fallback?.loop !== false;
  } else {
    state.animationManager.duration = selected.duration;

    state.animationManager.currentTime = Math.max(
      0,
      Math.min(
        selected.duration,
        state.animationManager.currentTime
      )
    );

    state.animationManager.loop =
      selected.loop !== false;
  }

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

  if (state.playbackController) {
    state.playbackController.currentTime =
      state.animationManager.currentTime;
  }
}

// ペイントレイヤーの設定を正規化
function normalizePaintLayers(layers) {
  const source = Array.isArray(layers)
    ? cloneValue(layers)
    : [];

  const usedIds = new Set();

  const result = source
    .filter(layer => {
      if (
        !layer ||
        typeof layer.id !== "string" ||
        !layer.id.trim() ||
        usedIds.has(layer.id)
      ) {
        return false;
      }

      usedIds.add(layer.id);
      return true;
    })
    .map((layer, index) => ({
      ...layer,

      id: layer.id,
      name: String(
        layer.name || `レイヤー ${index + 1}`
      ).slice(0, 30),

      visible: layer.visible !== false,

      opacity: Number.isFinite(layer.opacity)
        ? Math.max(0, Math.min(1, layer.opacity))
        : 1,

      blendMode: typeof layer.blendMode === "string"
        ? layer.blendMode
        : "source-over",

      clipToBelow: layer.clipToBelow === true,

      maskLayerId:
        typeof layer.maskLayerId === "string"
          ? layer.maskLayerId
          : null,

      maskInverted: layer.maskInverted === true
    }));

  if (result.length === 0) {
    result.push({
      id: "paint_layer_1",
      name: "レイヤー 1",
      visible: true,
      opacity: 1,
      blendMode: "source-over",
      clipToBelow: false,
      maskLayerId: null,
      maskInverted: false
    });
  }

  const validIds = new Set(
    result.map(layer => layer.id)
  );

  for (const layer of result) {
    if (
      !layer.maskLayerId ||
      layer.maskLayerId === layer.id ||
      !validIds.has(layer.maskLayerId)
    ) {
      layer.maskLayerId = null;
      layer.maskInverted = false;
    }
  }

  return result;
}

// 保存状態を復元
function restoreSnapshot(state, snapshot) {
  stopPlayback(state);

  state.parts = cloneValue(snapshot.parts);
  state.images = cloneValue(snapshot.images);
  state.meshes = cloneValue(snapshot.meshes);
  state.deformers = cloneValue(snapshot.deformers);
  state.parameters = cloneValue(snapshot.parameters);
  state.expressions = cloneValue(snapshot.expressions || []);
  state.bindings = cloneValue(snapshot.bindings);
  state.animations = cloneValue(snapshot.animations);
  if (Array.isArray(snapshot.partGroups) && snapshot.partGroups.length) {
    state.partGroups = cloneValue(snapshot.partGroups);
  }
  // ?v=9000: グループ復元（旧スナップショットに無ければ空）
  state.moveGroups = normalizeMoveGroups(
    cloneValue(snapshot.moveGroups || []),
    new Set((state.parts || []).map(part => part.id)));
  state.selectedMoveGroupId =
    state.moveGroups.some(
      group => group.id === snapshot.selectedMoveGroupId)
      ? snapshot.selectedMoveGroupId
      : null;
  // ボーン Stage 1: 骨復元（旧スナップショットに無ければ空）
  state.bones = normalizeBones(
    cloneValue(snapshot.bones || []),
    new Set((state.parts || []).map(part => part.id)));
  state.selectedBoneId =
    state.bones.some(bone => bone.id === snapshot.selectedBoneId)
      ? snapshot.selectedBoneId
      : null;
  // ボーン Stage 3: 復元した骨に合わせて頂点ウェイトを正規化
  // （消えた骨への孤児ウェイト除去・合計の正規化。旧スナップショットは無変更）。
  normalizeMeshesBoneWeights(state.meshes || [], state.bones);

  // ペイントレイヤーを復元
  state.paintLayers = normalizePaintLayers(
    snapshot.paintLayers
  );

  const validLayerIds = new Set(
    state.paintLayers.map(layer => layer.id)
  );

  state.activePaintLayerId =
    validLayerIds.has(snapshot.activePaintLayerId)
      ? snapshot.activePaintLayerId
      : state.paintLayers[0].id;

  let maxPaintLayerId = 0;

  for (const layer of state.paintLayers) {
    const match = String(layer.id).match(
      /^paint_layer_(\d+)$/
    );

    if (match) {
      maxPaintLayerId = Math.max(
        maxPaintLayerId,
        Number(match[1])
      );
    }
  }

  state.paintLayerNextId = maxPaintLayerId + 1;

  // 古い描画キャッシュを破棄
  state.paintLayerCache?.clear();

  state.refreshPaintLayersUI?.();
  state.refreshPaintLayerEffectsUI?.();

  state.selectedPartId = snapshot.selectedPartId;

  state.currentAnimationId =
    snapshot.currentAnimationId;

  state.currentFrame =
    snapshot.currentFrame ?? 0;

  state.zoom = snapshot.zoom;
  state.panX = snapshot.panX;
  state.panY = snapshot.panY;

  state.project = cloneValue(snapshot.project);

  // パーツ管理
  if (state.partManager) {
    state.partManager.selectedPartId =
      state.selectedPartId;

    state.partManager.nextId =
      getNextId(state.parts, "part_");
  }

  // ペイント管理
  if (state.paintManager) {
    let maxPaintId = 0;

    for (const part of state.parts) {
      for (const stroke of part.paintStrokes || []) {
        const match = String(stroke.id).match(
          /^paint_(\d+)$/
        );

        if (match) {
          maxPaintId = Math.max(
            maxPaintId,
            Number(match[1])
          );
        }
      }
    }

    state.paintManager.nextId = maxPaintId + 1;
    state.paintManager.currentStroke = null;

    state.refreshPaintUI?.();
  }

  // メッシュ管理
  if (state.meshManager) {
    state.meshManager.nextId =
      getNextId(state.meshes, "mesh_");

    state.meshManager.selectedMeshId =
      state.meshes.some(
        item => item.id === snapshot.selectedMeshId
      )
        ? snapshot.selectedMeshId
        : null;
  }

  // 画像管理
  if (state.imageManager) {
    state.imageManager.nextId =
      getNextId(state.images, "image_");

    state.imageManager.selectedImageId =
      state.images.some(
        item => item.id === snapshot.selectedImageId
      )
        ? snapshot.selectedImageId
        : state.images[0]?.id || null;
  }

  // パラメータ管理
  if (state.parameterManager) {
    state.parameterManager.nextId =
      getNextId(state.parameters, "parameter_");

    state.parameterManager.selectedParameterId =
      state.parameters.some(
        item => item.id === snapshot.selectedParameterId
      )
        ? snapshot.selectedParameterId
        : state.parameters[0]?.id || null;
  }

  // 連動管理
  if (state.bindingManager) {
    state.bindingManager.nextId =
      getNextId(state.bindings, "binding_");
  }

  // デフォーマ管理
  if (state.deformerManager) {
    state.deformerManager.nextId =
      getNextId(state.deformers, "deformer_");

    state.deformerManager.selectedDeformerId =
      state.deformers.some(
        item => item.id === snapshot.selectedDeformerId
      )
        ? snapshot.selectedDeformerId
        : null;
  }

  // アニメーション管理
  restoreAnimationManager(state, snapshot);

  // メッシュ編集の選択状態を解除
  if (state.meshEditor) {
    state.meshEditor.selectedVertexIndex = null;
    state.meshEditor.selectedTriangleId = null;
  }

  // キーフレーム選択を解除
  if (state.keyframeEditor) {
    state.keyframeEditor.selectedKeyframes = [];
    state.keyframeEditor.dragging = false;
  }

  // 画面を更新
  state.refreshPartList?.();
  state.refreshDeformerList?.();
  state.refreshAnimationSelect?.();
  state.refreshTrackUI?.();
  state.refreshInterpolationUI?.();
  state.refreshKeyframeControlsUI?.();
  state.refreshExpressionUI?.();
  state.refreshBoneUI?.();

  state.requestRender?.();
  state.requestTimelineRender?.();

  updateHistoryButtons(state);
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
  // 同一スナップショットの連続記録 (前後2回記録) でUndoが空振りしないよう除去
  try {
    const key = JSON.stringify(snapshot, (k, v) =>
      (typeof HTMLImageElement !== "undefined" && v instanceof HTMLImageElement) ||
      (typeof HTMLCanvasElement !== "undefined" && v instanceof HTMLCanvasElement)
        ? "[img]" : v);
    if (state._lastHistoryKey === key && state.historyIndex === state.history.length - 1) {
      updateHistoryButtons(state);
      return;
    }
    state._lastHistoryKey = key;
  } catch {}
  state.history = state.history.slice(
    0,
    state.historyIndex + 1
  );

  state.history.push(snapshot);

  if (state.history.length > MAX_HISTORY) {
    state.history.shift();
  }

  state.historyIndex = state.history.length - 1;

  if (state.project) {
    state.project.modified = true;
  }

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
    state.historyIndex >= state.history.length - 1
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

// 履歴ボタンの状態を更新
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
