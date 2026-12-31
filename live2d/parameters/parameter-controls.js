
import {
  initializeParameterManager,
  createParameter
} from "./parameter-manager.js?v=10100";

import {
  initializeParameterBinding
} from "./parameter-binding.js?v=11700";

import {
  initializeParameterUI,
  renderParameterUI
} from "./parameter-ui.js?v=11700";

import {
  recordHistory
} from "../core/history-manager.js?v=11700";

export function initializeParameterControls(state) {
  initializeParameterManager(state);
  initializeParameterBinding(state);
  initializeParameterUI(state);

  const facialParameters = [
    { name: "左目の開閉", min: 0, max: 1 },
    { name: "右目の開閉", min: 0, max: 1 },
    { name: "眉の角度", min: -1, max: 1 },
    { name: "口の開閉", min: 0, max: 1 },
    { name: "口角", min: -1, max: 1 }
  ];

  facialParameters.forEach(item => {
    const exists = state.parameters.some(
      parameter => parameter.name === item.name
    );

    if (exists) return;

    createParameter(state, {
      name: item.name,
      value: 0,
      min: item.min,
      max: item.max,
      step: 0.01
    });
  });

  renderParameterUI(state);

  const addButton = document.getElementById("addParameterButton");

  if (!addButton) return;

  addButton.addEventListener("click", () => {
    recordHistory(state);

    createParameter(state, {
      name: `パラメータ ${state.parameters.length + 1}`,
      value: 0,
      min: -1,
      max: 1,
      step: 0.01
    });

    recordHistory(state);

    renderParameterUI(state);
    state.project.modified = true;
  });
}
