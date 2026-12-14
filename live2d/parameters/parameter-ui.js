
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

import {
  getAllParts
} from "../parts/part-manager.js";

import {
  recordHistory
} from "../core/history-manager.js";

const PART_PROPERTIES = [
  { value: "x", label: "横位置" },
  { value: "y", label: "縦位置" },
  { value: "rotation", label: "回転" },
  { value: "scaleX", label: "横の大きさ" },
  { value: "scaleY", label: "縦の大きさ" },
  { value: "opacity", label: "透明度" }
];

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

      if (setParameterValue(state, parameter.id, nextValue)) {
        value.textContent = formatValue(parameter.value);

        applyParameterBindings(state, parameter.id);
        state.requestRender?.();
      }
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

      if (resetParameter(state, parameter.id)) {
        slider.value = String(parameter.value);
        value.textContent = formatValue(parameter.value);

        applyParameterBindings(state, parameter.id);

        recordHistory(state);
        state.project.modified = true;
        state.requestRender?.();
      }
    });

    header.append(name, value);
    item.append(header, slider, resetButton);

    const bindingPanel = createBindingPanel(state, parameter);
    item.appendChild(bindingPanel);

    const bindingList = createBindingList(state, parameter);
    item.appendChild(bindingList);

    container.appendChild(item);

    state.parameterUI.controls.set(parameter.id, {
      slider,
      value,
      resetButton
    });
  }
}

function renderExpressionPresets(state, container) {
  const expressionPanel = document.createElement("div");
  expressionPanel.className = "expression-presets";

  const expressionTitle = document.createElement("div");
  expressionTitle.textContent = "表情プリセット";
  expressionTitle.className = "expression-presets-title";

  expressionPanel.appendChild(expressionTitle);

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

      for (const [name, value] of Object.entries(preset.values)) {
        const parameter = state.parameters.find(
          item => item.name === name
        );

        if (!parameter) continue;

        setParameterValue(state, parameter.id, value);
        applyParameterBindings(state, parameter.id);
        updateParameterUI(state, parameter.id);
      }

      recordHistory(state);

      state.project.modified = true;
      state.requestRender?.();
    });

    expressionPanel.appendChild(button);
  }

  container.appendChild(expressionPanel);
}

function createBindingPanel(state, parameter) {
  const panel = document.createElement("div");
  panel.className = "parameter-binding-panel";

  const title = document.createElement("div");
  title.textContent = "パーツ連動設定";
  title.className = "parameter-binding-title";

  const parts = getAllParts(state);

  const partSelect = document.createElement("select");
  partSelect.className = "parameter-binding-part";

  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = parts.length
    ? "連動するパーツを選択"
    : "先にキャラクターのパーツを追加してください";

  partSelect.appendChild(placeholder);

  for (const part of parts) {
    const option = document.createElement("option");
    option.value = part.id;
    option.textContent = part.name || "名前なしパーツ";
    partSelect.appendChild(option);
  }

  partSelect.disabled = parts.length === 0;

  const propertySelect = document.createElement("select");
  propertySelect.className = "parameter-binding-property";

  for (const property of PART_PROPERTIES) {
    const option = document.createElement("option");
    option.value = property.value;
    option.textContent = property.label;
    propertySelect.appendChild(option);
  }

  const rangeContainer = document.createElement("div");
  rangeContainer.className = "parameter-binding-range";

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

  const rangeLabel = document.createElement("span");
  rangeLabel.textContent = "変化する範囲";

  rangeContainer.append(rangeLabel, minInput, maxInput);

  function updateDefaultRange() {
    const part = parts.find(
      item => item.id === partSelect.value
    );

    if (!part) {
      minInput.value = "";
      maxInput.value = "";
      return;
    }

    const property = propertySelect.value;
    const current = Number(part[property] ?? 0);

    let min;
    let max;

    if (property === "opacity") {
      min = 0;
      max = 1;
    } else if (property === "rotation") {
      min = current - 20;
      max = current + 20;
    } else if (property === "scaleX" || property === "scaleY") {
      min = Math.max(0.01, current * 0.8);
      max = Math.max(min + 0.01, current * 1.2);
    } else {
      min = current - 50;
      max = current + 50;
    }

    minInput.value = String(Number(min.toFixed(2)));
    maxInput.value = String(Number(max.toFixed(2)));
  }

  partSelect.addEventListener("change", updateDefaultRange);
  propertySelect.addEventListener("change", updateDefaultRange);

  const addButton = document.createElement("button");
  addButton.type = "button";
  addButton.className = "parameter-binding-add";
  addButton.textContent = "このパーツと連動する";
  addButton.disabled = parts.length === 0;

  const status = document.createElement("div");
  status.className = "parameter-binding-status";

  addButton.addEventListener("click", () => {
    const targetId = partSelect.value;
    const outputMin = Number(minInput.value);
    const outputMax = Number(maxInput.value);

    if (!targetId) {
      status.textContent = "連動するパーツを選んでください";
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
        targetType: "part",
        targetId,
        property: propertySelect.value,
        outputMin,
        outputMax
      });

      applyParameterBindings(state, parameter.id);

      recordHistory(state);

      state.project.modified = true;
      state.requestRender?.();

      status.textContent = "パーツとの連動を追加しました";

      renderParameterUI(state);
    } catch (error) {
      console.error(error);
      status.textContent =
        error.message || "連動を追加できませんでした";
    }
  });

  panel.append(
    title,
    partSelect,
    propertySelect,
    rangeContainer,
    addButton,
    status
  );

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

    const target = findBindingTarget(state, binding);

    const info = document.createElement("div");
    info.className = "parameter-binding-info";

    const targetName = document.createElement("div");
    targetName.className = "parameter-binding-target";
    targetName.textContent = target?.name ||
      target?.id ||
      "連動先が見つかりません";

    const property = PART_PROPERTIES.find(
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

function findBindingTarget(state, binding) {
  if (binding.targetType === "part") {
    return getAllParts(state).find(
      item => item.id === binding.targetId
    );
  }

  if (binding.targetType === "mesh") {
    return (state.meshes || []).find(
      item => item.id === binding.targetId
    );
  }

  if (binding.targetType === "deformer") {
    return (state.deformers || []).find(
      item => item.id === binding.targetId
    );
  }

  return null;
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
