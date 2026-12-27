
import { getParameterById } from "./parameter-manager.js?v=10100";
import { getDeformerById } from "../deformers/deformer-manager.js?v=10100";
import { getMeshById } from "../mesh/mesh-manager.js?v=10100";
import { getPartById } from "../parts/part-manager.js?v=10100";

const TARGET_TYPES = ["deformer", "mesh", "part"];

const DEFORMER_PROPERTIES = [
  "x", "y", "rotation",
  "scaleX", "scaleY", "width", "height"
];

const PART_PROPERTIES = [
  "x", "y", "rotation",
  "scaleX", "scaleY", "opacity"
];

const MESH_PROPERTIES = ["x", "y"];

function getNextBindingId(bindings) {
  let maxId = 0;

  for (const binding of bindings || []) {
    const match = String(binding.id).match(/^binding_(\d+)$/);

    if (match) {
      maxId = Math.max(maxId, Number(match[1]));
    }
  }

  return maxId + 1;
}

export function initializeParameterBinding(state) {
  if (!Array.isArray(state.bindings)) {
    state.bindings = [];
  }

  state.bindingManager = {
    nextId: getNextBindingId(state.bindings)
  };

  console.log("Parameter Binding: Ready");
}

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

  const target = getTarget(state, targetType, targetId);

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
    ![inputMin, inputMax, outputMin, outputMax].every(Number.isFinite) ||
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

  if (targetType === "mesh") {
    binding.meshBaseValue = calculateBindingValue(
      binding,
      parameter.value
    );

    binding.meshBaseVertices = captureMeshBaseVertices(
      target,
      property
    );
  }

  state.bindings.push(binding);
  markModified(state);

  return binding;
}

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

export function getBindingById(state, bindingId) {
  return (state.bindings || []).find(
    binding => binding.id === bindingId
  ) || null;
}

export function getBindingsByParameter(state, parameterId) {
  return (state.bindings || []).filter(
    binding => binding.parameterId === parameterId
  );
}

export function getBindingsByTarget(state, targetId) {
  return (state.bindings || []).filter(
    binding => binding.targetId === targetId
  );
}

export function removeBinding(state, bindingId) {
  if (!Array.isArray(state.bindings)) {
    return false;
  }

  const index = state.bindings.findIndex(
    binding => binding.id === bindingId
  );

  if (index === -1) return false;

  state.bindings.splice(index, 1);
  markModified(state);

  return true;
}

export function setBindingEnabled(state, bindingId, enabled) {
  const binding = getBindingById(state, bindingId);

  if (!binding) return false;

  binding.enabled = Boolean(enabled);
  markModified(state);

  return true;
}

export function setBindingRange(
  state,
  bindingId,
  inputMin,
  inputMax,
  outputMin,
  outputMax
) {
  const binding = getBindingById(state, bindingId);

  if (
    !binding ||
    ![inputMin, inputMax, outputMin, outputMax].every(Number.isFinite) ||
    inputMin >= inputMax
  ) {
    return false;
  }

  const target = getTarget(
    state,
    binding.targetType,
    binding.targetId
  );

  binding.inputMin = inputMin;
  binding.inputMax = inputMax;
  binding.outputMin = outputMin;
  binding.outputMax = outputMax;

  if (binding.targetType === "mesh" && target) {
    const parameter = getParameterById(
      state,
      binding.parameterId
    );

    binding.meshBaseValue = parameter
      ? calculateBindingValue(binding, parameter.value)
      : outputMin;

    binding.meshBaseVertices = captureMeshBaseVertices(
      target,
      binding.property
    );
  }

  markModified(state);

  return true;
}

export function calculateBindingValue(binding, parameterValue) {
  if (
    !binding ||
    !Number.isFinite(parameterValue) ||
    ![
      binding.inputMin,
      binding.inputMax,
      binding.outputMin,
      binding.outputMax
    ].every(Number.isFinite)
  ) {
    return null;
  }

  const inputRange = binding.inputMax - binding.inputMin;

  if (inputRange <= 0) return null;

  const ratio = Math.max(
    0,
    Math.min(
      1,
      (parameterValue - binding.inputMin) / inputRange
    )
  );

  const value =
    binding.outputMin +
    ratio * (binding.outputMax - binding.outputMin);

  return Number.isFinite(value) ? value : null;
}

function canApplyWithSoloLock(state, binding, target) {
  if (!state.soloLock) return true;

  const ownerPartId = binding.targetType === "part"
    ? target.id
    : target.partId;

  return ownerPartId === state.selectedPartId;
}

function applyDeformerBinding(target, binding, value) {
  if (target.locked) return false;

  if (!DEFORMER_PROPERTIES.includes(binding.property)) {
    return false;
  }

  if (typeof target[binding.property] !== "number") {
    // 復元データで未設定のことがある。既定値で初期化して連動を効かせる
    target[binding.property] =
      binding.property.startsWith("scale") ? 1 : 0;
  }
  if ((binding.property === "width" || binding.property === "height") && target.warp?.vertices) {
    const old = target[binding.property] || 1;
    const ratio = old ? value / old : 1;
    if (Number.isFinite(ratio) && ratio > 0) {
      for (const v of target.warp.vertices) {
        if (binding.property === "width") { v.x *= ratio; if (Number.isFinite(v.originalX)) v.originalX *= ratio; }
        else { v.y *= ratio; if (Number.isFinite(v.originalY)) v.originalY *= ratio; }
      }
    }
  }
  if (binding.property === "rotation") {
    const lo = target.minRotation, hi = target.maxRotation;
    if (Number.isFinite(lo)) value = Math.max(lo, value);
    if (Number.isFinite(hi)) value = Math.min(hi, value);
  }
  if ((binding.property === "scaleX" || binding.property === "scaleY") && value === 0) value = 0.001;
  target[binding.property] = value;
  return true;
}

// メッシュ連動開始時の頂点座標を保存
function captureMeshBaseVertices(target, property) {
  if (
    !target ||
    !Array.isArray(target.vertices)
  ) {
    return [];
  }

  return target.vertices.map((vertex, index) => ({
    id: vertex?.id ?? null,
    index,
    x: Number.isFinite(vertex?.x) ? vertex.x : 0,
    y: Number.isFinite(vertex?.y) ? vertex.y : 0
  }));
}

// 頂点の基準座標を取得
function getMeshBaseVertex(binding, vertex, index) {
  const bases = binding.meshBaseVertices;

  if (!Array.isArray(bases)) {
    return null;
  }

  if (vertex?.id != null) {
    const matched = bases.find(
      item => item.id === vertex.id
    );

    if (matched) return matched;
  }

  return bases.find(
    item => item.index === index
  ) || null;
}

// 元の頂点間隔を維持してメッシュ全体を移動
function applyMeshBinding(target, binding, value) {
  if (
    target.locked ||
    !MESH_PROPERTIES.includes(binding.property) ||
    !Array.isArray(target.vertices) ||
    target.vertices.length === 0
  ) {
    return false;
  }

  // 古い連動設定にも対応
  if (!Array.isArray(binding.meshBaseVertices)) {
    binding.meshBaseVertices = captureMeshBaseVertices(
      target,
      binding.property
    );
  }

  if (!Number.isFinite(binding.meshBaseValue)) {
    const parameter = null;
    binding.meshBaseValue = binding.outputMin;
  }

  const property = binding.property;
  const offset = value - binding.meshBaseValue;

  if (!Number.isFinite(offset)) {
    return false;
  }

  let changed = false;

  target.vertices.forEach((vertex, index) => {
    if (!vertex || vertex.locked) return;

    const base = getMeshBaseVertex(
      binding,
      vertex,
      index
    );

    if (!base) return;

    const originalValue = property === "x"
      ? base.x
      : base.y;

    if (!Number.isFinite(originalValue)) return;

    const nextValue = originalValue + offset;

    if (!Number.isFinite(nextValue)) return;

    vertex[property] = nextValue;
    changed = true;
  });

  return changed;
}

function applyPartBinding(target, binding, value) {
  if (target.locked) return false;

  if (!PART_PROPERTIES.includes(binding.property)) {
    return false;
  }

  if (typeof target[binding.property] !== "number") {
    // scaleY/opacity 未設定のパーツでも連動が無効にならないよう初期化
    target[binding.property] =
      binding.property.startsWith("scale") || binding.property === "opacity"
        ? 1 : 0;
  }

  target[binding.property] = value;

  return true;
}


export function applyBinding(state, bindingId) {
  const binding = getBindingById(state, bindingId);

  if (!binding || !binding.enabled) return false;

  const parameter = getParameterById(
    state,
    binding.parameterId
  );

  if (!parameter) return false;

  const target = getTarget(
    state,
    binding.targetType,
    binding.targetId
  );

  if (!target) return false;

  if (!canApplyWithSoloLock(state, binding, target)) {
    return false;
  }

  const value = calculateBindingValue(
    binding,
    parameter.value
  );

  if (value === null) return false;

  // 古いメッシュ連動設定を安全に引き継ぐ
  if (binding.targetType === "mesh") {
    if (!Array.isArray(binding.meshBaseVertices)) {
      binding.meshBaseVertices = captureMeshBaseVertices(
        target,
        binding.property
      );
    }

    if (!Number.isFinite(binding.meshBaseValue)) {
      // 現在の連動値を基準にすることで初回の位置ずれを防ぐ
      binding.meshBaseValue = value;
    }
  }

  let success = false;

  if (binding.targetType === "deformer") {
    success = applyDeformerBinding(target, binding, value);
  } else if (binding.targetType === "mesh") {
    success = applyMeshBinding(target, binding, value);
  } else if (binding.targetType === "part") {
    success = applyPartBinding(target, binding, value);
  }

  if (success) {
    markModified(state);
  }

  return success;
}


export function applyParameterBindings(state, parameterId) {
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

function markModified(state) {
  if (state.project) {
    state.project.modified = true;
  }
}
