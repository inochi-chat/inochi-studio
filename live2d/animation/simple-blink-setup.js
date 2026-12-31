
import {
  createBinding,
  applyParameterBindings
} from "../parameters/parameter-binding.js?v=11700";

import {
  setParameterValue
} from "../parameters/parameter-manager.js?v=10100";

export function initializeSimpleBlinkSetup(state) {
  const container = document.getElementById("parameterList");

  if (!container) return false;

  const panel = document.createElement("section");
  panel.className = "simple-blink-panel";

  const title = document.createElement("h3");
  title.textContent = "かんたんまばたき設定";

  const description = document.createElement("p");
  description.textContent =
    "左右の目のパーツを選択してね。";

  function createEyeSelect(labelText) {
    const label = document.createElement("label");
    label.textContent = labelText;

    const select = document.createElement("select");
    select.style.width = "100%";

    function refreshOptions() {
      const previousValue = select.value;

      select.replaceChildren();

      const empty = document.createElement("option");
      empty.value = "";
      empty.textContent = "目のパーツを選択";
      select.appendChild(empty);

      state.parts.forEach(part => {
        if (!part.image) return;

        const option = document.createElement("option");
        option.value = part.id;
        option.textContent = part.name || part.id;

        select.appendChild(option);
      });

      if (
        previousValue &&
        state.parts.some(part =>
          part.id === previousValue && part.image
        )
      ) {
        select.value = previousValue;
      }
    }

    select.addEventListener("focus", refreshOptions);
    select.addEventListener("pointerdown", refreshOptions);

    refreshOptions();

    label.appendChild(select);

    return { label, select };
  }

  const left = createEyeSelect("左目");
  const right = createEyeSelect("右目");

  const setupButton = document.createElement("button");
  setupButton.textContent = "左右の目を連動させる";

  const openButton = document.createElement("button");
  openButton.textContent = "目を開く";

  const closeButton = document.createElement("button");
  closeButton.textContent = "目を閉じる";

  const status = document.createElement("p");
  status.textContent = "左右の目を選択してね。";

  panel.append(
    title,
    description,
    left.label,
    right.label,
    setupButton,
    openButton,
    closeButton,
    status
  );

  container.appendChild(panel);

  function getEyeParameters() {
    return {
      left: state.parameters.find(
        p => p.name === "左目の開閉"
      ),
      right: state.parameters.find(
        p => p.name === "右目の開閉"
      )
    };
  }

  setupButton.addEventListener("click", () => {
    const leftPart = state.parts.find(
      p => p.id === left.select.value
    );

    const rightPart = state.parts.find(
      p => p.id === right.select.value
    );

    const parameters = getEyeParameters();

    if (!leftPart || !rightPart) {
      status.textContent = "左右の目を選択してね。";
      return;
    }

    if (leftPart.id === rightPart.id) {
      status.textContent = "左右で別々のパーツを選んでね。";
      return;
    }

    if (!parameters.left || !parameters.right) {
      status.textContent = "目の開閉パラメータが見つかりません。";
      return;
    }

    try {
      const eyes = [
        { part: leftPart, parameter: parameters.left },
        { part: rightPart, parameter: parameters.right }
      ];

      for (const eye of eyes) {
        const existing = state.bindings?.find(
          binding =>
            binding.parameterId === eye.parameter.id &&
            binding.targetType === "part" &&
            binding.targetId === eye.part.id &&
            binding.property === "scaleY"
        );

        if (existing) {
          existing.inputMin = 0;
          existing.inputMax = 1;
          existing.outputMin = 0.05;
          existing.outputMax = 1;
          existing.enabled = true;
        } else {
          createBinding(state, {
            parameterId: eye.parameter.id,
            targetType: "part",
            targetId: eye.part.id,
            property: "scaleY",
            inputMin: 0,
            inputMax: 1,
            outputMin: 0.05,
            outputMax: 1
          });
        }
      }

      setParameterValue(state, parameters.left.id, 1);
      setParameterValue(state, parameters.right.id, 1);

      applyParameterBindings(state, parameters.left.id);
      applyParameterBindings(state, parameters.right.id);

      state.requestRender?.();
      status.textContent = "設定完了！左右の目を連動させたよ。";
    } catch (error) {
      console.error(error);
      status.textContent = "設定に失敗したよ。";
    }
  });

  function testEyes(value) {
    const parameters = getEyeParameters();

    if (!parameters.left || !parameters.right) {
      status.textContent = "目のパラメータが見つかりません。";
      return;
    }

    setParameterValue(state, parameters.left.id, value);
    setParameterValue(state, parameters.right.id, value);

    applyParameterBindings(state, parameters.left.id);
    applyParameterBindings(state, parameters.right.id);

    state.requestRender?.();

    status.textContent =
      value === 1 ? "目を開いたよ。" : "目を閉じたよ。";
  }

  openButton.addEventListener("click", () => {
    testEyes(1);
  });

  closeButton.addEventListener("click", () => {
    testEyes(0);
  });

  return true;
}
