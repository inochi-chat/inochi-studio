
import { getParameterById } from "./parameter-manager.js";
import { getDeformerById } from "../deformers/deformer-manager.js";
import { getMeshById } from "../mesh/mesh-manager.js";
import { getPartById } from "../parts/part-manager.js";

const TARGET_TYPES = [
  "deformer",
  "mesh",
  "part"
];

const DEFORMER_PROPERTIES = [
  "x",
  "y",
  "rotation",
  "scaleX",
  "scaleY",
  "width",
  "height"
];

const PART_PROPERTIES = [
  "x",
  "y",
  "rotation",
  "scaleX",
  "scaleY",
  "opacity"
];

const MESH_PROPERTIES = [
  "x",
  "y"
];

// IDの次の番号を取得
function getNextBindingId(bindings) {
  let maxId = 0;

  for (const binding of bindings || []) {
    const match = String(binding.id).match(
      /^binding_(\d+)$/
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

// 初期化
export function initializeParameterBinding(state) {
  if (!Array.isArray(state.bindings)) {
    state.bindings = [];
  }

  state.bindingManager = {
    nextId: getNextBindingId(state.bindings)
  };

  console.log("Parameter Binding: Ready");
}

// バインディングを作成
export function createBinding(state, options = {}) {
  if (!Array.isArray(state.bindings)) {
    state.bindings = [];
  }

  if (!state.bindingManager) {
    initializeParameterBinding(state);
  }

  const parameter = getParameterById(
    state,
    options.parameterId
  );

  if (!parameter) {
    throw new Error("パラメータが見つかりません");
  }

  const targetType = options.targetType || "deformer";

  if (!TARGET_TYPES.includes(targetType)) {
    throw new Error("対応していない連動先です");
  }

  const targetId = options.targetId;

  if (!targetId) {
    throw new Error("連動先が指定されていません");
  }

  const target = getTarget(
    state,
    targetType,
    targetId
  );

  if (!target) {
    throw new Error("連動先が見つかりません");
  }

  const property = options.property || "x";

  if (!isAllowedProperty(targetType, property)) {
    throw new Error("このプロパティには連動できません");
  }

  const inputMin = options.inputMin ?? parameter.min;
  const inputMax = options.inputMax ?? parameter.max;
  const outputMin = options.outputMin ?? 0;
  const outputMax = options.outputMax ?? 100;

  if (
    ![
      inputMin,
      inputMax,
      outputMin,
      outputMax
    ].every(Number.isFinite) ||
    inputMin >= inputMax
  ) {
    throw new Error("連動範囲が正しくありません");
  }

  const binding = {
    id: `binding_${state.bindingManager.nextId++}`,

    parameterId: parameter.id,

    targetType,
    targetId,

    property,

    inputMin,
    inputMax,

    outputMin,
    outputMax,

    enabled: true,

    createdAt: Date.now()
  };

  state.bindings.push(binding);

  markModified(state);

  return binding;
}

// 連動先を取得
function getTarget(state, targetType, targetId) {
  if (targetType === "deformer") {
    return getDeformerById(state, targetId);
  }

  if (targetType === "mesh") {
    return getMeshById(state, targetId);
  }

  if (targetType === "part") {
    return getPartById(state, targetId);
  }

  return null;
}

// 使用可能なプロパティか確認
function isAllowedProperty(targetType, property) {
  if (targetType === "deformer") {
    return DEFORMER_PROPERTIES.includes(property);
  }

  if (targetType === "mesh") {
    return MESH_PROPERTIES.includes(property);
  }

  if (targetType === "part") {
    return PART_PROPERTIES.includes(property);
  }

  return false;
}

// バインディングを取得
export function getBindingById(state, bindingId) {
  return (state.bindings || []).find(
    binding => binding.id === bindingId
  ) || null;
}

// パラメータに紐づくバインディングを取得
export function getBindingsByParameter(
  state,
  parameterId
) {
  return (state.bindings || []).filter(
    binding => binding.parameterId === parameterId
  );
}

// 連動先に紐づくバインディングを取得
export function getBindingsByTarget(state, targetId) {
  return (state.bindings || []).filter(
    binding => binding.targetId === targetId
  );
}

// バインディングを削除
export function removeBinding(state, bindingId) {
  if (!Array.isArray(state.bindings)) {
    return false;
  }

  const index = state.bindings.findIndex(
    binding => binding.id === bindingId
  );

  if (index === -1) {
    return false;
  }

  state.bindings.splice(index, 1);

  markModified(state);

  return true;
}

// バインディングの有効・無効を設定
export function setBindingEnabled(
  state,
  bindingId,
  enabled
) {
  const binding = getBindingById(
    state,
    bindingId
  );

  if (!binding) {
    return false;
  }

  binding.enabled = Boolean(enabled);

  markModified(state);

  return true;
}

// バインディングの範囲を設定
export function setBindingRange(
  state,
  bindingId,
  inputMin,
  inputMax,
  outputMin,
  outputMax
) {
  const binding = getBindingById(
    state,
    bindingId
  );

  if (
    !binding ||
    ![
      inputMin,
      inputMax,
      outputMin,
      outputMax
    ].every(Number.isFinite) ||
    inputMin >= inputMax
  ) {
    return false;
  }

  binding.inputMin = inputMin;
  binding.inputMax = inputMax;
  binding.outputMin = outputMin;
  binding.outputMax = outputMax;

  markModified(state);

  return true;
}

// パラメータ値から連動値を計算
export function calculateBindingValue(
  binding,
  parameterValue
) {
  if (
    !binding ||
    !Number.isFinite(parameterValue) ||
    !Number.isFinite(binding.inputMin) ||
    !Number.isFinite(binding.inputMax) ||
    !Number.isFinite(binding.outputMin) ||
    !Number.isFinite(binding.outputMax)
  ) {
    return null;
  }

  const inputRange =
    binding.inputMax - binding.inputMin;

  if (inputRange <= 0) {
    return null;
  }

  const ratio = Math.max(
    0,
    Math.min(
      1,
      (parameterValue - binding.inputMin) /
      inputRange
    )
  );

  const value =
    binding.outputMin +
    ratio * (binding.outputMax - binding.outputMin);

  return Number.isFinite(value) ? value : null;
}

// soloLockで連動可能な対象か確認
function canApplyWithSoloLock(state, binding, target) {
  if (!state.soloLock) {
    return true;
  }

  const ownerPartId =
    binding.targetType === "part"
      ? target.id
      : target.partId;

  return ownerPartId === state.selectedPartId;
}

// デフォーマーに連動値を適用
function applyDeformerBinding(target, binding, value) {
  if (target.locked) {
    return false;
  }

  if (!DEFORMER_PROPERTIES.includes(binding.property)) {
    return false;
  }

  if (
    typeof target[binding.property] !== "number"
  ) {
    return false;
  }

  target[binding.property] = value;

  return true;
}

// メッシュに連動値を適用
function applyMeshBinding(target, binding, value) {
  if (!MESH_PROPERTIES.includes(binding.property)) {
    return false;
  }

  if (!Array.isArray(target.vertices) || !target.vertices.length) {
    return false;
  }

  const originalProperty =
    `original${binding.property.toUpperCase()}`;

  let changed = false;

  for (const vertex of target.vertices) {
    if (!vertex || vertex.locked) {
      continue;
    }

    vertex[originalProperty] = value;
    changed = true;
  }

  return changed;
}

// パーツに連動値を適用
function applyPartBinding(target, binding, value) {
  if (target.locked) {
    return false;
  }

  if (!PART_PROPERTIES.includes(binding.property)) {
    return false;
  }

  if (
    typeof target[binding.property] !== "number"
  ) {
    return false;
  }

  target[binding.property] = value;

  return true;
}

// 個別バインディングを適用
export function applyBinding(state, bindingId) {
  const binding = getBindingById(
    state,
    bindingId
  );

  if (!binding || !binding.enabled) {
    return false;
  }

  const parameter = getParameterById(
    state,
    binding.parameterId
  );

  if (!parameter) {
    return false;
  }

  const target = getTarget(
    state,
    binding.targetType,
    binding.targetId
  );

  if (!target) {
    return false;
  }

  if (
    !canApplyWithSoloLock(
      state,
      binding,
      target
    )
  ) {
    return false;
  }

  const value = calculateBindingValue(
    binding,
    parameter.value
  );

  if (value === null) {
    return false;
  }

  let success = false;

  if (binding.targetType === "deformer") {
    success = applyDeformerBinding(
      target,
      binding,
      value
    );
  } else if (binding.targetType === "mesh") {
    success = applyMeshBinding(
      target,
      binding,
      value
    );
  } else if (binding.targetType === "part") {
    success = applyPartBinding(
      target,
      binding,
      value
    );
  }

  if (success) {
    markModified(state);
  }

  return success;
}

// パラメータに紐づく連動をすべて適用
export function applyParameterBindings(
  state,
  parameterId
) {
  const bindings = getBindingsByParameter(
    state,
    parameterId
  );

  let appliedCount = 0;

  for (const binding of bindings) {
    if (applyBinding(state, binding.id)) {
      appliedCount++;
    }
  }

  if (appliedCount > 0) {
    state.requestRender?.();
  }

  return appliedCount;
}

// プロジェクトの変更状態を更新
function markModified(state) {
  if (state.project) {
    state.project.modified = true;
  }
}
