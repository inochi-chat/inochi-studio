
export function initializeEditorToolbar(state) {
  const toolbar = document.querySelector(".toolbar");

  if (!toolbar) {
    console.warn("ツールバーが見つかりません");
    return;
  }

  const importButton = document.createElement("button");

  importButton.type = "button";
  importButton.textContent = "画像を読み込む";
  importButton.className = "toolbar-button";

  importButton.addEventListener("click", () => {
    state.openImagePicker?.();
  });

  toolbar.appendChild(importButton);

  const resetButton = document.createElement("button");

  resetButton.type = "button";
  resetButton.textContent = "表示をリセット";
  resetButton.className = "toolbar-button";

  resetButton.addEventListener("click", () => {
    state.zoom = 1;
    state.panX = 0;
    state.panY = 0;

    state.requestRender?.();
  });

  toolbar.appendChild(resetButton);

  return {
    importButton,
    resetButton
  };
}
