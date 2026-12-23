
import {
  setParameterValue,
  resetParameter,
  resetAllParameters
} from "./parameter-manager.js";

import {
  applyParameterBindings,
  createBinding,
  getBindingsByParameter,
  setBindingEnabled,
  removeBinding
} from "./parameter-binding.js";

import { getAllParts } from "../parts/part-manager.js";
import { getAllDeformers } from "../deformers/deformer-manager.js";
import { getAllMeshes } from "../mesh/mesh-manager.js";
import { recordHistory } from "../core/history-manager.js";

const TARGET_TYPES = [
  { value: "part", label: "パーツ" },
  { value: "deformer", label: "デフォーマー" },
  { value: "mesh", label: "メッシュ" }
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
  const panel = document.createElement("div");
  panel.className = "expression-presets";

  const title = document.createElement("div");
  title.textContent = "表情プリセット";
  title.className = "expression-presets-title";
  panel.appendChild(title);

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
      recordHistory(state);

      for (const [name, nextValue] of Object.entries(preset.values)) {
        const parameter = state.parameters.find(
          item => item.name === name
        );

        if (!parameter) continue;

        setParameterValue(state, parameter.id, nextValue);
        applyParameterBindings(state, parameter.id);
        updateParameterUI(state, parameter.id);
      }

      recordHistory(state);

      state.project.modified = true;
      state.requestRender?.();
    });

    panel.appendChild(button);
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
      option.textContent = getTargetName(target);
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

  typeSelect.addEventListener("change", () => {
    updateProperties();
    updateTargets();
    status.textContent = "";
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

    if (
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

    const targetName = document.createElement("div");
    targetName.className = "parameter-binding-target";
    targetName.textContent = target
      ? `${getTargetTypeLabel(binding.targetType)}：${getTargetName(target)}`
      : "連動先が見つかりません";

    const property = PROPERTY_OPTIONS[binding.targetType]?.find(
      item => item.value === binding.property
    );

    const detail = document.createElement("div");
    detail.className = "parameter-binding-detail";
    detail.textContent =
      `${property?.label || binding.property}：` +
      `${formatValue(binding.outputMin)} ～ ` +
      `${formatValue(binding.outputMax)}`;

    info.append(targetName, detail);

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
