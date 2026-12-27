
import { getPartById } from "./part-manager.js?v=10100";
import { recordHistory } from "../core/history-manager.js?v=10100";

export function initializeColorAdjustmentUI(state) {
  const leftPanel = document.querySelector(".left-panel");

  if (!leftPanel) {
    console.warn("Color Adjustment UI: left panel not found");
    return;
  }

  let panel = document.getElementById("colorAdjustmentSettings");

  if (!panel) {
    panel = document.createElement("section");
    panel.id = "colorAdjustmentSettings";
    panel.className = "editor-section";

    const transformPanel = document.getElementById("partTransformSettings");

    if (transformPanel) {
      transformPanel.insertAdjacentElement("afterend", panel);
    } else {
      leftPanel.appendChild(panel);
    }
  }

  panel.innerHTML = `
    <h3>🎨 色調補正</h3>

    <div class="color-adjustment-field">
      <label for="partBrightness">
        ☀️ 明るさ
        <span id="partBrightnessValue">0</span>
      </label>
      <input
        id="partBrightness"
        type="range"
        min="-100"
        max="100"
        step="1"
        value="0"
      >
    </div>

    <div class="color-adjustment-field">
      <label for="partContrast">
        ◐ コントラスト
        <span id="partContrastValue">0</span>
      </label>
      <input
        id="partContrast"
        type="range"
        min="-100"
        max="100"
        step="1"
        value="0"
      >
    </div>

    <div class="color-adjustment-field">
      <label for="partSaturation">
        🎨 彩度
        <span id="partSaturationValue">0</span>
      </label>
      <input
        id="partSaturation"
        type="range"
        min="-100"
        max="100"
        step="1"
        value="0"
      >
    </div>

    <div class="color-adjustment-field">
      <label for="partHue">
        🌈 色相
        <span id="partHueValue">0°</span>
      </label>
      <input
        id="partHue"
        type="range"
        min="-180"
        max="180"
        step="1"
        value="0"
      >
    </div>

    <button
      id="resetColorAdjustment"
      type="button"
    >
      ↺ 色調補正をリセット
    </button>

    <p id="colorAdjustmentStatus">
      パーツを選択してください
    </p>
  `;

  const fields = {
    brightness: panel.querySelector("#partBrightness"),
    contrast: panel.querySelector("#partContrast"),
    saturation: panel.querySelector("#partSaturation"),
    hue: panel.querySelector("#partHue")
  };

  const values = {
    brightness: panel.querySelector("#partBrightnessValue"),
    contrast: panel.querySelector("#partContrastValue"),
    saturation: panel.querySelector("#partSaturationValue"),
    hue: panel.querySelector("#partHueValue")
  };

  const resetButton = panel.querySelector("#resetColorAdjustment");
  const status = panel.querySelector("#colorAdjustmentStatus");

  function getSelectedPart() {
    const partId =
      state.selectedPartId ??
      state.partManager?.selectedPartId;

    return partId ? getPartById(state, partId) : null;
  }

  function refreshColorAdjustmentUI() {
    const part = getSelectedPart();

    if (!part) {
      Object.values(fields).forEach(input => {
        input.value = 0;
        input.disabled = true;
      });

      values.brightness.textContent = "0";
      values.contrast.textContent = "0";
      values.saturation.textContent = "0";
      values.hue.textContent = "0°";

      resetButton.disabled = true;
      status.textContent = "パーツを選択してください";
      return;
    }

    const locked = Boolean(part.locked);

    const settings = {
      brightness: part.brightness ?? 0,
      contrast: part.contrast ?? 0,
      saturation: part.saturation ?? 0,
      hue: part.hue ?? 0
    };

    Object.entries(fields).forEach(([key, input]) => {
      input.value = settings[key];
      input.disabled = locked;
    });

    values.brightness.textContent = settings.brightness;
    values.contrast.textContent = settings.contrast;
    values.saturation.textContent = settings.saturation;
    values.hue.textContent = `${settings.hue}°`;

    resetButton.disabled = locked;

    status.textContent = locked
      ? "🔒 このパーツはロックされています"
      : "選択中のパーツの色を調整できます";
  }

  function updateColorAdjustment(key, input) {
    const part = getSelectedPart();

    if (!part || part.locked) {
      refreshColorAdjustmentUI();
      return;
    }

    const value = Number(input.value);

    if (!Number.isFinite(value)) {
      refreshColorAdjustmentUI();
      return;
    }

    const limits = {
      brightness: 100,
      contrast: 100,
      saturation: 100,
      hue: 180
    };

    if (value < -limits[key] || value > limits[key]) {
      refreshColorAdjustmentUI();
      return;
    }

    part[key] = value;

    values[key].textContent =
      key === "hue" ? `${value}°` : value;

    state.project.modified = true;
    state.requestRender?.();
  }

  Object.entries(fields).forEach(([key, input]) => {
    input.addEventListener("input", () => {
      updateColorAdjustment(key, input);
    });

    input.addEventListener("change", () => {
      const part = getSelectedPart();

      if (!part || part.locked) {
        refreshColorAdjustmentUI();
        return;
      }

      recordHistory(state);
      refreshColorAdjustmentUI();
    });
  });

  resetButton.addEventListener("click", () => {
    const part = getSelectedPart();

    if (!part || part.locked) return;

    part.brightness = 0;
    part.contrast = 0;
    part.saturation = 0;
    part.hue = 0;

    state.project.modified = true;

    recordHistory(state);

    state.requestRender?.();
    refreshColorAdjustmentUI();
  });

  state.refreshColorAdjustmentUI = refreshColorAdjustmentUI;

  refreshColorAdjustmentUI();

  console.log("Color Adjustment UI: Ready");
}
