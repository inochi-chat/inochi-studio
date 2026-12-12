
import {
  setParameterValue,
  resetParameter,
  resetAllParameters
} from "./parameter-manager.js";

import {
  applyParameterBindings,
  createBinding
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

  // 表情プリセット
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

  presets.forEach(preset => {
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
  });

  container.appendChild(expressionPanel);

  if (state.parameters.length === 0) {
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

    // 編集開始時に履歴を保存
    const beginEdit = () => {
      if (state.parameterUI.editingParameters.has(parameter.id)) {
        return;
      }

      state.parameterUI.editingParameters.add(parameter.id);
      recordHistory(state);
    };

    // 編集終了時に履歴を確定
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

      if (
        setParameterValue(
          state,
          parameter.id,
          nextValue
        )
      ) {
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

        state.requestRender?.();
      }
    });

    header.append(name, value);
    item.append(header, slider, resetButton);

    const bindingPanel = createBindingPanel(
      state,
      parameter
    );

    item.appendChild(bindingPanel);
    container.appendChild(item);

    state.parameterUI.controls.set(parameter.id, {
      slider,
      value,
      resetButton
    });
  }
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

  const partPlaceholder = document.createElement("option");
  partPlaceholder.value = "";
  partPlaceholder.textContent = parts.length
    ? "連動するパーツを選択"
    : "先にキャラクターのパーツを追加してください";

  partSelect.appendChild(partPlaceholder);

  for (const part of parts) {
    const option = document.createElement("option");
    option.value = part.id;
    option.textContent = part.name;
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

  rangeContainer.append(
    rangeLabel,
    minInput,
    maxInput
  );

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

  const status = document.createElement("div");
  status.className = "parameter-binding-status";

  addButton.disabled = parts.length === 0;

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

      state.requestRender?.();

      status.textContent = "パーツとの連動を追加しました";
    } catch (error) {
      console.error(error);
      status.textContent = error.message || "連動を追加できませんでした";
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

  state.requestRender?.();
}

function formatValue(value) {
  return Number(value).toFixed(2);
}
