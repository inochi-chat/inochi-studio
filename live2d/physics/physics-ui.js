
import { recordHistory } from "../core/history-manager.js";

export function initializePhysicsUI(state) {
  const manager = state.physicsManager;
  const panel = document.querySelector(".right-panel");

  if (!manager || !panel) {
    console.warn("物理演算UIを初期化できません");
    return false;
  }

  const section = document.createElement("section");
  section.className = "panel-section";

  const heading = document.createElement("div");
  heading.className = "panel-title";
  heading.textContent = "物理演算・自動揺れ";

  const container = document.createElement("div");

  const partSelect = document.createElement("select");
  partSelect.style.width = "100%";

  const refreshButton = document.createElement("button");
  refreshButton.type = "button";
  refreshButton.textContent = "パーツ一覧を更新";
  refreshButton.className = "wide-button";

  const enabledLabel = document.createElement("label");
  enabledLabel.style.display = "block";
  enabledLabel.style.marginTop = "12px";

  const enabledInput = document.createElement("input");
  enabledInput.type = "checkbox";

  enabledLabel.append(
    enabledInput,
    document.createTextNode(" 揺れを有効にする")
  );

  const strengthTitle = document.createElement("div");
  strengthTitle.textContent = "揺れの強さ";

  const strengthValue = document.createElement("span");
  const strengthInput = document.createElement("input");
  strengthInput.type = "range";
  strengthInput.min = "0";
  strengthInput.max = "3";
  strengthInput.step = "0.1";
  strengthInput.value = "1";
  strengthInput.style.width = "100%";

  const speedTitle = document.createElement("div");
  speedTitle.textContent = "揺れる速さ";

  const speedValue = document.createElement("span");
  const speedInput = document.createElement("input");
  speedInput.type = "range";
  speedInput.min = "0.1";
  speedInput.max = "5";
  speedInput.step = "0.1";
  speedInput.value = "1";
  speedInput.style.width = "100%";

  const status = document.createElement("div");
  status.className = "empty-message";
  status.textContent = "揺らしたいパーツを選択してね";

  function getSelectedPart() {
    return state.parts.find(
      part => part.id === partSelect.value
    );
  }

  function refreshParts() {
    const previousId = partSelect.value;

    partSelect.replaceChildren();

    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "パーツを選択";
    partSelect.appendChild(placeholder);

    for (const part of state.parts || []) {
      const option = document.createElement("option");
      option.value = part.id;
      option.textContent = part.name || "名前なしパーツ";
      partSelect.appendChild(option);
    }

    if (state.parts.some(part => part.id === previousId)) {
      partSelect.value = previousId;
    }

    updateControls();
  }

  function updateControls() {
    const part = getSelectedPart();

    if (!part) {
      enabledInput.checked = false;
      enabledInput.disabled = true;
      strengthInput.disabled = true;
      speedInput.disabled = true;
      status.textContent = "揺らしたいパーツを選択してね";
      return;
    }

    if (!part.physics) {
      manager.setPartPhysics(part.id, {});
    }

    const physics = part.physics;

    enabledInput.disabled = false;
    strengthInput.disabled = false;
    speedInput.disabled = false;

    enabledInput.checked = physics.enabled !== false;

    strengthInput.value = String(physics.strength ?? 1);
    speedInput.value = String(physics.speed ?? 1);

    strengthValue.textContent = Number(strengthInput.value).toFixed(1);
    speedValue.textContent = Number(speedInput.value).toFixed(1);

    status.textContent = `${part.name || "パーツ"} の揺れ設定`;
  }

  function saveSettings() {
    const part = getSelectedPart();

    if (!part) return;

    recordHistory(state);

    manager.setPartPhysics(part.id, {
      enabled: enabledInput.checked,
      strength: Number(strengthInput.value),
      speed: Number(speedInput.value)
    });

    recordHistory(state);

    state.project.modified = true;

    updateControls();
    state.requestRender?.();
  }

  partSelect.addEventListener("change", updateControls);
  refreshButton.addEventListener("click", refreshParts);

  enabledInput.addEventListener("change", saveSettings);

  strengthInput.addEventListener("input", () => {
    strengthValue.textContent =
      Number(strengthInput.value).toFixed(1);

    saveSettings();
  });

  speedInput.addEventListener("input", () => {
    speedValue.textContent =
      Number(speedInput.value).toFixed(1);

    saveSettings();
  });

  container.append(
    partSelect,
    refreshButton,
    enabledLabel,
    strengthTitle,
    strengthValue,
    strengthInput,
    speedTitle,
    speedValue,
    speedInput,
    status
  );

  section.append(heading, container);
  panel.appendChild(section);

  state.refreshPhysicsUI = refreshParts;

  refreshParts();

  return true;
}
