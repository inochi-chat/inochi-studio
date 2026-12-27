
import { recordHistory } from "../core/history-manager.js?v=10100";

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

  function createRangeControl(title, min, max, step, initial) {
    const wrapper = document.createElement("div");
    wrapper.style.marginTop = "12px";

    const label = document.createElement("div");
    label.textContent = title;

    const value = document.createElement("span");

    const input = document.createElement("input");
    input.type = "range";
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(initial);
    input.style.width = "100%";

    wrapper.append(label, value, input);

    return { wrapper, input, value };
  }

  const strength = createRangeControl(
    "揺れの強さ", 0, 3, 0.1, 1
  );

  const speed = createRangeControl(
    "揺れる速さ", 0.1, 5, 0.1, 1
  );

  const angleLimit = createRangeControl(
    "最大回転角度", 0, 30, 1, 7
  );

  const horizontal = createRangeControl(
    "横揺れの幅", 0, 30, 1, 0
  );

  const vertical = createRangeControl(
    "縦揺れの幅", 0, 30, 1, 0
  );

  const controls = [
    strength,
    speed,
    angleLimit,
    horizontal,
    vertical
  ];

  const status = document.createElement("div");
  status.className = "empty-message";
  status.textContent = "揺らしたいパーツを選択してね";

  function getSelectedPart() {
    return (state.parts || []).find(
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

    if ((state.parts || []).some(part => part.id === previousId)) {
      partSelect.value = previousId;
    }

    updateControls();
  }

  function updateControls() {
    const part = getSelectedPart();

    if (!part) {
      enabledInput.checked = false;
      enabledInput.disabled = true;

      for (const control of controls) {
        control.input.disabled = true;
        control.value.textContent = "0";
      }

      status.textContent = "揺らしたいパーツを選択してね";
      return;
    }

    if (!part.physics) {
      manager.setPartPhysics(part.id, {});
    }

    const physics = part.physics;

    enabledInput.disabled = false;
    enabledInput.checked = physics.enabled !== false;

    const values = [
      physics.strength ?? 1,
      physics.speed ?? 1,
      physics.angleLimit ?? 7,
      physics.horizontal ?? 0,
      physics.vertical ?? 0
    ];

    controls.forEach((control, index) => {
      control.input.disabled = false;
      control.input.value = String(values[index]);
      control.value.textContent = Number(values[index]).toFixed(
        index < 2 ? 1 : 0
      );
    });

    status.textContent =
      `${part.name || "パーツ"} の揺れ設定`;
  }

  function saveSettings() {
    const part = getSelectedPart();
    if (!part) return;

    const settings = {
      enabled: enabledInput.checked,
      strength: Number(strength.input.value),
      speed: Number(speed.input.value),
      angleLimit: Number(angleLimit.input.value),
      horizontal: Number(horizontal.input.value),
      vertical: Number(vertical.input.value)
    };

    recordHistory(state);

    manager.setPartPhysics(part.id, settings);

    state.project.modified = true;

    updateControls();
    state.requestRender?.();
  }

  partSelect.addEventListener("change", updateControls);
  refreshButton.addEventListener("click", refreshParts);

  enabledInput.addEventListener("change", saveSettings);

  for (const control of controls) {
    control.input.addEventListener("input", () => {
      control.value.textContent = Number(
        control.input.value
      ).toFixed(
        control === strength || control === speed ? 1 : 0
      );

      saveSettings();
    });
  }

  container.append(
    partSelect,
    refreshButton,
    enabledLabel,
    strength.wrapper,
    speed.wrapper,
    angleLimit.wrapper,
    horizontal.wrapper,
    vertical.wrapper,
    status
  );

  section.append(heading, container);
  panel.appendChild(section);

  state.refreshPhysicsUI = refreshParts;

  refreshParts();

  return true;
}
