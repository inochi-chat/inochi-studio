
import { getParameterById } from "./parameter-manager.js?v=10100";
import { getDeformerById } from "../deformers/deformer-manager.js?v=10100";
import { getMeshById } from "../mesh/mesh-manager.js?v=10100";
import { getPartById } from "../parts/part-manager.js?v=10100";

const TARGET_TYPES = ["deformer", "mesh", "part", "bone"];

// Stage 5: 骨連動（targetType:"bone"）は描画時オフセット方式。
// パラメータ値から骨の回転オフセット（度）を計算するだけで、
// bone.rotation・レスト座標・ウェイト・履歴には一切書き込まない。
// 描画側が computeBoneRotationOffsets の結果を computeBonePoses へ渡す。
// 分離ガード用マーカー（後続ファイルが namespace import で確認する）。
export const BONE_BINDING_STAGE5 = true;

// 1骨あたりのパラメータ駆動オフセット合計の上限（度）。
// bone-model.js の BONE_ROTATION_OFFSET_LIMIT と同値に保つこと
// （古い bone-model キャッシュで名前付き import が落ちないよう、
// ここでは import せず定数を持つ。computeBonePoses 側でも再クランプ）。
export const BONE_ROTATION_OFFSET_LIMIT = 60;

const DEFORMER_PROPERTIES = [
  "x", "y", "rotation",
  "scaleX", "scaleY", "width", "height"
];

const PART_PROPERTIES = [
  "x", "y", "rotation",
  "scaleX", "scaleY", "opacity"
];

const MESH_PROPERTIES = ["x", "y"];

// 骨連動は当面ローカル回転のみ。
const BONE_PROPERTIES = ["rotation"];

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

  const property = options.property ||
    (targetType === "bone" ? "rotation" : "x");

  if (!isAllowedProperty(targetType, property)) {
    throw new Error("このプロパティには連動できません");
  }

  const inputMin = options.inputMin ?? parameter.min;
  const inputMax = options.inputMax ?? parameter.max;
  // 骨連動の出力は回転オフセット（度）。既定は最小側 -10°／最大側 +10°。
  // 逆向きは outputMin を正・outputMax を負にして表現する。
  const outputMin = options.outputMin ?? (targetType === "bone" ? -10 : 0);
  const outputMax = options.outputMax ?? (targetType === "bone" ? 10 : 100);

  if (
    ![inputMin, inputMax, outputMin, outputMax].every(Number.isFinite) ||
    inputMin >= inputMax
  ) {
    throw new Error("連動範囲が正しくありません");
  }

  // 骨連動だけ、基準パラメータ値 neutralValue を持つ。
  // この値ではオフセットが必ず 0° になる（区分線形）。
  // 既定はパラメータの defaultValue。範囲外・異常値は拒否する。
  let neutralValue = null;

  if (targetType === "bone") {
    neutralValue = options.neutralValue ??
      (Number.isFinite(parameter.defaultValue)
        ? parameter.defaultValue
        : inputMin);

    if (
      !Number.isFinite(neutralValue) ||
      neutralValue < inputMin ||
      neutralValue > inputMax
    ) {
      throw new Error("基準値が連動範囲の外です");
    }

    // 同じ骨×同じパラメータの重複連動は作らない
    // （無効化されたものも含む。角度を変える場合は既存連動を編集する）。
    const duplicate = state.bindings.some(binding =>
      binding &&
      binding.targetType === "bone" &&
      binding.targetId === targetId &&
      binding.parameterId === parameter.id &&
      binding.property === property
    );

    if (duplicate) {
      throw new Error("この骨には同じパラメータの連動がすでにあります");
    }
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

  if (targetType === "bone") {
    binding.neutralValue = neutralValue;
  }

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

  if (targetType === "bone") {
    return (state.bones || []).find(
      bone => bone && bone.id === targetId
    ) || null;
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

  if (targetType === "bone") {
    return BONE_PROPERTIES.includes(property);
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
  outputMax,
  neutralValue
) {
  const binding = getBindingById(state, bindingId);

  if (
    !binding ||
    ![inputMin, inputMax, outputMin, outputMax].every(Number.isFinite) ||
    inputMin >= inputMax
  ) {
    return false;
  }

  // 骨連動は基準値も範囲内であること。neutralValue 省略時は
  // 現在の基準値を維持し、新しい範囲から外れる場合は変更しない。
  let nextNeutralValue = null;

  if (binding.targetType === "bone") {
    nextNeutralValue = neutralValue ?? binding.neutralValue;

    if (
      !Number.isFinite(nextNeutralValue) ||
      nextNeutralValue < inputMin ||
      nextNeutralValue > inputMax
    ) {
      return false;
    }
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

  if (binding.targetType === "bone") {
    binding.neutralValue = nextNeutralValue;
  }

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

// 骨連動1件分の回転オフセット（度）を計算する純粋関数。
// neutralValue（基準値）で必ず 0°、inputMin で outputMin、
// inputMax で outputMax になる区分線形。範囲外の値は端へ寄せる。
// 逆向きは outputMin 正・outputMax 負で表現できる。
// 異常な連動・値では null（呼び出し側で無視する）。
export function calculateBoneBindingOffset(binding, parameterValue) {
  if (
    !binding ||
    binding.targetType !== "bone" ||
    binding.property !== "rotation" ||
    !Number.isFinite(parameterValue) ||
    ![
      binding.inputMin,
      binding.inputMax,
      binding.outputMin,
      binding.outputMax,
      binding.neutralValue
    ].every(Number.isFinite) ||
    binding.inputMin >= binding.inputMax ||
    binding.neutralValue < binding.inputMin ||
    binding.neutralValue > binding.inputMax
  ) {
    return null;
  }

  const value = Math.max(
    binding.inputMin,
    Math.min(binding.inputMax, parameterValue)
  );

  let offset;

  if (value <= binding.neutralValue) {
    const range = binding.neutralValue - binding.inputMin;
    offset = range > 0
      ? binding.outputMin * (binding.neutralValue - value) / range
      : 0;
  } else {
    const range = binding.inputMax - binding.neutralValue;
    offset = range > 0
      ? binding.outputMax * (value - binding.neutralValue) / range
      : 0;
  }

  if (!Number.isFinite(offset)) return null;

  const rounded = Math.round(offset * 10000) / 10000;
  return rounded === 0 ? 0 : rounded;
}

// 有効な骨連動を走査し、骨ID→回転オフセット合計（度）の Map を返す
// 純粋関数。state・骨・ウェイト・履歴には一切書き込まない。
// 複数パラメータが同じ骨を動かす場合は単純加算し、合計を
// ±BONE_ROTATION_OFFSET_LIMIT へクランプする。
// 無効な連動、存在しない骨・パラメータ、異常値、ロック中の骨は
// 無視する（ロックは computeBonePoses 側でも無視される二重の安全策）。
// 同じ骨×同じパラメータの重複が保存データにあっても、最初の1件だけ
// 数えて二重加算しない。合計 0° の骨は Map に入れない
// （描画側の恒等ショートカットがそのまま効く）。
export function computeBoneRotationOffsets(state) {
  const offsets = new Map();

  if (!state || !Array.isArray(state.bindings)) {
    return offsets;
  }

  const bones = Array.isArray(state.bones) ? state.bones : [];
  const seen = new Set();

  for (const binding of state.bindings) {
    if (
      !binding ||
      binding.targetType !== "bone" ||
      binding.property !== "rotation" ||
      !binding.enabled
    ) {
      continue;
    }

    const key = `${binding.parameterId}\u0000${binding.targetId}`;

    if (seen.has(key)) continue;
    seen.add(key);

    const bone = bones.find(
      item => item && item.id === binding.targetId
    );

    if (!bone || bone.locked) continue;

    const parameter = getParameterById(
      state,
      binding.parameterId
    );

    if (!parameter) continue;

    const offset = calculateBoneBindingOffset(
      binding,
      parameter.value
    );

    if (offset === null || offset === 0) continue;

    offsets.set(
      binding.targetId,
      (offsets.get(binding.targetId) || 0) + offset
    );
  }

  for (const [boneId, total] of offsets) {
    const clamped = Math.max(
      -BONE_ROTATION_OFFSET_LIMIT,
      Math.min(BONE_ROTATION_OFFSET_LIMIT, total)
    );
    const rounded = Math.round(clamped * 10000) / 10000;

    if (rounded === 0) {
      offsets.delete(boneId);
    } else {
      offsets.set(boneId, rounded);
    }
  }

  return offsets;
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

  // 骨連動は描画時オフセット方式。対象プロパティへ絶対値を書く
  // この経路には乗せず、骨データへ一切書き込まない
  // （自動モーションが毎フレーム呼んでも不変）。
  // 実際の駆動は描画側が computeBoneRotationOffsets で行う。
  if (binding.targetType === "bone") return false;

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
