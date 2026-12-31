
import {
  setParameterValue,
  resetParameter,
  resetAllParameters
} from "./parameter-manager.js?v=10100";

import {
  applyParameterBindings,
  createBinding,
  getBindingsByParameter,
  setBindingEnabled,
  removeBinding
} from "./parameter-binding.js?v=11700";

// Stage 5: 骨連動のマーカーは名前空間経由で確認する。古い
// parameter-binding がキャッシュに残っていても名前付き import で
// モジュール全体が落ちず、骨連動の作成だけ止める分離ガードにする。
// 一覧表示・有効切替・削除は旧版でも汎用処理で安全に動く。
import * as parameterBinding from "./parameter-binding.js?v=11700";

function boneBindingReady() {
  return parameterBinding.BONE_BINDING_STAGE5 === true &&
    typeof parameterBinding.computeBoneRotationOffsets === "function";
}

const BONE_BINDING_WAIT_MESSAGE =
  "骨連動は更新反映待ちです。10分ほど待って画面を再読み込みしてね" +
  "（パーツ等の連動はそのまま使えます）";

import { getAllParts } from "../parts/part-manager.js?v=10100";
import { getAllDeformers } from "../deformers/deformer-manager.js?v=10100";
import { getAllMeshes } from "../mesh/mesh-manager.js?v=10100";
import { recordHistory } from "../core/history-manager.js?v=11700";

const TARGET_TYPES = [
  { value: "part", label: "パーツ" },
  { value: "deformer", label: "デフォーマー" },
  { value: "mesh", label: "メッシュ" },
  { value: "bone", label: "骨" }
];

const PROPERTY_OPTIONS = {
  part: [
    { value: "x", label: "横位置" },
    { value: "y", label: "縦位置" },
    { value: "rotation", label: "回転" },
    { value: "scaleX", label: "横の大きさ" },
    { value: "scaleY", label: "縦の大きさ" },
    { value: "opacity", label: "透明度" }
  ],
  deformer: [
    { value: "x", label: "横位置" },
    { value: "y", label: "縦位置" },
    { value: "rotation", label: "回転" },
    { value: "scaleX", label: "横の大きさ" },
    { value: "scaleY", label: "縦の大きさ" },
    { value: "width", label: "幅" },
    { value: "height", label: "高さ" }
  ],
  mesh: [
    { value: "x", label: "X座標" },
    { value: "y", label: "Y座標" }
  ],
  bone: [
    { value: "rotation", label: "回転オフセット" }
  ]
};

export function initializeParameterUI(state) {
  state.parameterUI = {
    container: document.getElementById("parameterList"),
    controls: new Map(),
    editingParameters: new Set()
  };

  if (!state.parameterUI.container) {
    console.warn("Parameter UI container was not found.");
    return false;
  }

  state.refreshExpressionUI = () => renderParameterUI(state);

  renderParameterUI(state);

  console.log("Parameter UI: Ready");
  return true;
}

export function renderParameterUI(state) {
  const container = state.parameterUI?.container;

  if (!container) return;

  container.replaceChildren();
  state.parameterUI.controls.clear();

  renderExpressionPresets(state, container);

  if (!Array.isArray(state.parameters) || state.parameters.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-message";
    empty.textContent = "パラメータがありません";
    container.appendChild(empty);
    return;
  }

  for (const parameter of state.parameters) {
    const item = document.createElement("div");
    item.className = "parameter-item";

    const header = document.createElement("div");
    header.className = "parameter-header";

    const name = document.createElement("span");
    name.className = "parameter-name";
    name.textContent = parameter.name;

    const value = document.createElement("span");
    value.className = "parameter-value";
    value.textContent = formatValue(parameter.value);

    const slider = document.createElement("input");
    slider.type = "range";
    slider.className = "parameter-slider";
    slider.min = String(parameter.min);
    slider.max = String(parameter.max);
    slider.step = String(parameter.step);
    slider.value = String(parameter.value);
    slider.disabled = parameter.locked;

    const beginEdit = () => {
      if (state.parameterUI.editingParameters.has(parameter.id)) {
        return;
      }

      state.parameterUI.editingParameters.add(parameter.id);
      recordHistory(state);
    };

    const finishEdit = () => {
      if (!state.parameterUI.editingParameters.has(parameter.id)) {
        return;
      }

      state.parameterUI.editingParameters.delete(parameter.id);
      recordHistory(state);
    };

    slider.addEventListener("pointerdown", beginEdit);
    slider.addEventListener("keydown", beginEdit);
    slider.addEventListener("change", finishEdit);
    slider.addEventListener("pointercancel", finishEdit);
    slider.addEventListener("blur", finishEdit);

    slider.addEventListener("input", () => {
      const nextValue = Number(slider.value);

      if (!setParameterValue(state, parameter.id, nextValue)) {
        return;
      }

      value.textContent = formatValue(parameter.value);

      applyParameterBindings(state, parameter.id);
      state.requestRender?.();
    });

    const resetButton = document.createElement("button");
    resetButton.type = "button";
    resetButton.className = "parameter-reset";
    resetButton.textContent = "↺";
    resetButton.title = "初期値に戻す";
    resetButton.disabled = parameter.locked;

    resetButton.addEventListener("click", () => {
      if (parameter.value === parameter.defaultValue) return;

      recordHistory(state);

      if (!resetParameter(state, parameter.id)) return;

      slider.value = String(parameter.value);
      value.textContent = formatValue(parameter.value);

      applyParameterBindings(state, parameter.id);

      recordHistory(state);
      state.project.modified = true;
      state.requestRender?.();
    });

    header.append(name, value);
    item.append(header, slider, resetButton);

    item.appendChild(createBindingPanel(state, parameter));
    item.appendChild(createBindingList(state, parameter));

    container.appendChild(item);

    state.parameterUI.controls.set(parameter.id, {
      slider,
      value,
      resetButton
    });
  }
}

function renderExpressionPresets(state, container) {
  if (!Array.isArray(state.expressions)) {
    state.expressions = [];
  }

  const panel = document.createElement("div");
  panel.className = "expression-presets";

  const title = document.createElement("div");
  title.textContent = "表情プリセット";
  title.className = "expression-presets-title";
  panel.appendChild(title);

  function applyExpression(values, useNames = false) {
    recordHistory(state);

    for (const [key, nextValue] of Object.entries(values || {})) {
      const parameter = useNames
        ? state.parameters.find(item => item.name === key)
        : state.parameters.find(item => item.id === key);

      if (!parameter || !Number.isFinite(nextValue)) {
        continue;
      }

      const limitedValue = Math.max(
        parameter.min,
        Math.min(parameter.max, nextValue)
      );

      setParameterValue(state, parameter.id, limitedValue);
      applyParameterBindings(state, parameter.id);
      updateParameterUI(state, parameter.id);
    }

    recordHistory(state);
    state.project.modified = true;
    state.requestRender?.();
  }

  const presets = [
    {
      name: "😊 笑顔",
      values: {
        "左目の開閉": 0.8,
        "右目の開閉": 0.8,
        "眉の角度": 0.2,
        "口の開閉": 0.3,
        "口角": 0.8
      }
    },
    {
      name: "😠 怒り",
      values: {
        "左目の開閉": 0.6,
        "右目の開閉": 0.6,
        "眉の角度": -0.8,
        "口の開閉": 0.2,
        "口角": -0.8
      }
    },
    {
      name: "😢 悲しみ",
      values: {
        "左目の開閉": 0.5,
        "右目の開閉": 0.5,
        "眉の角度": 0.7,
        "口の開閉": 0.15,
        "口角": -0.8
      }
    },
    {
      name: "😲 驚き",
      values: {
        "左目の開閉": 1,
        "右目の開閉": 1,
        "眉の角度": 1,
        "口の開閉": 1,
        "口角": 0
      }
    }
  ];

  for (const preset of presets) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = preset.name;
    button.className = "expression-preset-button";

    button.addEventListener("click", () => {
      applyExpression(preset.values, true);
    });

    panel.appendChild(button);
  }

  const saveButton = document.createElement("button");
  saveButton.type = "button";
  saveButton.className = "expression-save-button";
  saveButton.textContent = "＋ 現在の表情を登録";
  saveButton.disabled = !state.parameters?.length;

  saveButton.addEventListener("click", () => {
    const name = window.prompt("表情の名前を入力してください");

    if (name === null || !name.trim()) return;

    const cleanName = name.trim().slice(0, 30);

    if (state.expressions.some(item => item.name === cleanName)) {
      window.alert("同じ名前の表情がすでにあります");
      return;
    }

    const maxId = state.expressions.reduce((max, item) => {
      const match = String(item.id).match(/^expression_(\d+)$/);

      return match
        ? Math.max(max, Number(match[1]))
        : max;
    }, 0);

    const expression = {
      id: `expression_${maxId + 1}`,
      name: cleanName,
      values: Object.fromEntries(
        state.parameters.map(parameter => [
          parameter.id,
          parameter.value
        ])
      )
    };

    recordHistory(state);
    state.expressions.push(expression);
    recordHistory(state);

    state.project.modified = true;
    renderParameterUI(state);
  });

  panel.appendChild(saveButton);

  const customTitle = document.createElement("div");
  customTitle.className = "expression-presets-title";
  customTitle.textContent = "登録した表情";
  panel.appendChild(customTitle);

  if (state.expressions.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-message";
    empty.textContent = "登録した表情はありません";
    panel.appendChild(empty);
  }

  for (const expression of state.expressions) {
    const row = document.createElement("div");
    row.className = "expression-custom-item";

    const applyButton = document.createElement("button");
    applyButton.type = "button";
    applyButton.className = "expression-preset-button";
    applyButton.textContent = expression.name;

    applyButton.addEventListener("click", () => {
      applyExpression(expression.values || {});
    });

    const renameButton = document.createElement("button");
    renameButton.type = "button";
    renameButton.textContent = "名前変更";

    renameButton.addEventListener("click", () => {
      const name = window.prompt(
        "新しい表情名を入力してください",
        expression.name
      );

      if (name === null || !name.trim()) return;

      const cleanName = name.trim().slice(0, 30);

      if (state.expressions.some(
        item => item.id !== expression.id &&
          item.name === cleanName
      )) {
        window.alert("同じ名前の表情がすでにあります");
        return;
      }

      recordHistory(state);
      expression.name = cleanName;
      recordHistory(state);

      state.project.modified = true;
      renderParameterUI(state);
    });

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.textContent = "削除";

    deleteButton.addEventListener("click", () => {
      if (!window.confirm(`「${expression.name}」を削除しますか？`)) {
        return;
      }

      recordHistory(state);

      state.expressions = state.expressions.filter(
        item => item.id !== expression.id
      );

      recordHistory(state);
      state.project.modified = true;

      renderParameterUI(state);
    });

    row.append(applyButton, renameButton, deleteButton);
    panel.appendChild(row);
  }

  container.appendChild(panel);
}

function getTargets(state, targetType) {
  if (targetType === "part") {
    return getAllParts(state);
  }

  if (targetType === "deformer") {
    return getAllDeformers(state);
  }

  if (targetType === "mesh") {
    return getAllMeshes(state);
  }

  if (targetType === "bone") {
    return Array.isArray(state.bones)
      ? state.bones.filter(bone => bone && bone.id)
      : [];
  }

  return [];
}

function getTargetName(target) {
  return target?.name || target?.id || "名前なし";
}

function getCurrentValue(target, property) {
  if (property === "x" || property === "y") {
    if (target[property] !== undefined) {
      return Number(target[property]) || 0;
    }

    if (target.vertices?.length) {
      const key = property === "x"
        ? "originalX"
        : "originalY";

      const values = target.vertices
        .map(vertex => Number(vertex[key] ?? vertex[property]))
        .filter(Number.isFinite);

      if (values.length) {
        return values.reduce((sum, value) => sum + value, 0) /
          values.length;
      }
    }
  }

  return Number(target?.[property]) || 0;
}

function getDefaultRange(target, targetType, property) {
  // 骨連動の出力は手の角度ではなく回転オフセット（度）。
  // 基準値では0°、初期値は骨パネル🔗連動と同じ -10°～+10°。
  if (targetType === "bone") {
    return { min: -10, max: 10 };
  }

  const current = getCurrentValue(target, property);

  if (property === "opacity") {
    return { min: 0, max: 1 };
  }

  if (property === "rotation") {
    return {
      min: current - 20,
      max: current + 20
    };
  }

  if (property === "scaleX" || property === "scaleY") {
    const min = Math.max(0.01, current * 0.8);

    return {
      min,
      max: Math.max(min + 0.01, current * 1.2)
    };
  }

  if (property === "width" || property === "height") {
    return {
      min: Math.max(1, current * 0.8),
      max: Math.max(2, current * 1.2)
    };
  }

  if (targetType === "mesh") {
    return {
      min: current - 20,
      max: current + 20
    };
  }

  return {
    min: current - 50,
    max: current + 50
  };
}

function createBindingPanel(state, parameter) {
  const panel = document.createElement("div");
  panel.className = "parameter-binding-panel";

  const title = document.createElement("div");
  title.className = "parameter-binding-title";
  title.textContent = "パラメータ連動設定";

  const typeSelect = document.createElement("select");
  typeSelect.className = "parameter-binding-type";
  typeSelect.setAttribute("aria-label", "連動先の種類");

  for (const type of TARGET_TYPES) {
    const option = document.createElement("option");
    option.value = type.value;
    option.textContent = type.label;
    typeSelect.appendChild(option);
  }

  const targetSelect = document.createElement("select");
  targetSelect.className = "parameter-binding-target";
  targetSelect.setAttribute("aria-label", "連動先");

  const propertySelect = document.createElement("select");
  propertySelect.className = "parameter-binding-property";
  propertySelect.setAttribute("aria-label", "連動する項目");

  const rangeContainer = document.createElement("div");
  rangeContainer.className = "parameter-binding-range";

  const rangeLabel = document.createElement("span");
  rangeLabel.textContent = "変化する範囲";

  const minInput = document.createElement("input");
  minInput.type = "number";
  minInput.step = "0.01";
  minInput.className = "parameter-binding-min";
  minInput.setAttribute("aria-label", "連動先の最小値");

  const maxInput = document.createElement("input");
  maxInput.type = "number";
  maxInput.step = "0.01";
  maxInput.className = "parameter-binding-max";
  maxInput.setAttribute("aria-label", "連動先の最大値");

  rangeContainer.append(rangeLabel, minInput, maxInput);

  const status = document.createElement("div");
  status.className = "parameter-binding-status";

  function updateProperties() {
    propertySelect.replaceChildren();

    const properties = PROPERTY_OPTIONS[typeSelect.value] || [];

    for (const property of properties) {
      const option = document.createElement("option");
      option.value = property.value;
      option.textContent = property.label;
      propertySelect.appendChild(option);
    }
  }

  function updateTargets() {
    const targets = getTargets(state, typeSelect.value);

    targetSelect.replaceChildren();

    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = targets.length
      ? "連動する対象を選択"
      : "対象がありません";

    targetSelect.appendChild(placeholder);

    for (const target of targets) {
      const option = document.createElement("option");
      option.value = target.id;
      option.textContent = typeSelect.value === "bone"
        ? `🦴 ${getTargetName(target)}${target.locked ? " 🔒" : ""}`
        : getTargetName(target);
      targetSelect.appendChild(option);
    }

    targetSelect.disabled = targets.length === 0;

    updateDefaultRange();
  }

  function updateDefaultRange() {
    const target = getTargets(state, typeSelect.value).find(
      item => item.id === targetSelect.value
    );

    if (!target) {
      minInput.value = "";
      maxInput.value = "";
      return;
    }

    const range = getDefaultRange(
      target,
      typeSelect.value,
      propertySelect.value
    );

    minInput.value = String(Number(range.min.toFixed(2)));
    maxInput.value = String(Number(range.max.toFixed(2)));
  }

  function updateBindingHint() {
    if (typeSelect.value !== "bone") {
      status.textContent = "";
      rangeLabel.textContent = "変化する範囲";
      minInput.step = "0.01";
      maxInput.step = "0.01";
      return;
    }

    rangeLabel.textContent = "角度の範囲（度）";
    minInput.step = "1";
    maxInput.step = "1";
    status.textContent = boneBindingReady()
      ? "骨は回転オフセットです。基準値では0°、-60°～60°まで" +
        "（逆向きは最小側を正・最大側を負に。詳しい設定は骨パネルの🔗連動でもできます）"
      : BONE_BINDING_WAIT_MESSAGE;
  }

  typeSelect.addEventListener("change", () => {
    updateProperties();
    updateTargets();
    updateBindingHint();
  });

  targetSelect.addEventListener("change", updateDefaultRange);
  propertySelect.addEventListener("change", updateDefaultRange);

  const addButton = document.createElement("button");
  addButton.type = "button";
  addButton.className = "parameter-binding-add";
  addButton.textContent = "この対象と連動する";

  addButton.addEventListener("click", () => {
    const targetType = typeSelect.value;
    const targetId = targetSelect.value;
    const outputMin = Number(minInput.value);
    const outputMax = Number(maxInput.value);

    if (!targetId) {
      status.textContent = "連動する対象を選んでください";
      return;
    }

    if (targetType === "bone") {
      // 分離ガード: 古い parameter-binding では骨連動を作れない。
      // 履歴を記録する前に止め、理由をこの画面に出す。
      if (!boneBindingReady()) {
        status.textContent = BONE_BINDING_WAIT_MESSAGE;
        return;
      }

      if (
        !Number.isFinite(outputMin) ||
        !Number.isFinite(outputMax) ||
        outputMin < -60 || outputMin > 60 ||
        outputMax < -60 || outputMax > 60 ||
        outputMin === outputMax
      ) {
        status.textContent =
          "角度は-60°～60°で、最小側と最大側を違う値にしてください" +
          "（逆向きは最小側を正・最大側を負に）";
        return;
      }

      const duplicate = (state.bindings || []).some(binding =>
        binding &&
        binding.targetType === "bone" &&
        binding.targetId === targetId &&
        binding.parameterId === parameter.id
      );

      if (duplicate) {
        status.textContent =
          "この骨には同じパラメータの連動がすでにあります" +
          "（下の一覧か骨パネルの🔗連動で直してください）";
        return;
      }
    } else if (
      !Number.isFinite(outputMin) ||
      !Number.isFinite(outputMax) ||
      outputMin >= outputMax
    ) {
      status.textContent = "変化する範囲を正しく入力してください";
      return;
    }

    try {
      recordHistory(state);

      createBinding(state, {
        parameterId: parameter.id,
        targetType,
        targetId,
        property: propertySelect.value,
        outputMin,
        outputMax
      });

      applyParameterBindings(state, parameter.id);

      recordHistory(state);

      state.project.modified = true;
      state.requestRender?.();

      renderParameterUI(state);
    } catch (error) {
      console.error(error);
      status.textContent =
        error.message || "連動を追加できませんでした";
    }
  });

  panel.append(
    title,
    typeSelect,
    targetSelect,
    propertySelect,
    rangeContainer,
    addButton,
    status
  );

  updateProperties();
  updateTargets();

  return panel;
}

function createBindingList(state, parameter) {
  const panel = document.createElement("div");
  panel.className = "parameter-binding-list";

  const title = document.createElement("div");
  title.className = "parameter-binding-list-title";
  title.textContent = "登録済みの連動";

  panel.appendChild(title);

  const bindings = getBindingsByParameter(
    state,
    parameter.id
  );

  if (!bindings.length) {
    const empty = document.createElement("div");
    empty.className = "parameter-binding-empty";
    empty.textContent = "連動はまだ登録されていません";
    panel.appendChild(empty);
    return panel;
  }

  for (const binding of bindings) {
    const row = document.createElement("div");
    row.className = "parameter-binding-item";

    const info = document.createElement("div");
    info.className = "parameter-binding-info";

    const target = findBindingTarget(state, binding);

    const isBone = binding.targetType === "bone";

    const targetName = document.createElement("div");
    targetName.className = "parameter-binding-target";
    targetName.textContent = target
      ? `${getTargetTypeLabel(binding.targetType)}：` +
        `${isBone ? "🦴 " : ""}${getTargetName(target)}` +
        `${isBone && target.locked ? " 🔒" : ""}`
      : isBone
        ? "⚠ 連動先の骨が見つかりません（自動では消しません）"
        : "連動先が見つかりません";

    const property = PROPERTY_OPTIONS[binding.targetType]?.find(
      item => item.value === binding.property
    );

    const detail = document.createElement("div");
    detail.className = "parameter-binding-detail";
    detail.textContent = isBone
      ? `${property?.label || binding.property}：` +
        `${formatValue(binding.outputMin)}° ～ ` +
        `${formatValue(binding.outputMax)}°` +
        (Number.isFinite(binding.neutralValue)
          ? `（基準値 ${formatValue(binding.neutralValue)} で0°）`
          : "（基準値なし）")
      : `${property?.label || binding.property}：` +
        `${formatValue(binding.outputMin)} ～ ` +
        `${formatValue(binding.outputMax)}`;

    info.append(targetName, detail);

    if (isBone && target?.locked) {
      const note = document.createElement("div");
      note.className = "parameter-binding-detail";
      note.textContent = "🔒 固定中は駆動しません";
      info.appendChild(note);
    }

    if (isBone && !boneBindingReady()) {
      const note = document.createElement("div");
      note.className = "parameter-binding-detail";
      note.textContent =
        "⚠ 更新反映待ちのため今は駆動しません" +
        "（有効切替・削除はできます。10分ほど待って再読み込みしてね）";
      info.appendChild(note);
    }

    const toggleLabel = document.createElement("label");
    toggleLabel.className = "parameter-binding-toggle";

    const toggle = document.createElement("input");
    toggle.type = "checkbox";
    toggle.checked = binding.enabled !== false;
    toggle.setAttribute("aria-label", "連動の有効・無効");

    const toggleText = document.createElement("span");
    toggleText.textContent = toggle.checked ? "ON" : "OFF";

    toggle.addEventListener("change", () => {
      recordHistory(state);

      const success = setBindingEnabled(
        state,
        binding.id,
        toggle.checked
      );

      if (!success) {
        toggle.checked = !toggle.checked;
        return;
      }

      if (toggle.checked) {
        applyParameterBindings(state, parameter.id);
      }

      recordHistory(state);

      state.project.modified = true;
      state.requestRender?.();

      renderParameterUI(state);
    });

    toggleLabel.append(toggle, toggleText);

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "parameter-binding-delete";
    deleteButton.textContent = "削除";
    deleteButton.title = "この連動を削除";

    deleteButton.addEventListener("click", () => {
      recordHistory(state);

      if (!removeBinding(state, binding.id)) {
        return;
      }

      recordHistory(state);

      state.project.modified = true;
      state.requestRender?.();

      renderParameterUI(state);
    });

    row.append(info, toggleLabel, deleteButton);
    panel.appendChild(row);
  }

  return panel;
}

function getTargetTypeLabel(type) {
  return TARGET_TYPES.find(
    item => item.value === type
  )?.label || type;
}

function findBindingTarget(state, binding) {
  return getTargets(state, binding.targetType).find(
    item => item.id === binding.targetId
  ) || null;
}

export function updateParameterUI(state, parameterId) {
  const parameter = state.parameters.find(
    item => item.id === parameterId
  );

  const controls = state.parameterUI?.controls.get(
    parameterId
  );

  if (!parameter || !controls) {
    return false;
  }

  controls.slider.value = String(parameter.value);
  controls.value.textContent = formatValue(parameter.value);

  controls.slider.disabled = parameter.locked;
  controls.resetButton.disabled = parameter.locked;

  return true;
}

export function resetParameterUI(state) {
  recordHistory(state);

  resetAllParameters(state);

  for (const parameter of state.parameters) {
    updateParameterUI(state, parameter.id);
    applyParameterBindings(state, parameter.id);
  }

  recordHistory(state);

  state.project.modified = true;
  state.requestRender?.();
}

function formatValue(value) {
  return Number(value).toFixed(2);
}
