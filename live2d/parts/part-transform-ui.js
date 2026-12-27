
import { getPartById } from "./part-manager.js?v=10100";
import { recordHistory } from "../core/history-manager.js?v=10100";

export function initializePartTransformUI(state) {
  const leftPanel = document.querySelector(".left-panel");

  if (!leftPanel) {
    console.warn("Part Transform UI: left panel not found");
    return;
  }

  let panel = document.getElementById("partTransformSettings");

  if (!panel) {
    panel = document.createElement("section");
    panel.id = "partTransformSettings";
    panel.className = "editor-section";

    const maskPanel = document.getElementById("maskSettings");

    if (maskPanel) {
      maskPanel.insertAdjacentElement("afterend", panel);
    } else {
      leftPanel.appendChild(panel);
    }
  }

  panel.innerHTML = `
    <h3>🔧 パーツ変形</h3>

    <div class="transform-field">
      <label for="partTransformX">X位置</label>
      <input
        id="partTransformX"
        type="number"
        step="1"
        value="0"
      >
    </div>

    <div class="transform-field">
      <label for="partTransformY">Y位置</label>
      <input
        id="partTransformY"
        type="number"
        step="1"
        value="0"
      >
    </div>

    <div class="transform-field">
      <label for="partTransformScaleX">横倍率</label>
      <input
        id="partTransformScaleX"
        type="number"
        min="0.01"
        max="20"
        step="0.01"
        value="1"
      >
    </div>

    <div class="transform-field">
      <label for="partTransformScaleY">縦倍率</label>
      <input
        id="partTransformScaleY"
        type="number"
        min="0.01"
        max="20"
        step="0.01"
        value="1"
      >
    </div>

    <label class="transform-lock">
      <input
        id="lockAspectRatio"
        type="checkbox"
      >
      🔒 縦横比を固定
    </label>

    <div class="transform-field">
      <label for="partTransformRotation">回転角度</label>
      <input
        id="partTransformRotation"
        type="number"
        step="1"
        value="0"
      >
    </div>

    <button
      id="resetPartTransform"
      type="button"
    >
      ↺ 変形をリセット
    </button>

    <p id="partTransformStatus">
      パーツを選択してください
    </p>
  `;

  const fields = {
    x: panel.querySelector("#partTransformX"),
    y: panel.querySelector("#partTransformY"),
    scaleX: panel.querySelector("#partTransformScaleX"),
    scaleY: panel.querySelector("#partTransformScaleY"),
    rotation: panel.querySelector("#partTransformRotation")
  };

  const aspectLock = panel.querySelector("#lockAspectRatio");
  const resetButton = panel.querySelector("#resetPartTransform");
  const status = panel.querySelector("#partTransformStatus");

  function getSelectedPart() {
    const partId =
      state.selectedPartId ??
      state.partManager?.selectedPartId;

    return partId ? getPartById(state, partId) : null;
  }

  function refreshPartTransformUI() {
    const part = getSelectedPart();

    if (!part) {
      Object.values(fields).forEach(input => {
        input.value = "";
        input.disabled = true;
      });

      aspectLock.checked = false;
      aspectLock.disabled = true;
      resetButton.disabled = true;
      status.textContent = "パーツを選択してください";
      return;
    }

    const locked = Boolean(part.locked);

    // 表示だけ丸める（内部値・保存データは変更しない）
    const fmt = (v, d) => {
      const n = Number(v);
      return Number.isFinite(n) ? String(Math.round(n * 10 ** d) / 10 ** d) : "";
    };
    fields.x.value = fmt(part.x ?? 0, 2);
    fields.y.value = fmt(part.y ?? 0, 2);
    fields.scaleX.value = fmt(part.scaleX ?? 1, 3);
    fields.scaleY.value = fmt(part.scaleY ?? 1, 3);
    fields.rotation.value = fmt(part.rotation ?? 0, 1);

    Object.values(fields).forEach(input => {
      input.disabled = locked;
    });

    aspectLock.disabled = locked;
    resetButton.disabled = locked;

    status.textContent = locked
      ? "🔒 このパーツはロックされています"
      : "選択中のパーツを変形できます";
  }

  function updateTransform(key, input) {
    const part = getSelectedPart();

    if (!part || part.locked) {
      refreshPartTransformUI();
      return;
    }

    const value = Number(input.value);

    if (!Number.isFinite(value)) {
      refreshPartTransformUI();
      return;
    }

    if (key === "scaleX" || key === "scaleY") {
      if (value < 0.01 || value > 20) {
        refreshPartTransformUI();
        return;
      }
    }

    if (key === "x" || key === "y") {
      if (value < -100000 || value > 100000) {
        refreshPartTransformUI();
        return;
      }
    }

    if (key === "rotation" && Math.abs(value) > 360000) {
      refreshPartTransformUI();
      return;
    }

    if (aspectLock.checked && key === "scaleX") {
      const oldX = Number(part.scaleX ?? 1);
      const oldY = Number(part.scaleY ?? 1);
      const ratio = oldY / oldX;

      const newY = value * ratio;

      if (newY < 0.01 || newY > 20) {
        refreshPartTransformUI();
        return;
      }

      part.scaleX = value;
      part.scaleY = newY;

    } else if (aspectLock.checked && key === "scaleY") {
      const oldX = Number(part.scaleX ?? 1);
      const oldY = Number(part.scaleY ?? 1);
      const ratio = oldX / oldY;

      const newX = value * ratio;

      if (newX < 0.01 || newX > 20) {
        refreshPartTransformUI();
        return;
      }

      part.scaleY = value;
      part.scaleX = newX;

    } else {
      part[key] = value;
    }

    state.project.modified = true;

    // 変形後の状態を履歴に保存
    recordHistory(state);

    state.requestRender?.();
    refreshPartTransformUI();
  }

  Object.entries(fields).forEach(([key, input]) => {
    input.addEventListener("change", () => {
      updateTransform(key, input);
    });
  });

  resetButton.addEventListener("click", () => {
    const part = getSelectedPart();

    if (!part || part.locked) return;

    part.x = 0;
    part.y = 0;
    part.scaleX = 1;
    part.scaleY = 1;
    part.rotation = 0;

    aspectLock.checked = false;

    state.project.modified = true;

    recordHistory(state);

    state.requestRender?.();
    refreshPartTransformUI();
  });

  state.refreshPartTransformUI = refreshPartTransformUI;

  refreshPartTransformUI();

  console.log("Part Transform UI: Ready");
}
