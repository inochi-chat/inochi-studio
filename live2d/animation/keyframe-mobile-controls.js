
import {
  getSelectedKeyframes
} from "./keyframe-editor.js?v=10100";

export function initializeKeyframeMobileControls(state, controls) {
  if (!state.keyframeEditor) {
    state.keyframeEditor = {
      selectedKeyframes: [],
      clipboard: null
    };
  }

  state.keyframeEditor.multiSelectMode = false;

  const button = document.createElement("button");
  button.id = "multiSelectKeyframeButton";
  button.type = "button";
  button.textContent = "複数選択 OFF";
  button.setAttribute("aria-label", "キーフレーム複数選択");

  const status = document.createElement("span");
  status.id = "keyframeSelectionStatus";
  status.textContent = "選択中: 0個 / コピー済み: 0個";

  button.style.minHeight = "44px";
  button.style.padding = "8px 14px";
  button.style.margin = "4px";
  button.style.borderRadius = "8px";
  button.style.touchAction = "manipulation";
  button.style.fontSize = "14px";

  status.style.display = "inline-block";
  status.style.padding = "6px";
  status.style.fontSize = "13px";

  controls.appendChild(button);
  controls.appendChild(status);

  function refresh() {
    const selected = getSelectedKeyframes(state);
    const copied = state.keyframeEditor?.clipboard || [];
    const enabled =
      state.keyframeEditor?.multiSelectMode === true;

    button.textContent = enabled
      ? "複数選択 ON"
      : "複数選択 OFF";

    button.setAttribute(
      "aria-pressed",
      String(enabled)
    );

    status.textContent =
      `選択中: ${selected.length}個 / コピー済み: ${copied.length}個`;

    const copyButton =
      document.getElementById("copyKeyframeButton");

    const pasteButton =
      document.getElementById("pasteKeyframeButton");

    const deleteButton =
      document.getElementById("deleteKeyframeButton");

    const duplicateButton =
      document.getElementById("duplicateKeyframeButton");

    if (copyButton) {
      copyButton.disabled = selected.length === 0;
    }

    if (pasteButton) {
      pasteButton.disabled = copied.length === 0;
    }

    if (deleteButton) {
      deleteButton.disabled = selected.length === 0;
    }

    if (duplicateButton) {
      duplicateButton.disabled = selected.length === 0;
    }
  }

  button.addEventListener("click", () => {
    state.keyframeEditor.multiSelectMode =
      !state.keyframeEditor.multiSelectMode;

    refresh();
    state.requestTimelineRender?.();
  });

  // コピー・貼り付けボタンの操作後にも表示を更新
  for (const id of [
    "copyKeyframeButton",
    "pasteKeyframeButton",
    "deleteKeyframeButton",
    "duplicateKeyframeButton"
  ]) {
    document.getElementById(id)?.addEventListener(
      "click",
      refresh
    );
  }

  state.refreshKeyframeControlsUI = refresh;
  refresh();

  return {
    refresh,
    button,
    status
  };
}
