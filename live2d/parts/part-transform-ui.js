
import {
  getPartById
} from "./part-manager.js";

import {
  recordHistory
} from "../core/history-manager.js";

export function initializePartTransformUI(state) {
  const leftPanel = document.querySelector(".left-panel");

  if (!leftPanel) {
    console.warn("Part Transform UI: 左パネルが見つかりません");
    return;
  }

  document.getElementById("partTransformSettings")?.remove();

  const panel = document.createElement("section");
  panel.id = "partTransformSettings";
  panel.className = "panel-section";

  panel.innerHTML = `
    <div class="panel-title">↔ パーツ変形</div>

    <div class="transform-control">
      <label for="transformX">X位置</label>
      <input id="transformX" type="number" step="1">
    </div>

    <div class="transform-control">
      <label for="transformY">Y位置</label>
      <input id="transformY" type="number" step="1">
    </div>

    <div class="transform-control">
      <label for="transformScaleX">横幅倍率</label>
      <input id="transformScaleX" type="number" min="0.01" max="20" step="0.01">
    </div>

    <div class="transform-control">
      <label for="transformScaleY">縦幅倍率</label>
      <input id="transformScaleY" type="number" min="0.01" max="20" step="0.01">
    </div>

    <label class="aspect-lock">
      <input id="lockAspectRatio" type="checkbox">
      🔒 縦横比を固定
    </label>

    <div class="transform-control">
      <label for="transformRotation">回転角度</label>
      <input id="transformRotation" type="number" step="1">
    </div>

    <button type="button" id="resetPartTransform">
      ↺ 変形をリセット
    </button>

    <div id="transformStatus" class="transform-status">
      パーツを選択してください。
    </div>

    <style>
      #partTransformSettings .transform-control {
        display: grid;
        grid-template-columns: 1fr 1fr;
        align-items: center;
        gap: 8px;
        margin-top: 12px;
      }

      #partTransformSettings label {
        font-size: 13px;
      }

      #partTransformSettings input[type="number"] {
        box-sizing: border-box;
        width: 100%;
        min-width: 0;
        min-height: 40px;
        padding: 6px;
        color: white;
        background: #34364b;
        border: 1px solid #777;
        border-radius: 6px;
      }

      #partTransformSettings .aspect-lock {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-top: 14px;
        padding: 10px;
        background: rgba(139,92,246,.12);
        border-radius: 8px;
      }

      #partTransformSettings .aspect-lock input {
        width: 18px;
        height: 18px;
      }

      #resetPartTransform {
        width: 100%;
        min-height: 42px;
        margin-top: 16px;
        color: white;
        background: #514078;
        border: 1px solid #9274c9;
        border-radius: 8px;
      }

      #partTransformSettings .transform-status {
        margin-top: 12px;
        padding: 9px;
        color: #d6c9ff;
        background: rgba(139,92,246,.12);
        border-radius: 8px;
        font-size: 12px;
      }
    </style>
  `;

  const maskPanel = document.getElementById("maskSettings");

  if (maskPanel) {
    maskPanel.after(panel);
  } else {
    leftPanel.appendChild(panel);
  }

  const fields = {
    x: panel.querySelector("#transformX"),
    y: panel.querySelector("#transformY"),
    scaleX: panel.querySelector("#transformScaleX"),
    scaleY: panel.querySelector("#transformScaleY"),
    rotation: panel.querySelector("#transformRotation")
  };

  const aspectLock = panel.querySelector("#lockAspectRatio");
  const status = panel.querySelector("#transformStatus");

  function getSelectedPart() {
    return getPartById(state, state.selectedPartId);
  }

  function refreshPartTransformUI() {
    const part = getSelectedPart();

    if (!part) {
      status.textContent = "パーツを選択してください。";

      Object.values(fields).forEach(field => {
        field.value = "";
        field.disabled = true;
      });

      aspectLock.checked = false;
      aspectLock.disabled = true;

      return;
    }

    fields.x.value = Number(part.x || 0);
    fields.y.value = Number(part.y || 0);
    fields.scaleX.value = Number(part.scaleX ?? 1);
    fields.scaleY.value = Number(part.scaleY ?? 1);
    fields.rotation.value = Number(part.rotation || 0);

    Object.values(fields).forEach(field => {
      field.disabled = Boolean(part.locked);
    });

    aspectLock.disabled = Boolean(part.locked);

    status.textContent = part.locked
      ? "このパーツはロック中です。"
      : `${part.name || "選択パーツ"}を編集中`;
  }

  function updateTransform(key, value) {
    const part = getSelectedPart();

    if (!part || part.locked || !Number.isFinite(value)) {
      refreshPartTransformUI();
      return;
    }

    if (
      (key === "scaleX" || key === "scaleY") &&
      (value <= 0 || value > 20)
    ) {
      refreshPartTransformUI();
      return;
    }

    recordHistory(state);

    if (aspectLock.checked && key === "scaleX") {
      const oldX = Number(part.scaleX ?? 1);
      const oldY = Number(part.scaleY ?? 1);
      const ratio = oldY / oldX;

      part.scaleX = value;
      part.scaleY = Math.min(20, Math.max(0.01, value * ratio));

    } else if (aspectLock.checked && key === "scaleY") {
      const oldX = Number(part.scaleX ?? 1);
      const oldY = Number(part.scaleY ?? 1);
      const ratio = oldX / oldY;

      part.scaleY = value;
      part.scaleX = Math.min(20, Math.max(0.01, value * ratio));

    } else {
      part[key] = value;
    }

    state.project.modified = true;
    state.requestRender?.();

    refreshPartTransformUI();
  }

  for (const [key, field] of Object.entries(fields)) {
    field.addEventListener("change", () => {
      updateTransform(key, Number(field.value));
    });
  }

  panel.querySelector("#resetPartTransform")
    .addEventListener("click", () => {
      const part = getSelectedPart();

      if (!part || part.locked) return;

      recordHistory(state);

      part.x = 0;
      part.y = 0;
      part.scaleX = 1;
      part.scaleY = 1;
      part.rotation = 0;

      aspectLock.checked = false;

      state.project.modified = true;
      state.requestRender?.();

      refreshPartTransformUI();
    });

  state.refreshPartTransformUI = refreshPartTransformUI;

  refreshPartTransformUI();

  console.log("Part Transform UI: Ready");

  return panel;
}
